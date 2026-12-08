# Octool — brief commun des maquettes d'accueil

Octool : appli de bureau gratuite, open source, 100 % hors ligne (Tauri), légère, rapide.
Concept : une pieuvre. Chaque bras = une section, ses ventouses = les outils, le 8e bras = zone de dépôt
qui « attrape » le fichier ; alors seuls les outils compatibles s'allument (« elle propose ce qu'il faut »).

## Sections et outils (un outil peut apparaître dans plusieurs sections)
- Vidéo : Convertir, Compresser, Couper, Fusionner, Éditer (vitesse, recadrer, pivoter…), Sous-titres, Vers GIF, Upscale IA, 60 FPS
- Audio : Convertir, Couper, Fusionner, Réduire le bruit, Égaliseur, Volume, Enregistrer
- Images : Convertir, Compresser, Redimensionner, Détourage, Upscale IA
- PDF : Fusionner, Découper, Compresser, OCR, Signer, Protéger, PDF ↔ images, Filigrane
- Archives : Extraire, Créer
- Téléchargement : Vidéo, Musique
- Envoyer : Vers téléphone, Vers PC, QR code

## Éléments du menu en plus des sections
- Recherche rapide (Ctrl+K), au moins le champ visible
- « Récents » : 3-4 derniers travaux (nom de fichier, action faite, ex. « vacances.mp4 → compressé, 1,2 Go → 180 Mo »), avec Rouvrir / Renvoyer
- File d'attente : une tâche en cours avec progression
- Mention discrète : hors ligne, open source

## Exigences techniques de la maquette
- UN seul fichier HTML autonome (CSS + JS inline, SVG inline). Google Fonts via <link> autorisé. Aucune autre dépendance.
- Cadre de fenêtre d'appli ~1180×760 centré dans la page (barre de titre factice avec « Octool »).
- Interactif :
  - survol/focus d'une section → ses outils apparaissent (ventouses) ;
  - clic sur une section → elle s'ouvre (liste de ses outils, bouton retour) ;
  - glisser-déposer réel d'un fichier sur la zone de dépôt + 3 boutons de démo « Simuler : vacances.mp4 / photo.jpg / contrat.pdf » → seuls les outils compatibles s'allument, les autres s'éteignent, avec l'animation signature ; bouton pour réinitialiser.
- Accessibilité : navigable au clavier (focus visible), textes lisibles (contraste AA minimum), respect de prefers-reduced-motion.
- Texte de l'interface en français, phrases courtes, pas de lorem ipsum.
- Qualité visuelle : niveau Awwwards, vraiment original, fidèle à la direction artistique donnée. Pas une grille de cartes générique.
- Max ~700 lignes.
