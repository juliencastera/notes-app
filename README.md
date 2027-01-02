# Notes

**Tu l'avais noté. Tu as oublié de le faire.**

Notes réunit les cases à cocher de toutes tes notes dans une seule liste, rangée par date. Coche d'un côté, c'est fait des
deux. Tape « Rappeler le menuisier demain 9h » : la date est comprise, et la ligne s'écrit dans un fichier Markdown à toi,
synchronisé entre tes PC par ton dépôt GitHub privé.

- [Architecture, choix techniques et plan](docs/ARCHITECTURE.md)
- [Format du dépôt de notes](docs/FORMAT.md)
- [Partage web](docs/PARTAGE.md)
- [Page de présentation](docs/SITE.md)

## État

L'application de bureau, la CLI, les profils, la synchro automatique, le règlement des conflits et l'import Joplin
fonctionnent. Le serveur envoie les rappels par Telegram, prévient les PC des nouveautés et montre les notes partagées par
un lien ; sans lui, un rappel s'affiche dans l'app, sans alerte. Google Agenda reste à essayer avec un vrai compte.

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

Sur un deuxième PC, un code suffit : dans les réglages du premier (Ctrl+,), « Relier un autre PC » le copie, et le premier
lancement du second le demande. Il contient l'adresse du dépôt et, s'il y en a un, le serveur avec son jeton : passe-le par
un gestionnaire de mots de passe. Il n'ouvre pas les notes : chaque PC doit être connecté à GitHub. Git doit être installé.

- **Windows** : Git ouvre une fenêtre de connexion au premier besoin.
- **Debian, Ubuntu** : à faire une fois dans un terminal, avant de coller le code.

  ```sh
  sudo apt install gh
  gh auth login        # choisir HTTPS
  gh auth setup-git
  ```

  Avec une clé SSH déjà en place, ceci suffit : `git config --global url."git@github.com:".insteadOf "https://github.com/"`

- **Profils** : « Perso » existe d'office ; ajoute « Pro » depuis le menu en haut à gauche. L'app n'en montre qu'un à la
  fois : notes, todos, carnets, tags et recherche. Tous partagent le même dépôt GitHub. Le menu au-dessus d'une note la
  range dans un autre profil.
- **Profil à l'ouverture** : dans les réglages, sur chaque PC, choisis le dernier utilisé, toujours le même, ou selon
  l'heure et le jour. Un choix fait à la main tient jusqu'au prochain changement d'heure.
- **Texte ou Markdown** : Ctrl+E passe de l'un à l'autre, et ce que tu ne changes pas reste écrit tel quel dans le fichier.
  Du Markdown collé se met en forme ; Ctrl+Maj+V colle le texte brut. Un bloc HTML se modifie sur place, en source.
- **Images** : colle, dépose ou choisis-les avec le bouton de la barre. Elles sont copiées dans le coffre et synchronisées.
  Une image que plus aucune note ne montre, corbeille comprise, quitte le coffre et GitHub après une heure. Elle reste dans
  l'historique Git : si tu annules ou reviens à une version qui la montrait, elle revient.
- **Citer une note** : `[[` puis quelques lettres, ou Ctrl+L ; une note qui n'existe pas encore se crée au passage. En bas
  d'une note, la liste de celles qui la citent.
- **Tableaux** : le bouton de la barre ouvre une grille où choisir la taille. Dans le tableau, Tab avance, Entrée descend
  et les poignées ajoutent, déplacent, alignent ou suppriment lignes et colonnes.
- **Largeur des volets** : tire le bord droit des carnets ou de la liste, ou choisis-le avec Tab puis ← et →. Un
  double-clic revient à la largeur d'origine. Chaque PC garde la sienne.
- **Carnets** : clic droit pour épingler, changer l'icône (ou mettre un emoji) et sa couleur. L'ordre se règle en glissant,
  ou avec Alt+↑ et Alt+↓. Tout est synchronisé avec les notes. Un clic sur « Carnets » ou « Tags » replie la section, sur
  ce PC.
- **Liste des notes** : la plus récente d'abord, sous « Aujourd'hui », « Hier », « Cette semaine », puis le mois.
- **Notes épinglées** : l'épingle au survol d'une note, le clic droit ou Ctrl+K la gardent en tête de son carnet et de
  « Toutes les notes », sur tous les PC.
- **Listes à part** : une liste d'envies ou de courses encombre les todos ? Clic droit sur la note, « Ne pas montrer dans
  Todos ». Ses cases se cochent toujours dans la note ; seules celles qui ont une échéance ou un rappel restent dans Todos.
