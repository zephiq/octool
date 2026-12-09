<div align="center">

<img src="docs/captures/banniere.svg" alt="Octool" width="100%">

### Dépose un fichier. Octool comprend ce que c'est et te propose les bons outils.

![Licence MIT](https://img.shields.io/badge/licence-MIT-d4351c)
![Windows](https://img.shields.io/badge/plateforme-Windows-17140f)
![Hors ligne](https://img.shields.io/badge/100%25-hors%20ligne-17140f)
![Version](https://img.shields.io/badge/version-1.0.0-d4351c)

[Télécharger](../../releases) · [Fonctions](#-ce-quoctool-fait) · [Installation](#-installation) · [FAQ](#-questions-fréquentes)

<br>

<img src="docs/captures/home.png" alt="L'accueil d'Octool : une pieuvre dont chaque tentacule mène à une section" width="85%">

</div>

<br>

## 🐙 Une pieuvre, sept tentacules

Octool est une boîte à outils de bureau pour Windows. Elle est **gratuite**, **open source** et fonctionne **100 % hors ligne**.

Au centre, une pieuvre d'encre. Chaque tentacule mène à une section : **Vidéo, Audio, Images, Archives, Téléchargement, PDF, Envoyer**. Tu déposes un fichier, les tentacules qui ne servent à rien s'effacent et il ne reste que les bons choix.

## ✨ Ce qu'Octool fait

| | |
|---|---|
| 🔍 **Il analyse d'abord** | Dépose un fichier ou colle un lien : Octool regarde ce qu'il contient et ne propose que les options qui ont du sens. |
| 🎬 **Vidéo** | Compresser, couper, convertir, fusionner, éditer, sous-titres, créer un GIF, extraire une image, agrandir ×2/×4 et passer en 60 images par seconde par IA. |
| 🎧 **Audio** | Convertir, couper, fusionner, enregistrer au micro, et améliorer le son en une passe (bruit de fond, graves et aigus, volume). |
| 🖼️ **Images** | Convertir, compresser, ajuster (pivoter, miroir, taille), retirer le fond et agrandir ×4 par IA. |
| 📦 **Archives** | Créer et extraire, y compris les archives protégées par mot de passe. |
| ⬇️ **Téléchargement** | Colle un lien, choisis le format (vidéo ou audio) et la qualité, avec la taille estimée. |
| 📤 **Envoyer** | Échange des fichiers entre ton PC et ton téléphone sur le même Wi-Fi : le téléphone scanne un QR code, sans app à installer. Crée aussi des QR codes. |
| 📄 **PDF** | Fusionner, découper (en cliquant sur les pages), compresser, rendre un scan cherchable (OCR), protéger par mot de passe, filigrane, poser sa signature où tu veux, convertir en images (et l'inverse). |
| 👁️ **Aperçu et enchaînement** | Regarde une image, une vidéo, un son ou un PDF en plein écran, compare avant et après, puis continue avec le résultat dans un autre outil sans le redéposer. |
| 🗑️ **Récents et corbeille** | Retrouve tes travaux, restaure-les, ou envoie les fichiers créés à la Corbeille de Windows. Tes fichiers d'origine ne sont jamais touchés. |
| ⌨️ **Clavier complet** | Flèches, Entrée, Échap et `Ctrl K` pour chercher un outil : aucune souris nécessaire. |

## 📸 Aperçus

<table>
<tr>
<td width="50%"><img src="docs/captures/section.png" alt="La section Vidéo"><br><sub><b>Une section</b> : les outils d'un coup d'œil, avec le fil d'Ariane.</sub></td>
<td width="50%"><img src="docs/captures/compress.png" alt="Compresser une vidéo"><br><sub><b>Compresser</b> : choisis un préréglage, Octool règle le reste.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/captures/cut.png" alt="Couper une vidéo"><br><sub><b>Couper</b> : garde seulement le passage qui t'intéresse.</sub></td>
<td width="50%"><img src="docs/captures/bin.png" alt="La corbeille d'Octool"><br><sub><b>Corbeille</b> : restaure, oublie ou supprime les fichiers créés.</sub></td>
</tr>
</table>

## 💾 Installation

1. Va dans les [**Releases**](../../releases) et télécharge `Octool_x64-setup.exe`.
2. Lance l'installateur.
3. Au **premier lancement**, Octool télécharge ses moteurs (environ **250 Mo**), une seule fois.
4. C'est fini : ensuite tout fonctionne **hors ligne**, sauf le téléchargement de liens, qui a bien sûr besoin d'Internet.

Les outils d'IA (agrandissement, 60 images par seconde, détourage, OCR) téléchargent leur modèle **la première fois que tu les utilises**, de 4 à 190 Mo selon l'outil. Octool te prévient avant.

**Windows SmartScreen** peut afficher « Windows a protégé votre ordinateur ». C'est normal : le setup n'est pas signé. Clique sur **Informations complémentaires**, puis sur **Exécuter quand même**.

## 🔒 Vie privée

- Tes fichiers restent sur ton PC : rien n'est envoyé nulle part.
- Pas de compte, pas de publicité, pas de suivi.
- Les seuls accès à Internet sont le téléchargement des moteurs et des modèles d'IA (une fois), et les liens que tu colles toi-même.
- L'IA tourne sur ton PC : tes images, vidéos et PDF ne partent sur aucun serveur.
- **Envoyer** reste sur ton Wi-Fi : le lien contient une clé secrète et le partage s'arrête tout seul après 15 minutes sans activité.

## ❓ Questions fréquentes

**Octool est-il vraiment gratuit ?**
Oui, et il le restera. Le code est sous licence MIT.

**Faut-il Internet ?**
Seulement au premier lancement (moteurs), à la première utilisation d'un outil d'IA (son modèle) et pour télécharger un lien. Le reste marche sans connexion.

**Mes fichiers d'origine sont-ils modifiés ?**
Jamais. Octool crée un nouveau fichier à côté de l'original. Tu peux le renvoyer à la Corbeille depuis l'app.

**Et Mac ou Linux ?**
Pour l'instant, Octool ne vise que Windows.

**Faut-il une carte graphique pour l'IA ?**
L'agrandissement et les 60 images par seconde utilisent la carte graphique (Vulkan) : ils marchent sur la plupart des PC récents, plus ou moins vite. Le détourage et l'OCR tournent sur le processeur.

## 🤝 Contribuer

Une idée, un bug, un outil qui manque ? Ouvre une [issue](../../issues). Les contributions sont les bienvenues : le code de l'application est dans le dossier [`octool/`](octool) et les maquettes de design dans [`design/`](design).

## 📜 Licence

MIT, voir [LICENSE](LICENSE).
