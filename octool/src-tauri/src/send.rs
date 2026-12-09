//! Envoyer : un petit serveur web sur le Wi-Fi local. Le téléphone scanne un QR code,
//! télécharge les fichiers partagés et peut en envoyer vers le PC. Un jeton secret protège l'adresse.

use std::fs::File;
use std::net::UdpSocket;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tiny_http::{Header, Method, Request, Response, Server};

static LIVE: Mutex<Option<Arc<Server>>> = Mutex::new(None);
const IDLE: Duration = Duration::from_secs(15 * 60);
/// envoi le plus gros accepté depuis le téléphone (16 Go)
const MAX_UP: usize = 16 << 30;

/// IP du PC sur le réseau local (celle de la route par défaut ; aucun paquet n'est envoyé).
fn local_ip() -> Option<String> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("8.8.8.8:80").ok()?;
    let ip = s.local_addr().ok()?.ip();
    (!ip.is_loopback() && !ip.is_unspecified()).then(|| ip.to_string())
}

fn hdr(k: &str, v: &str) -> Header {
    Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn esc(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;")
}

fn pct_enc(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}

fn pct_dec(s: &str) -> String {
    let b = s.as_bytes();
    let (mut out, mut i) = (Vec::new(), 0);
    while i < b.len() {
        if b[i] == b'%' && i + 3 <= b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Nom envoyé par le téléphone → nom de fichier sûr : pas de dossier, pas de caractère interdit sous Windows.
pub fn clean_name(raw: &str) -> String {
    let n = raw.rsplit(['/', '\\']).next().unwrap_or("");
    let n: String = n.chars().filter(|c| !"<>:\"|?*".contains(*c) && !c.is_control()).take(150).collect();
    let n = n.trim().trim_start_matches('.').trim_end_matches(['.', ' ']).to_string();
    let stem = n.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = ["CON", "PRN", "AUX", "NUL"].contains(&stem.as_str()) || ((stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4);
    if n.is_empty() { "fichier".into() } else if reserved { format!("_{n}") } else { n }
}

fn size(b: u64) -> String {
    match b {
        b if b >= 1 << 30 => format!("{:.1} Go", b as f64 / (1u64 << 30) as f64),
        b if b >= 1 << 20 => format!("{:.1} Mo", b as f64 / (1u64 << 20) as f64),
        b => format!("{} Ko", (b + 1023) / 1024),
    }
}

const PAGE: &str = r#"<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Octool</title>
<style>body{font:17px system-ui,sans-serif;background:#ece6dc;color:#1c1a1a;margin:0;padding:20px;max-width:560px;margin:auto}h1{font:600 26px Georgia,serif}h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:#6b6560;margin-top:28px}
a.f{display:flex;justify-content:space-between;gap:12px;padding:14px;border:1px solid #cfc6b8;border-radius:10px;margin:8px 0;color:inherit;text-decoration:none;background:#f6f2ec}a.f small{color:#6b6560;white-space:nowrap}
label.b{display:block;text-align:center;padding:16px;border-radius:10px;background:#d4351c;color:#fff;font-weight:600}input{display:none}li{margin:6px 0}progress{width:100%}</style>
<h1>Octool</h1>__FILES__<h2>Envoyer vers le PC</h2><label class="b">Choisir des fichiers<input type="file" id="i" multiple></label><ul id="l"></ul>
<script>const l=document.getElementById('l');document.getElementById('i').onchange=async e=>{for(const f of e.target.files){const li=document.createElement('li'),p=document.createElement('progress');li.textContent=f.name+' ';li.append(p);l.append(li);
await new Promise(ok=>{const x=new XMLHttpRequest();x.open('PUT','up?n='+encodeURIComponent(f.name));x.upload.onprogress=v=>{p.max=v.total;p.value=v.loaded};x.onloadend=()=>{li.textContent=f.name+(x.status==200?' : envoyé ✓':' : échec');ok()};x.send(f)})}e.target.value=''}</script>"#;

fn page(files: &[PathBuf]) -> String {
    let list: String = files
        .iter()
        .enumerate()
        .map(|(i, p)| {
            let n = p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let sz = std::fs::metadata(p).map(|m| size(m.len())).unwrap_or_default();
            format!(r#"<a class="f" href="f/{i}" download><span>{}</span><small>{sz}</small></a>"#, esc(&n))
        })
        .collect();
    PAGE.replace("__FILES__", &if files.is_empty() { String::new() } else { format!("<h2>Fichiers à récupérer</h2>{list}") })
}

fn handle(mut rq: Request, tok: &str, files: &[PathBuf], recv: &Path, app: &AppHandle) {
    let url = rq.url().to_string();
    let (path, query) = url.split_once('?').unwrap_or((&url, ""));
    let Some(rest) = path.strip_prefix(&format!("/{tok}")) else {
        let _ = rq.respond(Response::from_string("").with_status_code(404));
        return;
    };
    match (rq.method().clone(), rest) {
        (Method::Get, "" | "/") => {
            let _ = rq.respond(Response::from_string(page(files)).with_header(hdr("Content-Type", "text/html; charset=utf-8")));
        }
        (Method::Get, r) if r.starts_with("/f/") => match r[3..].parse::<usize>().ok().and_then(|i| files.get(i)).and_then(|p| File::open(p).ok().map(|f| (p, f))) {
            Some((p, f)) => {
                let n = p.file_name().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
                let _ = rq.respond(
                    Response::from_file(f)
                        .with_header(hdr("Content-Type", "application/octet-stream"))
                        .with_header(hdr("Content-Disposition", &format!("attachment; filename*=UTF-8''{}", pct_enc(&n)))),
                );
            }
            None => { let _ = rq.respond(Response::from_string("").with_status_code(404)); }
        },
        (Method::Put, "/up") => {
            let raw = query.split('&').find_map(|kv| kv.strip_prefix("n=")).map(pct_dec).unwrap_or_default();
            let name = clean_name(&raw);
            let _ = std::fs::create_dir_all(recv);
            if rq.body_length().is_some_and(|n| n > MAX_UP) {
                let _ = rq.respond(Response::from_string("").with_status_code(413));
                return;
            }
            // create_new : deux envois du même nom en même temps ne s'écrasent pas
            let mut dest = String::new();
            let mut file = Err(std::io::Error::other("nom"));
            for _ in 0..20 {
                dest = crate::unique_path(recv.join(&name).to_string_lossy().into_owned());
                file = std::fs::OpenOptions::new().write(true).create_new(true).open(&dest);
                if !matches!(&file, Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists) { break }
            }
            let res = file.and_then(|mut f| std::io::copy(rq.as_reader(), &mut f));
            match res {
                Ok(n) => {
                    let _ = app.emit("send-recv", (&dest, n));
                    let _ = rq.respond(Response::from_string("ok"));
                }
                Err(_) => {
                    let _ = std::fs::remove_file(&dest); // pas de fichier à moitié reçu
                    let _ = rq.respond(Response::from_string("").with_status_code(500));
                }
            }
        }
        _ => { let _ = rq.respond(Response::from_string("").with_status_code(404)); }
    }
}

/// Démarre le partage ; renvoie l'adresse à mettre dans le QR code.
#[tauri::command]
pub fn send_start(app: AppHandle, files: Vec<String>, recv: String) -> Result<String, String> {
    send_stop();
    let ip = local_ip().ok_or("Ce PC n'est connecté à aucun réseau. Connecte-le au même Wi-Fi que ton téléphone.")?;
    let server = Arc::new(Server::http("0.0.0.0:0").map_err(|e| format!("Impossible d'ouvrir le partage : {e}"))?);
    let port = server.server_addr().to_ip().map(|a| a.port()).ok_or("Impossible d'ouvrir le partage.")?;
    let mut b = [0u8; 16];
    getrandom::getrandom(&mut b).map_err(|e| e.to_string())?;
    let tok: Arc<str> = b.iter().map(|x| format!("{x:02x}")).collect::<String>().into();
    let url = format!("http://{ip}:{port}/{tok}/");
    let files: Arc<Vec<PathBuf>> = Arc::new(files.into_iter().map(PathBuf::from).collect());
    let recv: Arc<PathBuf> = Arc::new(recv.into());
    *LIVE.lock().unwrap() = Some(server.clone());
    std::thread::spawn(move || {
        let mut last = Instant::now();
        let busy = Arc::new(AtomicUsize::new(0));
        loop {
            match server.recv_timeout(Duration::from_secs(2)) {
                Ok(Some(rq)) => {
                    last = Instant::now();
                    let (t, f, r, a, n) = (tok.clone(), files.clone(), recv.clone(), app.clone(), busy.clone());
                    n.fetch_add(1, Ordering::SeqCst);
                    std::thread::spawn(move || { handle(rq, &t, &f, &r, &a); n.fetch_sub(1, Ordering::SeqCst) });
                }
                // un transfert en cours compte comme de l'activité
                Ok(None) if busy.load(Ordering::SeqCst) > 0 => last = Instant::now(),
                Ok(None) if last.elapsed() > IDLE => break,
                Ok(None) => {}
                Err(_) => break,
            }
            if !LIVE.lock().unwrap().as_ref().is_some_and(|s| Arc::ptr_eq(s, &server)) {
                return; // arrêté depuis l'interface
            }
        }
        let mut g = LIVE.lock().unwrap();
        if g.as_ref().is_some_and(|s| Arc::ptr_eq(s, &server)) {
            *g = None;
            let _ = app.emit("send-stop", ());
        }
    });
    Ok(url)
}

#[tauri::command]
pub fn send_stop() {
    if let Some(s) = LIVE.lock().unwrap().take() {
        s.unblock();
    }
}

/// QR code en SVG, fabriqué sur place (aucun service en ligne).
#[tauri::command]
pub fn qr_svg(text: String) -> Result<String, String> {
    let code = qrcode::QrCode::new(text.as_bytes()).map_err(|_| "Texte trop long pour un QR code.".to_string())?;
    Ok(code.render::<qrcode::render::svg::Color>().min_dimensions(240, 240).quiet_zone(true).build())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn noms_surs() {
        assert_eq!(clean_name("../../Windows/évil.exe"), "évil.exe");
        assert_eq!(clean_name(r"C:\a\b:c?.jpg"), "bc.jpg");
        assert_eq!(clean_name("con.txt"), "_con.txt");
        assert_eq!(clean_name("..."), "fichier");
        assert_eq!(pct_dec("photo%20%C3%A9t%C3%A9.jpg"), "photo été.jpg");
        assert_eq!(pct_enc("a b"), "a%20b");
    }
}
