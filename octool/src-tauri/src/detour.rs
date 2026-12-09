//! Détourage : retire le fond d'une image avec le modèle IS-Net (isnet-general-use, Apache-2.0),
//! exécuté en Rust pur par tract : rien d'autre à télécharger que le modèle.

use image::{imageops::FilterType, GrayImage, Rgb, RgbImage, RgbaImage};
use std::path::Path;
use std::sync::{Arc, Mutex};
use tract_onnx::prelude::*;

pub const MODEL: &str = "isnet-general-use.onnx";
const S: u32 = 1024; // taille d'entrée du modèle
const MEAN: [f32; 3] = [0.485, 0.456, 0.406];

type Net = Arc<TypedRunnableModel>;
static NET: Mutex<Option<Net>> = Mutex::new(None);

/// Image → tenseur 1×3×1024×1024 (même normalisation que l'entraînement d'IS-Net).
fn prep(img: &RgbImage) -> Vec<f32> {
    let r = image::imageops::resize(img, S, S, FilterType::Lanczos3);
    let max = r.as_raw().iter().copied().max().unwrap_or(0).max(1) as f32;
    let n = (S * S) as usize;
    let mut t = vec![0f32; 3 * n];
    for (i, p) in r.pixels().enumerate() {
        for c in 0..3 {
            t[c * n + i] = p[c] as f32 / max - MEAN[c];
        }
    }
    t
}

/// Sortie brute du modèle (1024×1024) → masque 0..255 à la taille de l'image.
fn mask(pred: &[f32], w: u32, h: u32) -> GrayImage {
    let (lo, hi) = pred.iter().fold((f32::MAX, f32::MIN), |(a, b), &v| (a.min(v), b.max(v)));
    let span = (hi - lo).max(1e-6);
    let m = GrayImage::from_fn(S, S, |x, y| image::Luma([((pred[(y * S + x) as usize] - lo) / span * 255.0).round() as u8]));
    image::imageops::resize(&m, w, h, FilterType::Lanczos3)
}

/// Applique le masque : transparence, ou fond uni si `bg` est donné.
fn compose(img: &RgbaImage, m: &GrayImage, bg: Option<Rgb<u8>>) -> RgbaImage {
    RgbaImage::from_fn(img.width(), img.height(), |x, y| {
        let p = img.get_pixel(x, y);
        // garde la transparence d'origine (PNG déjà détouré en partie)
        let a = m.get_pixel(x, y)[0] as u32 * p[3] as u32 / 255;
        match bg {
            None => image::Rgba([p[0], p[1], p[2], a as u8]),
            Some(b) => {
                let mix = |c: usize| ((p[c] as u32 * a + b[c] as u32 * (255 - a) + 127) / 255) as u8;
                image::Rgba([mix(0), mix(1), mix(2), 255])
            }
        }
    })
}

fn hex(s: &str) -> Result<Rgb<u8>, String> {
    let s = s.trim().trim_start_matches('#');
    let v = u32::from_str_radix(s, 16).ok().filter(|_| s.len() == 6).ok_or("Couleur invalide : écris-la comme #FFFFFF.")?;
    Ok(Rgb([(v >> 16) as u8, (v >> 8) as u8, v as u8]))
}

fn net(dir: &Path) -> Result<Net, String> {
    let mut g = NET.lock().unwrap();
    if let Some(n) = g.as_ref() {
        return Ok(n.clone());
    }
    let n: Net = tract_onnx::onnx()
        .model_for_path(dir.join(MODEL))
        .and_then(|m| m.with_input_fact(0, f32::fact([1, 3, S as usize, S as usize]).into()))
        .and_then(|m| m.into_optimized())
        .and_then(|m| m.into_runnable())
        .map_err(|e| format!("Modèle de détourage illisible, supprime-le et relance : {e}"))?;
    *g = Some(n.clone());
    Ok(n)
}

pub fn run(dir: &Path, input: &str, output: &str, bg: Option<&str>) -> Result<(), String> {
    let bg = bg.filter(|s| !s.is_empty()).map(hex).transpose()?;
    let img = image::open(input).map_err(|e| format!("Image illisible : {e}"))?.to_rgba8();
    let rgb = image::DynamicImage::ImageRgba8(img.clone()).to_rgb8();
    let t = Tensor::from_shape(&[1, 3, S as usize, S as usize], &prep(&rgb)).map_err(|e| e.to_string())?;
    let out = net(dir)?.run(tvec!(t.into())).map_err(|e| format!("Le détourage a échoué : {e}"))?;
    let view = out[0].try_as_plain_ram().map_err(|e| e.to_string())?;
    let pred = view.as_slice::<f32>().map_err(|e| e.to_string())?;
    let m = mask(&pred[..(S * S) as usize], img.width(), img.height());
    compose(&img, &m, bg).save_with_format(output, image::ImageFormat::Png).map_err(|e| format!("Écriture impossible : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prep_normalise() {
        let img = RgbImage::from_pixel(10, 7, Rgb([255, 128, 0]));
        let t = prep(&img);
        let n = (S * S) as usize;
        assert_eq!(t.len(), 3 * n);
        assert!((t[0] - (1.0 - 0.485)).abs() < 1e-3);
        assert!((t[n] - (128.0 / 255.0 - 0.456)).abs() < 1e-2);
        assert!((t[2 * n] + 0.406).abs() < 1e-3);
    }

    #[test]
    fn masque_et_fond() {
        // moitié gauche = sujet, moitié droite = fond
        let pred: Vec<f32> = (0..S * S).map(|i| if i % S < S / 2 { 3.0 } else { -2.0 }).collect();
        let m = mask(&pred, 40, 20);
        assert_eq!(m.dimensions(), (40, 20));
        assert_eq!(m.get_pixel(2, 10)[0], 255);
        assert_eq!(m.get_pixel(37, 10)[0], 0);
        let img = RgbaImage::from_pixel(40, 20, image::Rgba([10, 20, 30, 255]));
        let cut = compose(&img, &m, None);
        assert_eq!(*cut.get_pixel(2, 10), image::Rgba([10, 20, 30, 255]));
        assert_eq!(cut.get_pixel(37, 10)[3], 0);
        let white = compose(&img, &m, Some(hex("#ffffff").unwrap()));
        assert_eq!(*white.get_pixel(37, 10), image::Rgba([255, 255, 255, 255]));
        assert_eq!(*white.get_pixel(2, 10), image::Rgba([10, 20, 30, 255]));
        assert!(hex("#12345").is_err() && hex("zzzzzz").is_err());
    }

    /// Bout en bout avec le vrai modèle : OCTOOL_MODEL_DIR=<dossier> OCTOOL_TEST_IMG=<image> cargo test -- --ignored
    #[test]
    #[ignore]
    fn modele_reel() {
        let dir = std::env::var("OCTOOL_MODEL_DIR").unwrap();
        let img = std::env::var("OCTOOL_TEST_IMG").unwrap();
        let out = std::env::temp_dir().join("octool-detour-test.png");
        let t = std::time::Instant::now();
        run(Path::new(&dir), &img, out.to_str().unwrap(), None).unwrap();
        eprintln!("{} en {:?}", out.display(), t.elapsed());
    }
}
