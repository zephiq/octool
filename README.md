<div align="center">

<img src="docs/captures/banniere.svg" alt="Octool" width="100%">

### Dépose un fichier. Octool comprend ce que c'est et te propose les bons outils.

![Licence MIT](https://img.shields.io/badge/licence-MIT-d4351c)
![Windows](https://img.shields.io/badge/plateforme-Windows-17140f)
![Hors ligne](https://img.shields.io/badge/100%25-hors%20ligne-17140f)
![Version](https://img.shields.io/badge/version-0.1.0%20b%C3%AAta-d4351c)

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
| 🎬 **Vidéo** | Compresser, couper, convertir, fusionner, éditer, sous-titres, créer un GIF, passer en 60 images par seconde… |
| 🎧 **Audio** | Convertir, extraire, alléger. |
| 🖼️ **Images** | Convertir, compresser, redimensionner, agrandir ×4 par IA. |
| 📦 **Archives** | Compresser et extraire. |
| ⬇️ **Téléchargement** | Colle un lien, choisis le format (vidéo ou audio) et la qualité, avec la taille estimée. |
| 📤 **Envoyer** | Échange des fichiers entre ton PC et ton téléphone sur le même Wi-Fi : le téléphone scanne un QR code, sans app à installer. Crée aussi des QR codes. |
| 📄 **PDF** | Fusionner, découper, compresser, protéger par mot de passe, filigrane, poser sa signature, convertir en images (et l'inverse). |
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

> Octool est en **bêta**.

1. Va dans les [**Releases**](../../releases) et télécharge `Octool_x64-setup.exe`.
2. Lance l'installateur.
3. Au **premier lancement**, Octool télécharge ses moteurs (environ **120 Mo**), une seule fois.
4. C'est fini : ensuite tout fonctionne **hors ligne**, sauf le téléchargement de liens, qui a bien sûr besoin d'Internet.

**Windows SmartScreen** peut afficher « Windows a protégé votre ordinateur ». C'est normal : le setup n'est pas signé. Clique sur **Informations complémentaires**, puis sur **Exécuter quand même**.

## 🔒 Vie privée

- Tes fichiers restent sur ton PC : rien n'est envoyé nulle part.
- Pas de compte, pas de publicité, pas de suivi.
- Le seul accès réseau est le téléchargement des moteurs au premier lancement, et les liens que tu colles toi-même.

## ❓ Questions fréquentes

**Octool est-il vraiment gratuit ?**
Oui, et il le restera. Le code est sous licence MIT.

**Faut-il Internet ?**
Seulement au premier lancement (moteurs) et pour télécharger un lien. Le reste marche sans connexion.

**Mes fichiers d'origine sont-ils modifiés ?**
Jamais. Octool crée un nouveau fichier à côté de l'original. Tu peux le renvoyer à la Corbeille depuis l'app.

**Et Mac ou Linux ?**
Pour l'instant, Octool ne vise que Windows.

**Qu'est-ce qui arrive ensuite ?**
La reconnaissance de texte (OCR) dans les PDF, le détourage d'images et l'enregistrement audio.

## 🤝 Contribuer

Une idée, un bug, un outil qui manque ? Ouvre une [issue](../../issues). Les contributions sont les bienvenues : le code de l'application est dans le dossier [`octool/`](octool) et les maquettes de design dans [`design/`](design).

## 📜 Licence

MIT, voir [LICENSE](LICENSE).
