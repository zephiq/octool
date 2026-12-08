# Octool

Boîte à outils de bureau **gratuite, open source et 100 % hors ligne** pour Windows : tout ce qu'on fait d'habitude sur des sites web (convertir, compresser, couper, télécharger…) se fait ici, en local, sans envoyer ses fichiers nulle part.

Au lancement, une pieuvre à l'encre (« Sumi ») présente 7 sections. On dépose un fichier : les outils compatibles s'allument. Chaque outil a son propre écran et **analyse d'abord ce qu'on lui donne** (fichier ou lien) pour ne proposer que les réglages qui ont du sens.

## Ce qui marche déjà

| Section | Outils |
|---|---|
| Vidéo | Convertir, Compresser (préréglages façon HandBrake, taille précise), Couper (avec lecteur), Fusionner, Éditer (vitesse, rotation, miroir), Sous-titres, Vers GIF, 60 FPS |
| Audio | Convertir, Couper, Fusionner, Réduire le bruit, Égaliseur, Volume |
| Images | Convertir, Compresser, Redimensionner (plusieurs fichiers d'un coup) |
| Archives | Extraire, Créer (ZIP, TAR) |
| Téléchargement | Vidéo ou son depuis un lien (qualités réelles + poids estimé, playlists, TikTok en photos) |

À venir : PDF, détourage et agrandissement par IA, envoi sans fil (compatible LocalSend), enregistrement au micro.

## Moteurs utilisés

[Tauri 2](https://tauri.app) (Rust) pour l'application, et ces outils open source : [FFmpeg](https://ffmpeg.org), [yt-dlp](https://github.com/yt-dlp/yt-dlp), [gallery-dl](https://github.com/mikf/gallery-dl), `tar` de Windows.

## Lancer en développement

Prérequis : [Rust](https://rustup.rs), [Node.js](https://nodejs.org), et FFmpeg, yt-dlp, gallery-dl dans le PATH.

```powershell
cd octool
npm install
npx tauri dev
```

Version autonome : `npx tauri build --no-bundle` → `octool/src-tauri/target/release/octool.exe`.

## Organisation

- `octool/src/` : interface (HTML/CSS/JS, sans bundler) — `index.html`, `app.js` (outils), `corbeille.js` (animation)
- `octool/src-tauri/` : partie Rust (lancement des moteurs, progression, corbeille Windows)
- `design/` : maquettes et recherches graphiques

## Licence

[MIT](LICENSE)
