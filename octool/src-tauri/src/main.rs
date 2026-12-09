#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod detour;
mod send;

use std::collections::HashMap;
use std::io::{BufReader, Read};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

/// Tâches en cours : id → pid, pour pouvoir les annuler.
#[derive(Default)]
struct Jobs(Mutex<HashMap<String, u32>>);

/// Entrée standard gardée ouverte des tâches qu'on arrête proprement (enregistrement : on écrit « q »).
#[derive(Default)]
struct Stdins(Mutex<HashMap<String, std::process::ChildStdin>>);

/// Dossier des moteurs téléchargés par Octool (%LOCALAPPDATA%\app.octool.desktop\engines).
static ENG_DIR: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

fn cmd(prog: &str) -> Command {
    // un moteur téléchargé par Octool passe avant celui du PATH
    if let Some(p) = ENG_DIR.get().map(|d| d.join(format!("{prog}.exe"))).filter(|p| p.exists()) {
        let mut c = Command::new(p);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            c.creation_flags(0x0800_0000);
        }
        return c;
    }
    // tar et curl : toujours ceux de Windows, pas une autre version trouvée dans le PATH (ex. Git)
    let sys = |exe: &str| format!(r"{}\System32\{exe}", std::env::var("SystemRoot").unwrap_or(r"C:\Windows".into()));
    let path = match prog { "tar" => sys("tar.exe"), "curl" => sys("curl.exe"), p => p.to_string() };
    let mut c = Command::new(path);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000); // pas de fenêtre console
    }
    c
}

/// Lit un flux ligne par ligne, même si le texte n'est pas de l'UTF-8 valide.
fn pump(r: impl Read, mut f: impl FnMut(String)) {
    let mut buf = Vec::new();
    for b in BufReader::new(r).bytes().map_while(Result::ok) {
        if b == b'\n' || b == b'\r' {
            if !buf.is_empty() { f(String::from_utf8_lossy(&buf).to_string()); }
            buf.clear();
        } else {
            buf.push(b);
        }
    }
    if !buf.is_empty() { f(String::from_utf8_lossy(&buf).to_string()); }
}

#[tauri::command]
async fn engines() -> HashMap<String, bool> {
    tauri::async_runtime::spawn_blocking(engines_now).await.unwrap_or_default()
}

fn engines_now() -> HashMap<String, bool> {
    [("ffmpeg", "-version"), ("ffprobe", "-version"), ("yt-dlp", "--version"), ("gallery-dl", "--version"), ("mutool", "-v"), ("tar", "--version")]
        .iter()
        .map(|(e, a)| {
            let ok = cmd(e).arg(a).stdout(Stdio::null()).stderr(Stdio::null()).status().map(|s| s.success()).unwrap_or(false);
            (e.to_string(), ok)
        })
        // moteurs « à la demande » : présents ou non, sans les lancer
        .chain(["realesrgan-ncnn-vulkan", "video2x"].map(|e| (e.to_string(), ENG_DIR.get().is_some_and(|d| d.join(format!("{e}.exe")).exists()))))
        // modèles de langue de l'OCR (lus par mutool)
        .chain(["fra", "eng"].map(|l| (format!("ocr-{l}"), ENG_DIR.get().is_some_and(|d| d.join(format!("{l}.traineddata")).exists()))))
        .chain(std::iter::once(("detourage".to_string(), ENG_DIR.get().is_some_and(|d| d.join(detour::MODEL).exists()))))
        .collect()
}

