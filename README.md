# notesapp

Notes Markdown locales, synchronisées entre plusieurs PC par un dépôt GitHub privé.

- [Architecture, choix techniques et plan](docs/ARCHITECTURE.md)
- [Format du dépôt de notes](docs/FORMAT.md)

## État

L'application de bureau, la CLI, la synchro automatique, le règlement des conflits et l'import Joplin fonctionnent. Les
rappels s'écrivent et s'affichent, mais aucune alerte ne part encore : ce sera le rôle du serveur du NAS (phase 3), qui n'est
pas commencé.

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

- **Synchro** : elle part 10 s après la dernière frappe, au démarrage, au retour dans la fenêtre et à la fermeture. L'app
  cherche aussi des nouveautés chaque minute (5 min en arrière-plan). L'état s'affiche en bas à gauche.
- **Conflits** : si le même passage change sur deux PC, les deux versions sont gardées. « Comparer » permet de choisir
  passage par passage ; le résultat s'annule.
- **Joplin** : Ctrl+K puis « Importer depuis Joplin ». Joplin n'est pas modifié, et relancer l'import n'ajoute que les
  nouvelles notes.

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
| Ctrl+Maj+B, Ctrl+Maj+L | Carnets, thème |
| Flèches, Entrée, Suppr | Dans la liste : parcourir, écrire, supprimer (annulable) |

## CLI

```powershell
cargo build --release
.\target\release\notes.exe init C:\Notes --remote https://github.com/<compte>/<depot-prive>.git
$env:NOTES_VAULT = "C:\Notes"
.\target\release\notes.exe new "Courses" -n Maison -b "- [ ] pain due:2027-01-05 p:1"
.\target\release\notes.exe todos
.\target\release\notes.exe import-joplin
.\target\release\notes.exe sync
```

Sans `--remote`, le coffre reste local. L'app et la CLI peuvent travailler en même temps sur le même coffre.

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
crates/server/      phase 3 : webhook, planificateur, Telegram
app/src-tauri/      fenêtre Tauri v2 et commandes appelées par l'interface
app/src/            interface Svelte 5 ; `lib/editor/` contient les deux éditeurs
docs/
.github/workflows/  tests, builds et releases
```
