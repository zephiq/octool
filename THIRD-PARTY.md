# Composants tiers

Octool ne contient pas ces moteurs : il les télécharge depuis leur source officielle au premier lancement, ou à la première utilisation de l'outil concerné, puis les exécute comme des programmes séparés. Chacun garde sa licence.

## Moteurs téléchargés

| Composant | Rôle dans Octool | Licence | Source |
|---|---|---|---|
| FFmpeg et FFprobe (build « essentials ») | Vidéo, audio, images, enregistrement | GPL-3.0 | https://www.gyan.dev/ffmpeg/builds/ |
| yt-dlp | Téléchargement de liens | Unlicense | https://github.com/yt-dlp/yt-dlp |
| gallery-dl | Téléchargement de photos | GPL-2.0 | https://codeberg.org/mikf/gallery-dl |
| MuPDF (mutool), avec son moteur OCR intégré | PDF, OCR | AGPL-3.0 | https://mupdf.com |
| Real-ESRGAN ncnn Vulkan | Agrandissement d'images | MIT | https://github.com/xinntao/Real-ESRGAN |
| Video2X | Agrandissement et 60 images par seconde pour la vidéo | AGPL-3.0 | https://github.com/k4yt3x/video2x |
| Données de langue Tesseract (tessdata_best : français, anglais) | OCR | Apache-2.0 | https://github.com/tesseract-ocr/tessdata_best |
| Modèle IS-Net `isnet-general-use` (version ONNX) | Retrait d'arrière-plan | Apache-2.0 | https://github.com/xuebinqin/DIS |

L'archive `tar` de Windows (`tar.exe`) est utilisée pour les archives ; elle fait partie du système.

## Intégré à l'application

| Composant | Licence |
|---|---|
| Tauri | MIT ou Apache-2.0 |
| tract (exécution du modèle de retrait d'arrière-plan) | MIT ou Apache-2.0 |
| image, tiny_http, qrcode, getrandom (bibliothèques Rust) | MIT ou Apache-2.0 |
| Polices Atkinson Hyperlegible, Fraunces, JetBrains Mono | SIL Open Font License 1.1 |

La liste complète des dépendances Rust et de leurs licences se trouve dans `octool/src-tauri/Cargo.lock`.
