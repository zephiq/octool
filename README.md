<div align="center">

<img src="docs/captures/banniere.svg" alt="Octool" width="100%">

Boîte à outils de bureau pour Windows : vidéo, audio, images, PDF, archives, téléchargement de liens et envoi de fichiers vers un téléphone. Gratuite et open source. Tous les traitements se font sur votre PC.

[![Licence MIT](https://img.shields.io/badge/licence-MIT-d4351c)](LICENSE)
[![Version](https://img.shields.io/github/v/release/zephiq/octool?label=version&color=17140f)](https://github.com/zephiq/octool/releases/latest)
![Windows 10 et 11](https://img.shields.io/badge/Windows-10%20%7C%2011-17140f)

**[Télécharger Octool](https://github.com/zephiq/octool/releases/latest)**

<img src="docs/captures/home.png" alt="Accueil d'Octool après le dépôt d'une vidéo : seules les sections compatibles restent actives" width="85%">

</div>

## Principe

Déposez un fichier ou collez un lien. Octool l'analyse (type, durée, résolution, pistes audio, pages, protection…) et n'affiche que les outils et les options qui s'y appliquent. Le résultat est enregistré à côté du fichier d'origine, qui n'est jamais modifié.

## Fonctions

- **Vidéo** : convertir, compresser, couper, fusionner, éditer (vitesse, rotation, miroir), sous-titres (extraire ou incruster), créer un GIF, extraire une image, agrandir ×2 ou ×4 et passer à 60 images par seconde par IA.
- **Audio** : convertir, couper, fusionner, enregistrer au micro, améliorer le son en une passe (bruit de fond, graves et aigus, volume).
- **Images** : convertir (dont HEIC et AVIF), compresser, ajuster (rotation, miroir, taille), retirer l'arrière-plan et agrandir ×4 par IA.
- **PDF** : fusionner, découper en choisissant les pages, compresser, reconnaissance de texte (OCR) pour rendre un scan cherchable, signer, protéger par mot de passe, filigrane, conversion PDF ↔ images.
- **Archives** : extraire (ZIP, 7Z, RAR, TAR, y compris protégées par mot de passe) et créer (ZIP, TAR).
- **Téléchargement** : vidéo, audio ou photos à partir d'un lien, avec choix du format, de la qualité et taille estimée.
- **Envoyer** : échange de fichiers entre le PC et un téléphone sur le même Wi-Fi, par QR code, sans application à installer.

Pour tous les outils :

- aperçu plein écran des images, vidéos, sons et PDF, avec comparaison avant / après ;
- enchaînement : le résultat d'un outil peut être repris directement par un autre, sans le redéposer ;
- historique des travaux récents et envoi des fichiers créés à la Corbeille de Windows ;
- utilisation complète au clavier, recherche d'outil avec `Ctrl K`.

<table>
<tr>
<td width="50%"><img src="docs/captures/section.png" alt="La section Vidéo"></td>
<td width="50%"><img src="docs/captures/compress.png" alt="L'outil Compresser"></td>
</tr>
<tr>
<td width="50%"><img src="docs/captures/cut.png" alt="L'outil Couper, avec le lecteur"></td>
<td width="50%"><img src="docs/captures/enchainement.png" alt="Résultat d'un outil, avec les outils proposés pour continuer"></td>
</tr>
</table>

## Installation

1. Téléchargez `Octool_1.0.0_x64-setup.exe` depuis la [page des versions](https://github.com/zephiq/octool/releases/latest) (environ 6 Mo).
2. Lancez-le. L'installation se fait pour l'utilisateur courant et ne demande pas de droits administrateur.
3. Au premier lancement, Octool propose de télécharger ses moteurs (environ 250 Mo, une seule fois).

L'installateur n'est pas signé numériquement. Windows SmartScreen peut afficher « Windows a protégé votre ordinateur » : choisissez **Informations complémentaires**, puis **Exécuter quand même**. L'empreinte SHA-256 de chaque installateur est indiquée dans les notes de version.

### Configuration requise

- Windows 10 ou 11, 64 bits.
- Environ 300 Mo d'espace disque pour l'application et ses moteurs, plus de 4 à 190 Mo par outil d'IA utilisé.
- Pour l'agrandissement et les 60 images par seconde : une carte graphique compatible Vulkan (la plupart des cartes de moins de dix ans). Le retrait d'arrière-plan et l'OCR fonctionnent sur le processeur.

### Connexion à Internet

Internet n'est nécessaire que dans trois cas :

- le premier lancement, pour télécharger les moteurs ;
- la première utilisation d'un outil d'IA, pour télécharger son modèle (Octool indique la taille avant) ;
- le téléchargement d'un lien.

Les moteurs et les modèles sont récupérés depuis leurs sources officielles ; la liste figure dans [THIRD-PARTY.md](THIRD-PARTY.md).

### Désinstallation

Désinstallez Octool depuis **Paramètres > Applications**. Les moteurs et les modèles téléchargés restent dans `%LOCALAPPDATA%\app.octool.desktop` : supprimez ce dossier pour tout retirer. Les fichiers que vous avez créés avec Octool ne sont pas touchés.

## Confidentialité

- Aucun fichier n'est envoyé sur un serveur : l'IA, l'OCR et tous les traitements s'exécutent sur le PC.
- Pas de compte, pas de publicité, pas de statistiques d'utilisation.
- **Envoyer** fonctionne uniquement sur le réseau local. L'adresse contient une clé aléatoire, et le partage s'arrête seul après 15 minutes sans activité.

## Compiler depuis les sources

Prérequis : [Node.js](https://nodejs.org) 18 ou plus, [Rust](https://rustup.rs) stable, et les outils de compilation C++ de Visual Studio (charge de travail « Développement desktop en C++ »).

```powershell
git clone https://github.com/zephiq/octool.git
cd octool/octool
npm install
npx tauri dev                    # lancer en mode développement
npx tauri build --bundles nsis   # produire l'installateur
```

L'interface se trouve dans `octool/src` (HTML et JavaScript sans framework), le code natif dans `octool/src-tauri/src` (Rust). Le dossier `design/` contient les maquettes de l'interface.

## Contribuer

Les signalements de bugs et les propositions sont les bienvenus dans les [issues](https://github.com/zephiq/octool/issues). Pour un bug, indiquez la version d'Octool, l'outil utilisé et le type de fichier. Les changements de chaque version sont décrits dans [CHANGELOG.md](CHANGELOG.md).

## Licence

Le code d'Octool est publié sous licence [MIT](LICENSE). Les moteurs téléchargés au premier lancement et les polices intégrées gardent leur propre licence : voir [THIRD-PARTY.md](THIRD-PARTY.md).