#[tauri::command]
async fn probe(path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let o = cmd("ffprobe")
            .args(["-v", "quiet", "-print_format", "json", "-show_format", "-show_streams", &path])
            .output()
            .map_err(|e| format!("ffprobe introuvable : {e}"))?;
        Ok(String::from_utf8_lossy(&o.stdout).into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

const ALLOWED: [&str; 9] = ["ffmpeg", "ffprobe", "yt-dlp", "gallery-dl", "mutool", "tar", "curl", "realesrgan-ncnn-vulkan", "video2x"];
fn allowed(prog: &str) -> Result<(), String> {
    if ALLOWED.contains(&prog) { Ok(()) } else { Err(format!("{prog} : programme non autorisé")) }
}

#[tauri::command]
fn move_file(from: String, to: String) -> Result<(), String> {
    std::fs::rename(&from, &to).map_err(|e| e.to_string())
}

/// Lance un moteur et renvoie toute sa sortie (analyse d'un lien, contenu d'une archive…).
#[tauri::command]
async fn capture(prog: String, args: Vec<String>) -> Result<String, String> {
    allowed(&prog)?;
    tauri::async_runtime::spawn_blocking(move || {
        let o = cmd(&prog).args(&args).output().map_err(|e| format!("{prog} introuvable : {e}"))?;
        if o.status.success() {
            Ok(String::from_utf8_lossy(&o.stdout).into_owned())
        } else {
            let err = String::from_utf8_lossy(&o.stderr);
            let lines: Vec<_> = err.lines().collect();
            Err(lines[lines.len().saturating_sub(6)..].join("\n"))
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Comme `capture`, mais renvoie stderr quel que soit le code de retour (liste des micros : ffmpeg l'écrit sur stderr et sort en erreur).
#[tauri::command]
async fn capture_err(prog: String, args: Vec<String>) -> Result<String, String> {
    allowed(&prog)?;
    tauri::async_runtime::spawn_blocking(move || {
        let o = cmd(&prog).args(&args).stdin(Stdio::null()).output().map_err(|e| format!("{prog} introuvable : {e}"))?;
        Ok(String::from_utf8_lossy(&o.stderr).into_owned())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn engines_dir() -> String {
    ENG_DIR.get().map(|d| d.to_string_lossy().into_owned()).unwrap_or_default()
}

#[tauri::command]
fn remove_file(path: String) {
    let _ = std::fs::remove_file(path);
}

/// Envoie des fichiers ou dossiers dans la Corbeille de Windows (récupérables). Ignore ceux qui n'existent plus.
#[tauri::command]
fn trash_files(paths: Vec<String>) -> Result<usize, String> {
    let here: Vec<_> = paths.iter().filter(|p| std::path::Path::new(p).exists()).collect();
    trash::delete_all(&here).map_err(|e| format!("Impossible de mettre à la corbeille : {e}"))?;
    Ok(here.len())
}

/// Suit les redirections d'un lien court (vm.tiktok.com…) et renvoie l'adresse finale.
#[tauri::command]
async fn final_url(url: String) -> String {
    tauri::async_runtime::spawn_blocking(move || {
        cmd("curl")
            .args(["-sIL", "-m", "10", "-o", "NUL", "-w", "%{url_effective}", "-A", "Mozilla/5.0", &url])
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
            .filter(|u| u.starts_with("http"))
            .unwrap_or(url)
    })
    .await
    .unwrap_or_default()
}

/// Lance un moteur ; chaque ligne de sortie part vers l'interface (événement « job-line »).
fn run(app: AppHandle, id: String, prog: String, args: Vec<String>, keep_stdin: bool) -> Result<(), String> {
    let mut child = cmd(&prog)
        .args(&args)
        .stdin(if keep_stdin { Stdio::piped() } else { Stdio::null() })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("{prog} introuvable : {e}"))?;
    let jobs = app.state::<Jobs>();
    jobs.0.lock().unwrap().insert(id.clone(), child.id());
    if let Some(si) = child.stdin.take() { app.state::<Stdins>().0.lock().unwrap().insert(id.clone(), si); }
    let (out, err) = (child.stdout.take().unwrap(), child.stderr.take().unwrap());
    let (a, i) = (app.clone(), id.clone());
    let t_out = std::thread::spawn(move || pump(out, |l| { let _ = a.emit("job-line", (&i, &l)); }));
    let (a, i) = (app.clone(), id.clone());
    let t_err = std::thread::spawn(move || {
        let mut tail: Vec<String> = Vec::new();
        pump(err, |l| {
            let _ = a.emit("job-line", (&i, &l));
            tail.push(l);
            if tail.len() > 12 { tail.remove(0); }
        });
        tail
    });
    let status = child.wait().map_err(|e| e.to_string());
    let _ = t_out.join();
    let tail = t_err.join().unwrap_or_default();
    app.state::<Stdins>().0.lock().unwrap().remove(&id);
    let cancelled = jobs.0.lock().unwrap().remove(&id).is_none();
    match status? {
        _ if cancelled => Err("Annulé.".into()),
        s if s.success() => Ok(()),
        _ => Err(tail.join("\n")),
    }
}

#[tauri::command]
async fn run_job(app: AppHandle, id: String, prog: String, args: Vec<String>, keep_stdin: Option<bool>) -> Result<(), String> {
    allowed(&prog)?;
    tauri::async_runtime::spawn_blocking(move || run(app, id, prog, args, keep_stdin.unwrap_or(false))).await.map_err(|e| e.to_string())?
}

/// Détourage d'une image (inférence dans Octool même, voir detour.rs).
#[tauri::command]
async fn detour(input: String, output: String, bg: Option<String>) -> Result<(), String> {
    let dir = ENG_DIR.get().cloned().ok_or("Dossier des moteurs introuvable.")?;
    tauri::async_runtime::spawn_blocking(move || detour::run(&dir, &input, &output, bg.as_deref())).await.map_err(|e| e.to_string())?
}

#[tauri::command]
fn cancel_job(jobs: State<Jobs>, id: String) {
    if let Some(pid) = jobs.0.lock().unwrap().remove(&id) {
        let _ = cmd("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).status();
    }
}

/// Arrête proprement une tâche qui garde son entrée ouverte : ffmpeg reçoit « q », termine le fichier puis s'arrête (pas de fichier abîmé).
#[tauri::command]
fn stop_job(stdins: State<Stdins>, id: String) {
    use std::io::Write;
    if let Some(mut si) = stdins.0.lock().unwrap().remove(&id) {
        let _ = si.write_all(b"q\n");
        let _ = si.flush();
    }
}

#[tauri::command]
fn write_temp(name: String, content: String) -> Result<String, String> {
    let name = std::path::Path::new(&name).file_name().ok_or("nom invalide")?.to_owned();
    let p = std::env::temp_dir().join(name);
    std::fs::write(&p, content).map_err(|e| e.to_string())?;
    Ok(p.to_string_lossy().into_owned())
}

#[tauri::command]
fn make_dir(path: String) -> Result<(), String> {
    std::fs::create_dir_all(path).map_err(|e| e.to_string())
}

/// Renvoie un chemin libre : « nom (2).ext », « nom (3).ext »… si le fichier existe déjà.
#[tauri::command]
fn unique_path(path: String) -> String {
    let p = PathBuf::from(&path);
    if !p.exists() {
        return path;
    }
    let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let ext = p.extension().map(|e| format!(".{}", e.to_string_lossy())).unwrap_or_default();
    (2..1000)
        .map(|n| p.with_file_name(format!("{stem} ({n}){ext}")))
        .find(|c| !c.exists())
        .map(|c| c.to_string_lossy().into_owned())
        .unwrap_or(path)
}

/// Si le dossier ne contient qu'un seul dossier, le remonte à côté (nom libre) et supprime le dossier vide. Renvoie le chemin final.
#[tauri::command]
fn hoist_dir(path: String) -> Result<String, String> {
    let dir = PathBuf::from(&path);
    let e: Vec<_> = std::fs::read_dir(&dir).map_err(|e| e.to_string())?.filter_map(|x| x.ok()).collect();
    if e.len() != 1 || !e[0].path().is_dir() {
        return Ok(path);
    }
    let (parent, inner) = (dir.parent().ok_or("dossier invalide")?.to_path_buf(), e[0].file_name());
    let tmp = dir.with_file_name(format!("{}.octool-tmp", dir.file_name().unwrap_or_default().to_string_lossy()));
    std::fs::rename(&dir, &tmp).map_err(|e| e.to_string())?;
    let target = std::iter::once(parent.join(&inner))
        .chain((2..1000).map(|n| parent.join(format!("{} ({n})", inner.to_string_lossy()))))
        .find(|c| !c.exists())
        .ok_or("nom indisponible")?;
    std::fs::rename(tmp.join(&inner), &target).map_err(|e| e.to_string())?;
    let _ = std::fs::remove_dir(&tmp);
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
fn file_size(path: String) -> u64 {
    std::fs::metadata(path).map(|m| m.len()).unwrap_or(0)
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Jobs::default())
        .manage(Stdins::default())
        .setup(|app| {
            use tauri::Manager;
            if let Ok(d) = app.path().app_local_data_dir() {
                let d = d.join("engines");
                let _ = std::fs::create_dir_all(&d);
                let _ = ENG_DIR.set(d);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![engines, probe, run_job, cancel_job, stop_job, capture_err, write_temp, make_dir, unique_path, file_size, final_url, capture, trash_files, hoist_dir, engines_dir, remove_file, move_file, detour, send::send_start, send::send_stop, send::qr_svg])
        .run(tauri::generate_context!())
        .expect("Octool n'a pas pu démarrer");
}