- **Échéance et rappel** : dans le texte, une pastille qui se clique pour la régler. Suppr, le curseur juste avant,
  l'efface d'un bloc. Copier un todo copie aussi son rappel. Le mode Markdown montre l'écriture d'origine (`due:`, `remind:`).
- **Todos** : ce qui est fini aujourd'hui reste sous la liste, et l'onglet « Terminés » garde l'historique par jour. Le
  champ du haut ajoute à la note « À trier » du profil (« Inbox » si l'app l'a créée en anglais), et comprend les
  échéances dans la langue de l'interface : « Appeler Paul demain 9h ». Cocher un todo répété écrit le suivant ; coché en
  retard, il saute les jours manqués.
- **Todos d'une note** : son en-tête dit combien il en reste. Un clic les montre tous, à cocher sur place, même ceux que
  l'éditeur laisse en texte (HTML). La liste des notes affiche le même compte.
- **Sommaire** : à partir de trois titres, un bouton en haut de la note les liste ; un clic y mène, et ils viennent en haut
  de la page. Aussi par Ctrl+K, « Sommaire de la note ».
- **Todos numérotés** : dans une liste numérotée, le bouton Todo ajoute une case à la ligne, ou `[ ]` puis Espace au début.
  Le bouton Liste numérotée numérote des todos sans perdre leurs cases. Dans le fichier, c'est `1. [ ] texte`.
- **Corbeille** : notes et carnets supprimés y attendent, sur tous les PC. Un carnet part avec ses notes, ou sans elles. Le
  ménage se fait après 30 jours ; la durée se change dans la corbeille ou les réglages, et vaut pour tous les PC.
  Un clic ou Entrée montre une note supprimée en lecture seule, avec de quoi la restaurer ou l'effacer.
- **Versions précédentes** : au clic droit sur une note ou par Ctrl+K, jour par jour, avec le PC qui les a écrites et ce
  qui a changé depuis. On copie un passage perdu, ou on revient à une version ; le texte d'aujourd'hui en devient une à
  son tour, rien ne s'efface de l'historique.
- **Couleurs** : chaque tag et chaque carnet a sa couleur d'office, la même sur tous les PC. Pour changer celle d'un tag,
  clique dessus au-dessus de la note, ou clic droit dessus dans la barre latérale. « Automatique » y revient.
- **Thèmes** : dans les réglages (Ctrl+,), section « Apparence ». Clairs : Notes clair, Papier, Brume. Sombres : Notes
  sombre, One Dark, Terracotta, Forêt. « Système » suit le réglage de l'ordinateur, avec un thème préféré de chaque
  côté. Le choix reste sur ce PC (`localStorage` de la fenêtre) : il n'entre ni dans les notes, ni sur GitHub. Pour
  ajouter un thème, ajouter une entrée à `THEMES` dans `app/src/lib/themes.ts` ; `pnpm test` en vérifie les contrastes.
- **Langue** : français ou anglais, dans les réglages, section « Apparence ». Au premier démarrage, celle du système :
  français s'il est en français, sinon anglais. Le choix reste sur ce PC. Un texte s'écrit dans ses deux langues au même
  endroit, `t("…", "…")` dans l'interface et `tr!("…", "…")` en Rust ; `pnpm test` signale un texte resté en français. La
  CLI et les messages Telegram du serveur restent en français.
- **Raccourcis** : F1 ouvre le guide, avec les plus utiles et la liste complète. Dans les réglages, « Personnaliser les
  raccourcis » les change en direct : cherche par nom ou en appuyant sur les touches, puis frappe la nouvelle combinaison.
  Ils sont synchronisés avec tes autres PC. Un raccourci « pour ce PC seulement » passe devant et n'est jamais envoyé ; le
  mode « Locaux » coupe toute synchro des raccourcis sur ce PC. Changer de mode n'efface rien. Pour en ajouter un au
  programme, ajouter une entrée à `SHORTCUTS` dans `app/src/lib/shortcuts.ts`.
- **Clic droit** : sur une note, un carnet, un tag, un todo ou le texte. Maj + clic droit ouvre le menu du système, avec
  l'orthographe.
