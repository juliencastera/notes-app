# notesapp

Notes Markdown locales, synchronisées entre plusieurs PC par un dépôt GitHub privé.

- [Architecture, choix techniques et plan](docs/ARCHITECTURE.md)
- [Format du dépôt de notes](docs/FORMAT.md)

## État

L'application de bureau, la CLI, les profils, la synchro automatique, le règlement des conflits et l'import Joplin
fonctionnent. Le serveur (rappels Telegram, Google Agenda, nouvelles en direct) est écrit et testé, mais pas encore
installé : d'ici là, un rappel s'écrit et s'affiche dans l'app, sans alerte.

## Installer

Télécharge le fichier de ton système dans les [releases](https://github.com/juliencastera/notes-app/releases) :

- **Windows** : `Notes_<version>_x64-setup.exe`. Il faut [git](https://git-scm.com/download/win). L'installeur n'est pas
  signé : Windows peut afficher un avertissement au premier lancement.
- **Debian 12, Ubuntu 22.04 et suivants** : `sudo apt install ./Notes_<version>_amd64.deb`

## Construire l'application

Il faut Rust 1.98, Node, pnpm et git.

```powershell
cd app
pnpm install
pnpm tauri dev                 # développement
pnpm tauri build --no-bundle   # target\release\notes-app.exe
```

## Utiliser

Au premier lancement, choisis un dossier vide et, si tu veux synchroniser, l'adresse d'un dépôt GitHub privé.

- **Profils** : « Perso » existe d'office ; ajoute « Pro » depuis le menu en haut à gauche. L'app n'en montre qu'un à la
  fois : notes, todos, carnets, tags et recherche. Tous partagent le même dépôt GitHub. Le menu au-dessus d'une note la
  range dans un autre profil.
- **Synchro** : elle part 10 s après la dernière frappe, au démarrage, au retour dans la fenêtre et à la fermeture. L'app
  cherche aussi des nouveautés chaque minute (5 min en arrière-plan). L'état s'affiche en bas à gauche.
- **Conflits** : si le même passage change sur deux PC, les deux versions sont gardées. « Comparer » permet de choisir
  passage par passage ; le résultat s'annule.
- **Joplin** : Ctrl+K puis « Importer depuis Joplin ». Tu choisis les carnets à ranger dans le profil affiché. Joplin
  n'est pas modifié, et relancer l'import n'ajoute que les nouvelles notes.
- **Mises à jour** : l'app signale une nouvelle version et ouvre le téléchargement de l'installeur.

| Raccourci | Action |
|---|---|
| Ctrl+N | Nouvelle note |
| Ctrl+K | Aller à une note ou une commande |
| Ctrl+F | Rechercher |
| Ctrl+1, Ctrl+2 | Notes, todos |
| Ctrl+E | Passer du texte au Markdown |
| Ctrl+T | Transformer la ligne en todo |
| Ctrl+R | Échéance, rappel, priorité |
| Ctrl+L, ou `[[` dans le texte | Citer une note |
| Ctrl+B, Ctrl+I | Gras, italique |
| Ctrl+S | Synchroniser |
| Ctrl+Maj+P | Profil suivant |
| Ctrl+Maj+B, Ctrl+Maj+L | Carnets, thème |
| Ctrl+, | Réglages : profils, serveur, version |
| Flèches, Entrée, Suppr | Dans la liste : parcourir, écrire, supprimer (annulable) |

## CLI

```powershell
cargo build --release
.\target\release\notes.exe init C:\Notes --remote https://github.com/<compte>/<depot-prive>.git
$env:NOTES_VAULT = "C:\Notes"
.\target\release\notes.exe new "Courses" -n Maison -b "- [ ] pain due:2027-01-05 p:1"
.\target\release\notes.exe todos
.\target\release\notes.exe profiles
.\target\release\notes.exe -P Pro todos          # un seul profil ; aussi par la variable NOTES_PROFILE
.\target\release\notes.exe -P Pro new "Réunion"
.\target\release\notes.exe import-joplin
.\target\release\notes.exe sync
```

Sans `--remote`, le coffre reste local. L'app et la CLI peuvent travailler en même temps sur le même coffre.

## Serveur

Facultatif. Il lit le dépôt de notes, sans pouvoir y écrire, et envoie les rappels même PC éteints.

```powershell
docker build -f crates/server/Dockerfile -t notes-server .
```

Le conteneur tourne sans privilège et en lecture seule. Il lui faut un volume `/data` accessible à l'utilisateur 568, une
clé de déploiement GitHub en lecture seule, et un proxy HTTPS devant le port 8080.

| Variable | Rôle |
|---|---|
| `NOTES_REPO` | `git@github.com:<compte>/<depot-prive>.git` |
| `NOTES_DEPLOY_KEY` | chemin de la clé de déploiement |
| `NOTES_API_TOKEN` | jeton à coller dans l'app (Ctrl+,) ; `openssl rand -hex 32` |
| `GITHUB_WEBHOOK_SECRET` | secret du webhook GitHub ; `openssl rand -hex 32` |
| `TZ`, `POLL_SECONDS` | `Europe/Paris` ; 300, si un webhook se perd |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | bot créé avec @BotFather, conversation qui reçoit les rappels |
| `GOOGLE_KEY_FILE`, `GOOGLE_CALENDAR_ID` | facultatif : clé d'un compte de service, agenda partagé avec lui en écriture |

`TELEGRAM_CHAT_ID_PRO` et `GOOGLE_CALENDAR_ID_PRO` donnent au profil `pro` sa propre destination. Sans la variable générale,
seuls les profils nommés sont servis.

- Webhook GitHub : `https://<adresse>/webhook/github`, type `application/json`, événement *push*.
- `notes-server check`, dans le conteneur, essaie chaque réglage et envoie un message Telegram.

## Tests

```powershell
cargo test
cd app; pnpm check; pnpm test
```

## Commits et versions

Les messages suivent [Conventional Commits](https://www.conventionalcommits.org/fr) : `feat(sync): …`, `fix(editor): …`,
`docs: …`. `pnpm commit`, depuis `app/`, les compose avec commitizen.

À chaque push sur `main`, release-please met à jour une PR « release » : numéro de version et `CHANGELOG.md`. La
fusionner publie la release, puis GitHub Actions y ajoute l'installeur Windows et le paquet Debian/Ubuntu. Sur les autres
branches, les mêmes tests et les mêmes builds tournent sans rien publier.

À régler une fois dans GitHub : *Settings › Actions › General › Allow GitHub Actions to create and approve pull requests*.

## Arborescence

```
crates/core/        format de note, todos, index SQLite, synchro : partagé par tout le reste
crates/cli/         binaire `notes`
crates/server/      `notes-server` : rappels Telegram, Google Agenda, webhook, nouvelles en direct
app/src-tauri/      fenêtre Tauri v2 et commandes appelées par l'interface
app/src/            interface Svelte 5 ; `lib/editor/` contient les deux éditeurs
docs/
.github/workflows/  tests, builds et releases
```
