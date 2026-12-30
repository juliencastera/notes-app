# notesapp

Notes Markdown locales, synchronisées entre plusieurs PC par un dépôt GitHub privé.

- [Architecture, choix techniques et plan](docs/ARCHITECTURE.md)
- [Format du dépôt de notes](docs/FORMAT.md)

## État

L'application de bureau, la CLI et la synchronisation avec gestion des conflits fonctionnent. La synchro se lance à la
main (Ctrl+S). Les rappels s'écrivent et s'affichent, mais aucune alerte ne part encore : ce sera le rôle du serveur du
NAS (phase 3), qui n'est pas commencé.

## Application

Il faut Rust 1.98, Node, pnpm et git.

```powershell
cd app
pnpm install
pnpm tauri dev                 # développement
pnpm tauri build --no-bundle   # target\release\notes-app.exe
```

Au premier lancement, choisis un dossier vide et, si tu veux synchroniser, l'adresse d'un dépôt GitHub privé.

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
.\target\release\notes.exe sync
```

Sans `--remote`, le coffre reste local. L'app et la CLI peuvent travailler en même temps sur le même coffre.

## Tests

```powershell
cargo test
cd app; pnpm check; pnpm test
```

## Arborescence

```
crates/core/        format de note, todos, index SQLite, synchro : partagé par tout le reste
crates/cli/         binaire `notes`
crates/server/      phase 3 : webhook, planificateur, Telegram
app/src-tauri/      fenêtre Tauri v2 et commandes appelées par l'interface
app/src/            interface Svelte 5 ; `lib/editor/` contient les deux éditeurs
docs/
```