- **Synchro** : elle part une minute après la dernière frappe (toutes les 10 min si tu écris sans t'arrêter), au démarrage
  et à la fermeture ; Ctrl+S l'envoie tout de suite. L'app cherche aussi des nouveautés au retour dans la fenêtre et chaque
  minute (5 min en arrière-plan) ; avec le serveur, elles arrivent tout de suite, ou dès que tu as fini d'écrire. L'état
  s'affiche en bas à gauche.
- **Conflits** : si le même passage change sur deux PC, les deux versions sont gardées. « Comparer » permet de choisir
  passage par passage, ou de garder deux notes ; le résultat s'annule.
- **Joplin** : Ctrl+K puis « Importer depuis Joplin ». Tu choisis les carnets à ranger dans le profil affiché. Joplin
  n'est pas modifié, et relancer l'import n'ajoute que les nouvelles notes.
- **Partager une note** : le bouton en haut de la note, le clic droit, Ctrl+Maj+E ou Ctrl+K, puis Entrée : le lien est
  copié. Qui le reçoit lit la note dans son navigateur, sans compte, avec tes modifications suivantes. Le lien expire après
  7 jours ; la même fenêtre change cette durée, ajoute un mot de passe ou arrête le partage, aussitôt. « Partagées », dans
  la barre latérale, réunit ces notes. Il faut le serveur, relié par son adresse en `https://`.
- **Mises à jour** : l'app signale une nouvelle version au démarrage, et dans les réglages sur demande. « Installer » la
  télécharge, vérifie sa signature, enregistre les notes, l'installe et redémarre. Sous Linux, le système demande le mot de
  passe.

Les touches d'origine, avant tes changements :

| Raccourci | Action |
|---|---|
| Ctrl+N | Nouvelle note |
| Ctrl+K | Aller à une note, un carnet, un tag ou une commande ; chercher dans le texte des notes ; épingler, ranger, dupliquer ou supprimer la note ouverte |
| Ctrl+F | Rechercher dans la note ouverte, ou dans toutes depuis la liste |
| Alt+← / Alt+→ | Revenir à la note d'avant, ou repartir (aussi avec les boutons latéraux de la souris) |
| Ctrl+Maj+F | Rechercher dans toutes les notes |
| Ctrl+1 | Revenir aux notes là où tu en étais ; si tu y es déjà, toutes les notes |
| Ctrl+2, Ctrl+3 | Todos, corbeille |
| Ctrl+E | Passer du texte au Markdown |
| Ctrl+T | Transformer la ligne en todo |
| Ctrl+R | Échéance, rappel, priorité |
| Ctrl+L, ou `[[` dans le texte | Citer une note |
| Ctrl+Maj+T | Insérer un tableau |
| Ctrl+B, Ctrl+I, Ctrl+Maj+S | Gras, italique, barré |
| Ctrl+Maj+7, 8, 9 | Liste numérotée, à puces, de todos |
| Ctrl+Alt+1 à 6, Ctrl+Alt+0 | Titres, texte simple |
| Ctrl+Alt+C | Bloc de code |
| Maj+Entrée | Aller à la ligne sans nouveau paragraphe |
| Ctrl+S | Synchroniser |
| Ctrl+Maj+E | Partager la note par un lien |
| Ctrl+Maj+P | Profil suivant, en boucle |
| F1 | Guide des raccourcis |
| F11 | Mode concentration : ne garder que la page |
| Ctrl+Maj+B, Ctrl+Maj+L | Carnets, thème clair ou sombre |
| Ctrl+, | Réglages : langue, profils, corbeille, serveur, version |
| Retour arrière | Dans l'ajout d'un todo, juste après une échéance comprise : la laisser en texte |
| Flèches, Entrée, Ctrl+Entrée, Suppr | Dans la corbeille : parcourir, lire, restaurer, effacer |
| Flèches, Entrée, Suppr | Dans la liste : parcourir, écrire, supprimer (annulable) |
| Ctrl+clic, Maj+clic, Maj+flèches, Ctrl+A | Dans la liste : choisir plusieurs notes, puis les ranger ou les supprimer ensemble |

## CLI

```powershell
cargo build --release
.\target\release\notes.exe init C:\Notes --remote https://github.com/<compte>/<depot-prive>.git
$env:NOTES_VAULT = "C:\Notes"
.\target\release\notes.exe new "Courses" -n Maison -b "- [ ] pain due:2027-01-05 p:1"
.\target\release\notes.exe todos
.\target\release\notes.exe list                  # aussi : show, search, link ; `notes --help` les détaille
.\target\release\notes.exe profiles
.\target\release\notes.exe -P Pro todos          # un profil ajouté dans l'app ; aussi par la variable NOTES_PROFILE
.\target\release\notes.exe -P Pro new "Réunion"
.\target\release\notes.exe import-joplin
.\target\release\notes.exe sync
```

Sans `--remote`, le coffre reste local. L'app et la CLI peuvent travailler en même temps sur le même coffre.

## Serveur

Facultatif. Il lit le dépôt de notes et envoie les rappels même PC éteints. Sous chaque rappel Telegram, « +15 min » et
« Demain » le redemandent plus tard, et « Fait » coche le todo dans la note. Il montre aussi les notes partagées, et elles
seules, à l'adresse `/p/<jeton>`.

```powershell
docker build -f crates/server/Dockerfile -t notes-server .
```

Le conteneur tourne sans privilège et en lecture seule. Il lui faut un volume `/data` accessible à l'utilisateur 568, une
clé de déploiement GitHub, et un proxy HTTPS devant le port 8080. Une clé en lecture seule suffit à tout, sauf au bouton
« Fait » : pour lui, coche *Allow write access* en ajoutant la clé au dépôt de notes.

| Variable | Rôle |
|---|---|
| `NOTES_REPO` | `git@github.com:<compte>/<depot-prive>.git` |
| `NOTES_DEPLOY_KEY` | chemin de la clé de déploiement |
| `NOTES_API_TOKEN` | jeton à coller dans l'app (Ctrl+,) ; il ouvre aussi les partages, garde-le pour toi ; `openssl rand -hex 32` |
| `GITHUB_WEBHOOK_SECRET` | secret du webhook GitHub ; `openssl rand -hex 32` |
| `TZ`, `POLL_SECONDS` | `Europe/Paris` ; 300, si un webhook se perd |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | bot créé avec @BotFather, conversation qui reçoit les rappels |
| `NOTES_SITE` | facultatif : `/usr/share/notes-site` montre la [page de présentation](docs/SITE.md) à la racine ; sans lui, elle répond 404 |
| `GOOGLE_KEY_FILE`, `GOOGLE_CALENDAR_ID` | facultatif : clé d'un compte de service, agenda partagé avec lui en écriture |

`TELEGRAM_CHAT_ID_PRO` et `GOOGLE_CALENDAR_ID_PRO` donnent au profil `pro` sa propre destination. Sans la variable générale,
seuls les profils nommés sont servis.

- Le volume `/data` garde les partages (`shares.db`) : l'effacer coupe les liens déjà envoyés.
- Devant le port 8080, le proxy doit laisser passer toutes les adresses sans page de connexion : sinon, les destinataires
  d'un lien la verraient à la place de la note.
- Webhook GitHub : `https://<adresse>/webhook/github`, type `application/json`, événement *push*.
- `notes-server check`, dans le conteneur, essaie chaque réglage, et dit si « Fait » pourra écrire. Il n'envoie
  rien sur Telegram, sauf avec `--message`.

## Tests

```powershell
cargo test
cd app; pnpm check; pnpm test
cd ../site; pnpm check; pnpm build
```

## Commits et versions

Les messages suivent [Conventional Commits](https://www.conventionalcommits.org/fr) : `feat(sync): …`, `fix(editor): …`,
`docs: …`. `pnpm commit`, depuis `app/`, les compose avec commitizen.

À chaque push sur `main`, release-please met à jour une PR « release » : numéro de version et `CHANGELOG.md`. La
fusionner prépare la release, que GitHub Actions publie une fois l'installeur Windows et le paquet Debian/Ubuntu prêts.
À chaque push, sur `main` comme ailleurs, les mêmes tests et les mêmes builds tournent sans rien publier : attends
qu'ils soient verts avant de fusionner.

À régler une fois dans GitHub :

- *Settings › Actions › General › Allow GitHub Actions to create and approve pull requests* ;
- *Settings › Secrets and variables › Actions* : le secret `TAURI_SIGNING_PRIVATE_KEY`, contenu de la clé privée créée par
  `pnpm tauri signer generate`. Elle signe les mises à jour, et sa clé publique est dans `tauri.conf.json`. Garde-la à
  l'abri : si elle est perdue, les apps installées refuseront les versions suivantes, à réinstaller à la main.

## Arborescence

```
crates/core/        format de note, todos, index SQLite, synchro : partagé par tout le reste
crates/cli/         binaire `notes`
crates/server/      `notes-server` : rappels Telegram, Google Agenda, webhook, nouvelles en direct, notes partagées
app/src-tauri/      fenêtre Tauri v2 et commandes appelées par l'interface
app/src/            interface Svelte 5 ; `lib/editor/` contient les deux éditeurs
site/               page de présentation, construite en HTML statique
docs/
.github/workflows/  tests, builds et releases
```
