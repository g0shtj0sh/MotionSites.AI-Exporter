# MotionSites — Export complet

Extension Chrome (Manifest V3) qui exporte en **un seul fichier `.txt`** le contenu listé sur [MotionSites](https://motionsites.ai/) :

- **Prompts** (titres, catégories, texte récupéré via la même API que le bouton *Copier* sur le site)
- **Backgrounds** (titres + URLs vidéo, via l’API utilisée pour *Copy URL*)

> Ce dépôt est un projet indépendant : il n’est pas affilié à MotionSites. Utilisez l’extension de façon à respecter les conditions d’utilisation du site et les droits sur les contenus.

## Prérequis

- Google Chrome (ou un navigateur compatible extensions Chromium : Brave, Edge, etc.)
- Un onglet ouvert sur `https://motionsites.ai/` ou `https://www.motionsites.ai/` au moment de l’export

## Installation (mode développeur)

1. Cloner ou télécharger ce dépôt.
2. Ouvrir `chrome://extensions`.
3. Activer le **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée** et sélectionner le dossier qui contient `manifest.json`.

## Utilisation

1. Aller sur **motionsites.ai** (n’importe quelle page du domaine).
2. Si vous voulez les contenus réservés à l’**accès Unlimited**, connectez-vous sur le site comme d’habitude.
3. Cliquer sur l’icône de l’extension, puis sur **Télécharger le .txt**.
4. Un fichier du type `motionsites-export-complet-YYYY-MM-DD-HH-MM-SS.txt` est téléchargé.

Le fichier comporte deux sections : **PROMPTS** puis **BACKGROUNDS**. En cas d’accès refusé pour un élément premium, le texte indique qu’un compte avec accès Unlimited est nécessaire (même logique que sur le site).

## Fonctionnement (résumé technique)

- Un **content script** injecté sur motionsites.ai récupère la configuration Supabase exposée dans le bundle JS du site, ainsi que la liste des prompts (métadonnées dans le bundle).
- Les textes de prompts sont obtenus par appels à la fonction Edge `get-prompt`, avec le jeton de session Supabase présent dans `localStorage` si l’utilisateur est connecté.
- Les backgrounds sont listés via l’API REST `motion_videos`, puis chaque URL est demandée via la fonction Edge `get-video-url`.

Aucun contournement d’authentification : si le serveur refuse l’accès, l’export l’indique dans le fichier.

## Permissions déclarées

| Permission / hôte | Rôle |
|-------------------|------|
| `https://motionsites.ai/*` | Injection du script et exécution dans le contexte de la page |
| `https://www.motionsites.ai/*` | Idem (sous-domaine `www`) |
| `https://*.supabase.co/*` | Appels API depuis la page vers Supabase (Edge functions + REST) |

## Structure du projet

```
├── manifest.json   # Manifest V3, permissions, content script
├── popup.html      # Interface du popup
├── popup.js        # Envoi du message d’export à l’onglet actif
├── content.js      # Logique d’export (bundle, APIs, téléchargement du .txt)
└── README.md
```

## Développement

Après modification de `manifest.json`, `content.js`, `popup.js` ou `popup.html`, recharger l’extension dans `chrome://extensions` (icône de actualisation sur la carte de l’extension).

## Licence

À définir par l’auteur du dépôt (par exemple MIT). Les contenus exportés depuis MotionSites restent soumis aux conditions et droits du site source.
