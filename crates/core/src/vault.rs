//! Le coffre : un clone Git local contenant `notes/`, `notebooks/`, `assets/` et `meta/`.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};
use chrono::{DateTime, Datelike, Utc};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_yaml_ng::Value;
use ulid::Ulid;

use crate::git::{Git, reason, stderr};
use crate::note::{Note, now};
use crate::tr;

const MARKER: &str = "meta/vault.yml";
const LAYOUT: &[(&str, &str)] = &[
    (MARKER, "format: 1\n"),
    // Fins de ligne identiques sur tous les PC ; les pièces jointes ne sont jamais converties.
    (".gitattributes", "* text=auto eol=lf\nassets/** -text\n"),
    ("notes/.gitkeep", ""),
    ("notebooks/.gitkeep", ""),
    ("assets/.gitkeep", ""),
];

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Notebook {
    pub slug: String,
    pub title: String,
    pub profile: String,
    /// Nom d'une icône de l'interface, ou un emoji.
    pub icon: Option<String>,
    /// Nom d'une teinte de l'interface.
    pub color: Option<String>,
    pub pinned: bool,
    /// Rang dans son profil, du plus petit au plus grand. Tous à 0 : par ordre alphabétique.
    pub order: i64,
    /// Dans la corbeille depuis cette date.
    pub deleted: Option<DateTime<Utc>>,
}

/// Ce qu'on change à un carnet sans le renommer.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum NotebookEdit {
    Icon(Option<String>),
    Color(Option<String>),
    Pinned(bool),
    Order(i64),
}

/// Écart entre deux rangs : ranger un carnet entre deux autres ne réécrit alors que sa fiche.
const ORDER_STEP: i64 = 1000;

/// Profil des notes et des carnets qui n'en nomment aucun.
pub const DEFAULT_PROFILE: &str = "perso";

/// Une partie du coffre, montrée séparément. Tous les profils partagent le même dépôt.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Profile {
    pub slug: String,
    pub title: String,
    /// Nom d'une teinte de l'interface.
    pub color: String,
}

pub struct Vault {
    root: PathBuf,
}

impl Vault {
    /// Crée un coffre dans `root`, ou clone `remote` et le complète s'il est vide.
    pub fn init(root: &Path, remote: Option<&str>) -> Result<Self> {
        if root.exists() && fs::read_dir(root)?.next().is_some() {
            bail!(tr!(
                "le dossier {} n'est pas vide : choisis-en un autre, ou crée-en un",
                "the folder {} isn't empty: choose another one, or create one",
                root.display()
            ));
        }
        fs::create_dir_all(root)?;
        let git = Git(root);
        match remote {
            Some(url) => {
                ensure!(
                    !(url.starts_with("http") && url.contains('@')),
                    tr!(
                        "l'URL contient un identifiant, qui serait stocké en clair dans .git/config ; \
                         utilise une URL sans jeton : la connexion à GitHub se fait à part",
                        "the URL contains a credential, which would be stored in plain text in .git/config; \
                         use a URL without a token: the connection to GitHub is made separately"
                    )
                );
                let clone = git.output(["clone", "--quiet", "--", url, "."])?;
                ensure!(clone.status.success(), "{}", reason(&stderr(&clone)));
            }
            None => drop(git.run(["init", "--quiet"])?),
        }
        if !git.ok(["rev-parse", "--verify", "--quiet", "HEAD"])? {
            git.run(["symbolic-ref", "HEAD", "refs/heads/main"])?;
        }
        for (path, content) in LAYOUT {
            let path = root.join(path);
            if !path.exists() {
                fs::create_dir_all(path.parent().unwrap())?;
                fs::write(path, content)?;
            }
        }
        let vault = Self::open(root)?;
        vault.commit_all("notes: initialisation du coffre")?;
        Ok(vault)
    }

    pub fn open(root: &Path) -> Result<Self> {
        ensure!(
            root.is_dir(),
            tr!(
                "le dossier {} est introuvable",
                "the folder {} can't be found",
                root.display()
            )
        );
        ensure!(
            root.join(MARKER).is_file() && root.join(".git").is_dir(),
            tr!(
                "le dossier {} n'a pas été créé par Notes",
                "the folder {} wasn't created by Notes",
                root.display()
            )
        );
        let root = root.to_owned();
        fs::create_dir_all(root.join(".git/notesapp"))?;
        Ok(Vault { root })
    }

    /// Remonte depuis `start` jusqu'à trouver un coffre.
    pub fn discover(start: &Path) -> Result<Self> {
        start
            .ancestors()
            .find(|dir| dir.join(MARKER).is_file())
            .with_context(|| {
                tr!(
                    "aucun coffre ici : utilise --vault, NOTES_VAULT, ou `notes init`",
                    "no vault here: use --vault, NOTES_VAULT, or `notes init`"
                )
            })
            .and_then(Self::open)
    }

    pub fn root(&self) -> &Path {
        &self.root
    }

    /// Adresse du dépôt distant, telle qu'on peut la donner : un identifiant écrit dedans n'en sort pas.
    pub fn remote(&self) -> Result<Option<String>> {
        // Pas `remote get-url`, qui applique les réécritures `insteadOf` de ce PC.
        let url = self
            .git()
            .text(["config", "--get", "--default", "", "remote.origin.url"])?;
        Ok((!url.is_empty()).then(|| match url.split_once("://") {
            Some((scheme @ ("http" | "https"), rest)) => {
                let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
                let host = host.rsplit('@').next().unwrap_or(host);
                format!("{scheme}://{host}/{path}")
            }
            _ => url,
        }))
    }

    /// Fichiers propres à ce PC (index, verrous). Sous `.git/`, ils ne peuvent pas être versionnés par erreur.
    pub fn local(&self, name: &str) -> PathBuf {
        self.root.join(".git/notesapp").join(name)
    }

    pub(crate) fn git(&self) -> Git<'_> {
        Git(&self.root)
    }

    /// Chemin relatif d'une note. Il ne dépend que de l'identifiant : renommer ou déplacer une note vers un autre
    /// carnet ne change aucun chemin, donc aucun lien.
    pub fn note_path(id: &str) -> Result<String> {
        let ulid = Ulid::from_string(id)
            .ok()
            .filter(|ulid| ulid.to_string() == id)
            .with_context(|| tr!("identifiant invalide", "invalid identifier"))?;
        let created = DateTime::<Utc>::from(ulid.datetime());
        Ok(format!("notes/{}/{id}.md", created.year()))
    }

    pub fn load(&self, id: &str) -> Result<Note> {
        let path = Self::note_path(id)?;
        let _settled = self.settled()?;
        let source = patiently(|| fs::read_to_string(self.root.join(&path))).with_context(|| path.clone())?;
        Note::parse(&source).context(path)
    }

    pub fn save(&self, note: &Note) -> Result<()> {
        let _guard = self.write_lock()?;
        self.write_note(note)
    }

    /// Relit la note, la modifie et la réécrit sous un seul verrou : une synchro ne peut pas s'intercaler.
    pub fn update(&self, id: &str, edit: impl FnOnce(&mut Note) -> Result<()>) -> Result<()> {
        let _guard = self.write_lock()?;
        let before = self.load(id)?;
        let mut note = before.clone();
        edit(&mut note)?;
        if !note.reads_like(&before) {
            note.meta.updated = now();
        }
        self.write_note(&note)
    }

    /// À n'appeler que verrou d'écriture tenu.
    pub(crate) fn write_note(&self, note: &Note) -> Result<()> {
        self.write_atomic(&Self::note_path(&note.meta.id)?, note.render()?.as_bytes())
    }

    /// Écrit à côté puis renomme : une coupure ne laisse jamais un fichier tronqué.
    pub(crate) fn write_atomic(&self, path: &str, content: &[u8]) -> Result<()> {
        let target = self.root.join(path);
        fs::create_dir_all(
            target
                .parent()
                .with_context(|| tr!("chemin sans dossier", "path without a folder"))?,
        )?;
        let mut file = tempfile::NamedTempFile::new_in(self.local(""))?;
        file.write_all(content)?;
        file.as_file().sync_all()?;
        let file = file.into_temp_path();
        patiently(|| fs::rename(&file, &target)).with_context(|| tr!("écriture de {path}", "writing {path}"))?;
        Ok(())
    }

    /// Rend l'identifiant du carnet `title` de ce profil, en le créant au besoin.
    pub fn ensure_notebook(&self, title: &str, profile: &str) -> Result<String> {
        let slug = slugify(title);
        self.notebook(title, profile, |known| known == title || slugify(known) == slug)
    }

    /// Comme `ensure_notebook`, mais au titre exact : « C » et « C++ », de même slug, restent deux carnets.
    pub(crate) fn notebook_titled(&self, title: &str, profile: &str) -> Result<String> {
        self.notebook(title, profile, |known| known == title)
    }

    fn notebook(&self, title: &str, profile: &str, same: impl Fn(&str) -> bool) -> Result<String> {
        let _guard = self.write_lock()?;
        // Les noms de fichier de la corbeille restent pris, ses carnets ne servent plus.
        let notebooks = self.every_notebook()?;
        let mut mine = notebooks
            .iter()
            .filter(|notebook| notebook.profile == profile && notebook.deleted.is_none());
        if let Some(notebook) = mine.find(|notebook| same(&notebook.title)) {
            return Ok(notebook.slug.clone());
        }
        let slug = free_slug(title, |slug| notebooks.iter().any(|notebook| notebook.slug == slug))?;
        let orders = notebooks.iter().filter(|other| other.profile == profile);
        let last = orders.map(|other| other.order).max();
        self.write_notebook(&Notebook {
            slug: slug.clone(),
            title: title.to_owned(),
            profile: profile.to_owned(),
            icon: None,
            color: None,
            pinned: false,
            order: last.map_or(0, |last| last + ORDER_STEP),
            deleted: None,
        })?;
        Ok(slug)
    }

    pub(crate) fn write_notebook(&self, notebook: &Notebook) -> Result<()> {
        let slug = &notebook.slug;
        // Il sert à construire un chemin.
        ensure!(
            slugify(slug) == *slug,
            tr!("carnet inconnu : {slug}", "unknown notebook: {slug}")
        );
        let mut card = BTreeMap::from([("title", Value::from(notebook.title.as_str()))]);
        if notebook.profile != DEFAULT_PROFILE {
            card.insert("profile", notebook.profile.as_str().into());
        }
        if let Some(icon) = &notebook.icon {
            card.insert("icon", icon.as_str().into());
        }
        if let Some(color) = &notebook.color {
            card.insert("color", color.as_str().into());
        }
        if notebook.pinned {
            card.insert("pinned", true.into());
        }
        if notebook.order != 0 {
            card.insert("order", notebook.order.into());
        }
        if let Some(deleted) = notebook.deleted {
            card.insert("deleted", serde_yaml_ng::to_value(deleted)?);
        }
        self.write_atomic(
            &format!("notebooks/{slug}.yml"),
            serde_yaml_ng::to_string(&card)?.as_bytes(),
        )
    }

    pub(crate) fn known_notebook(&self, slug: &str) -> Result<Notebook> {
        let mut notebooks = self.notebooks()?.into_iter();
        notebooks
            .find(|notebook| notebook.slug == slug)
            .with_context(|| tr!("carnet inconnu : {slug}", "unknown notebook: {slug}"))
    }

    /// Ne touche à aucune note : elles citent le carnet par son identifiant, qui ne change pas.
    pub fn rename_notebook(&self, slug: &str, title: &str) -> Result<()> {
        let _guard = self.write_lock()?;
        let title = title.trim();
        ensure!(
            !title.is_empty(),
            tr!("le nom du carnet est vide", "the notebook name is empty")
        );
        let notebook = self.known_notebook(slug)?;
        let taken = self.notebooks()?.into_iter().any(|other| {
            other.slug != slug
                && other.profile == notebook.profile
                && other.title.to_lowercase() == title.to_lowercase()
        });
        ensure!(
            !taken,
            tr!(
                "un carnet s'appelle déjà « {title} »",
                "a notebook is already called “{title}”"
            )
        );
        self.write_notebook(&Notebook {
            title: title.to_owned(),
            ..notebook
        })
    }

    /// Change l'icône, la couleur, l'épingle ou le rang de ces carnets. Un seul inconnu, et rien n'est écrit.
    pub fn edit_notebooks(&self, edits: &[(String, NotebookEdit)]) -> Result<()> {
        let _guard = self.write_lock()?;
        let mut changed = BTreeMap::new();
        for (slug, edit) in edits {
            let mut notebook = match changed.remove(slug) {
                Some(notebook) => notebook,
                None => self.known_notebook(slug)?,
            };
            match edit.clone() {
                NotebookEdit::Icon(icon) => notebook.icon = icon,
                NotebookEdit::Color(color) => notebook.color = color,
                NotebookEdit::Pinned(pinned) => notebook.pinned = pinned,
                NotebookEdit::Order(order) => notebook.order = order,
            }
            changed.insert(slug, notebook);
        }
        changed.values().try_for_each(|notebook| self.write_notebook(notebook))
    }

    /// Hors corbeille, dans l'ordre d'affichage : les épinglés, puis les autres.
    pub fn notebooks(&self) -> Result<Vec<Notebook>> {
        let mut notebooks = self.every_notebook()?;
        notebooks.retain(|notebook| notebook.deleted.is_none());
        Ok(notebooks)
    }

    pub fn trashed_notebooks(&self) -> Result<Vec<Notebook>> {
        let mut notebooks = self.every_notebook()?;
        notebooks.retain(|notebook| notebook.deleted.is_some());
        Ok(notebooks)
    }

    /// À n'appeler que verrou d'écriture tenu.
    pub(crate) fn remove_card(&self, slug: &str) -> Result<()> {
        Ok(patiently(|| {
            fs::remove_file(self.root.join(format!("notebooks/{slug}.yml")))
        })?)
    }

    pub(crate) fn every_notebook(&self) -> Result<Vec<Notebook>> {
        #[derive(Default, Deserialize)]
        struct Card {
            title: Option<String>,
            profile: Option<String>,
            icon: Option<String>,
            color: Option<String>,
            #[serde(default)]
            pinned: bool,
            #[serde(default)]
            order: i64,
            deleted: Option<DateTime<Utc>>,
        }
        let cards = self.cards::<Card>("notebooks")?;
        let mut notebooks: Vec<_> = cards
            .into_iter()
            .map(|(slug, card)| Notebook {
                title: card.title.unwrap_or_else(|| slug.clone()),
                profile: card.profile.unwrap_or_else(|| DEFAULT_PROFILE.into()),
                icon: card.icon,
                color: card.color,
                pinned: card.pinned,
                order: card.order,
                deleted: card.deleted,
                slug,
            })
            .collect();
        notebooks.sort_by_key(|notebook| (!notebook.pinned, notebook.order, notebook.title.to_lowercase()));
        Ok(notebooks)
    }

    /// Les profils du coffre, `perso` en tête : il existe toujours, même sans fiche.
    pub fn profiles(&self) -> Result<Vec<Profile>> {
        #[derive(Default, Deserialize)]
        struct Card {
            title: Option<String>,
            color: Option<String>,
        }
        let mut cards = self.cards::<Card>("profiles")?;
        cards.entry(DEFAULT_PROFILE.into()).or_insert_with(|| Card {
            title: Some(tr!("Perso", "Personal")),
            color: None,
        });
        let mut profiles: Vec<_> = cards
            .into_iter()
            .map(|(slug, card)| Profile {
                title: card.title.unwrap_or_else(|| slug.clone()),
                color: card.color.unwrap_or_else(|| "teal".into()),
                slug,
            })
            .collect();
        profiles.sort_by_key(|profile| (profile.slug != DEFAULT_PROFILE, profile.title.to_lowercase()));
        Ok(profiles)
    }

    /// Crée un profil, ou modifie celui de `slug`. Le renommer ne touche à aucune note.
    pub fn save_profile(&self, slug: Option<&str>, title: &str, color: &str) -> Result<Profile> {
        let _guard = self.write_lock()?;
        let title = title.trim();
        ensure!(
            !title.is_empty(),
            tr!("le nom du profil est vide", "the profile name is empty")
        );
        let profiles = self.profiles()?;
        let mut others = profiles.iter().filter(|other| Some(other.slug.as_str()) != slug);
        ensure!(
            others.all(|other| other.title.to_lowercase() != title.to_lowercase()),
            tr!(
                "un profil s'appelle déjà « {title} »",
                "a profile is already called “{title}”"
            )
        );
        let slug = match slug {
            Some(slug) => {
                // Il sert à construire un chemin.
                ensure!(
                    slugify(slug) == slug,
                    tr!("profil inconnu : {slug}", "unknown profile: {slug}")
                );
                slug.to_owned()
            }
            None => free_slug(title, |slug| profiles.iter().any(|profile| profile.slug == slug))?,
        };
        let card = BTreeMap::from([("title", title), ("color", color)]);
        self.write_atomic(
            &format!("profiles/{slug}.yml"),
            serde_yaml_ng::to_string(&card)?.as_bytes(),
        )?;
        Ok(Profile {
            slug,
            title: title.to_owned(),
            color: color.to_owned(),
        })
    }

    /// Retire un profil et ses carnets. À l'appelant de vérifier qu'aucune note n'y est rangée.
    pub fn remove_profile(&self, slug: &str) -> Result<()> {
        let _guard = self.write_lock()?;
        ensure!(
            slug != DEFAULT_PROFILE,
            tr!(
                "ce profil accueille les notes sans profil",
                "this profile holds the notes that have no profile"
            )
        );
        ensure!(
            self.cards::<Value>("profiles")?.contains_key(slug),
            tr!("profil inconnu : {slug}", "unknown profile: {slug}")
        );
        for notebook in self
            .every_notebook()?
            .iter()
            .filter(|notebook| notebook.profile == slug)
        {
            self.remove_card(&notebook.slug)?;
        }
        patiently(|| fs::remove_file(self.root.join(format!("profiles/{slug}.yml"))))?;
        Ok(())
    }

    /// Les fiches `<slug>.yml` d'un dossier. Une fiche abîmée ne fait pas disparaître ce qu'elle décrit.
    fn cards<T: Default + DeserializeOwned>(&self, folder: &str) -> Result<BTreeMap<String, T>> {
        let _settled = self.settled()?;
        let mut cards = BTreeMap::new();
        let folder = self.root.join(folder);
        // Un coffre d'avant les profils n'a pas ce dossier.
        if !folder.is_dir() {
            return Ok(cards);
        }
        for entry in fs::read_dir(folder)? {
            let path = entry?.path();
            if path.extension().is_some_and(|extension| extension == "yml") {
                let slug = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
                let card = match patiently(|| fs::read_to_string(&path)) {
                    // Supprimée depuis qu'on liste le dossier.
                    Err(error) if error.kind() == ErrorKind::NotFound => continue,
                    card => card?,
                };
                cards.insert(slug, serde_yaml_ng::from_str(&card).unwrap_or_default());
            }
        }
        Ok(cards)
    }

    pub(crate) fn write_lock(&self) -> Result<File> {
        let file = File::create(self.local("write.lock"))?;
        file.lock()?;
        Ok(file)
    }

    /// Pendant une fusion, git retire des fichiers un instant avant de les réécrire : on attend qu'il ait fini pour lire.
    pub(crate) fn settled(&self) -> Result<File> {
        let file = File::create(self.local("tree.lock"))?;
        file.lock_shared()?;
        Ok(file)
    }

    /// À tenir pendant que git réécrit les fichiers, verrou d'écriture déjà pris.
    pub(crate) fn unsettle(&self) -> Result<File> {
        let file = File::create(self.local("tree.lock"))?;
        file.lock()?;
        Ok(file)
    }

    /// Commite tout ce qui a changé. Rend `false` s'il n'y avait rien.
    pub(crate) fn commit_all(&self, message: &str) -> Result<bool> {
        self.git().run(["add", "--all"])?;
        if self.git().ok(["diff", "--cached", "--quiet"])? {
            return Ok(false);
        }
        self.sign_as_this_pc()?;
        self.git().run(["commit", "--quiet", "-m", message])?;
        Ok(true)
    }

    /// Git refuse de commiter sans nom ni adresse : sur un PC qui n'en a pas, celui du PC, pour ce coffre seulement.
    fn sign_as_this_pc(&self) -> Result<()> {
        let known = self.git().output(["config", "--get-regexp", r"^user\.(name|email)$"])?;
        let known = String::from_utf8_lossy(&known.stdout);
        for (key, value) in [("user.name", hostname().as_str()), ("user.email", "notes@localhost")] {
            let set = known
                .lines()
                .filter_map(|line| line.split_once(' '))
                // Réglé à plusieurs endroits, c'est le dernier qui compte.
                .rfind(|(name, _)| *name == key)
                .is_some_and(|(_, value)| !value.trim().is_empty());
            if !set {
                self.git().run(["config", key, value])?;
            }
        }
        Ok(())
    }
}

/// Sous Windows, un fichier qu'un autre programme lit (l'antivirus, une sauvegarde) ou qu'on vient d'effacer se refuse :
/// un instant plus tard, ça passe.
pub(crate) fn patiently<T>(act: impl Fn() -> std::io::Result<T>) -> std::io::Result<T> {
    let mut retries = if cfg!(windows) { 50 } else { 0 };
    loop {
        match act() {
            Err(error) if error.kind() == ErrorKind::PermissionDenied && retries > 0 => {
                retries -= 1;
                std::thread::sleep(Duration::from_millis(10));
            }
            result => return result,
        }
    }
}

pub(crate) fn hostname() -> String {
    ["COMPUTERNAME", "HOSTNAME"]
        .iter()
        .find_map(|name| std::env::var(name).ok())
        .or_else(|| Some(fs::read_to_string("/etc/hostname").ok()?.trim().to_owned()))
        .filter(|name| !name.is_empty())
        .unwrap_or_else(|| "pc".into())
}

fn free_slug(title: &str, taken: impl Fn(&str) -> bool) -> Result<String> {
    let slug = slugify(title);
    (1..)
        .map(|n| if n == 1 { slug.clone() } else { format!("{slug}-{n}") })
        .find(|slug| !taken(slug))
        .with_context(|| tr!("aucun nom libre", "no free name"))
}

pub fn slugify(title: &str) -> String {
    let mut slug = String::new();
    for c in title.to_lowercase().chars() {
        match c {
            'à' | 'á' | 'â' | 'ä' | 'ã' => slug.push('a'),
            'é' | 'è' | 'ê' | 'ë' => slug.push('e'),
            'î' | 'ï' | 'í' => slug.push('i'),
            'ô' | 'ö' | 'ó' | 'õ' => slug.push('o'),
            'ù' | 'û' | 'ü' | 'ú' => slug.push('u'),
            'ç' => slug.push('c'),
            'ñ' => slug.push('n'),
            'œ' => slug.push_str("oe"),
            'æ' => slug.push_str("ae"),
            c if c.is_ascii_alphanumeric() => slug.push(c),
            _ if !slug.ends_with('-') && !slug.is_empty() => slug.push('-'),
            _ => {}
        }
    }
    let slug = slug.trim_end_matches('-');
    if slug.is_empty() {
        // Titre sans aucun caractère latin : un identifiant neutre, le vrai titre reste dans le fichier.
        return Ulid::generate().to_string().to_lowercase();
    }
    // Préfixe évitant les noms réservés de Windows (con, nul, com1…).
    let reserved = matches!(slug, "con" | "prn" | "aux" | "nul")
        || (slug.len() == 4 && (slug.starts_with("com") || slug.starts_with("lpt")));
    if reserved { format!("n-{slug}") } else { slug.to_owned() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slugs() {
        assert_eq!(slugify("Été à l'Œuvre !"), "ete-a-l-oeuvre");
        assert_eq!(slugify("../../etc"), "etc");
        assert_eq!(slugify("CON"), "n-con");
        assert_eq!(slugify("日本").len(), 26);
    }

    #[test]
    fn un_dossier_qui_ne_s_ouvre_pas_dit_pourquoi() {
        let dir = tempfile::tempdir().unwrap();
        let refusal = |path: &Path| Vault::open(path).err().unwrap().to_string();
        assert!(refusal(dir.path()).ends_with("n'a pas été créé par Notes"));
        assert!(refusal(&dir.path().join("parti")).ends_with("est introuvable"));
    }

    #[test]
    fn un_depot_introuvable_se_dit_en_clair_et_se_reessaie() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("v");
        let absent = dir.path().join("absent");
        let error = Vault::init(&root, absent.to_str()).err().unwrap().to_string();
        assert_eq!(
            error,
            "aucun dépôt à cette adresse, ou ton compte GitHub n'y a pas accès"
        );
        assert!(Vault::init(&root, None).is_ok(), "le dossier reste vide");
    }

    #[test]
    fn l_adresse_du_depot_sort_sans_identifiant() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        assert_eq!(vault.remote().unwrap(), None);
        for (stored, given) in [
            ("https://github.com/a/b.git", "https://github.com/a/b.git"),
            ("https://moi:secret@github.com/a/b.git", "https://github.com/a/b.git"),
            ("https://secret@github.com/a/b@c", "https://github.com/a/b@c"),
            ("git@github.com:a/b.git", "git@github.com:a/b.git"),
        ] {
            vault.git().run(["config", "remote.origin.url", stored]).unwrap();
            assert_eq!(vault.remote().unwrap().as_deref(), Some(given));
        }
    }

    #[test]
    fn une_note_en_cours_de_lecture_s_enregistre_quand_meme() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let mut note = Note::new("A", "un");
        vault.save(&note).unwrap();
        let path = vault.root().join(Vault::note_path(&note.meta.id).unwrap());
        let reading = File::open(path).unwrap();
        std::thread::scope(|scope| {
            scope.spawn(move || {
                std::thread::sleep(Duration::from_millis(60));
                drop(reading);
            });
            note.body = "deux".into();
            vault.save(&note).unwrap();
        });
        assert_eq!(vault.load(&note.meta.id).unwrap().body, "deux");
    }

    #[test]
    fn la_lecture_attend_que_git_ait_reecrit_les_fichiers() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let note = Note::new("A", "un");
        vault.save(&note).unwrap();
        let path = vault.root().join(Vault::note_path(&note.meta.id).unwrap());
        let content = fs::read(&path).unwrap();
        let rewriting = vault.unsettle().unwrap();
        fs::remove_file(&path).unwrap();
        std::thread::scope(|scope| {
            let loaded = scope.spawn(|| vault.load(&note.meta.id));
            let listed = scope.spawn(|| {
                let mut index = crate::Index::open(&vault).unwrap();
                index.refresh(&vault).unwrap();
                index.notes(None, None, None).unwrap().len()
            });
            std::thread::sleep(Duration::from_millis(100));
            fs::write(&path, content).unwrap();
            drop(rewriting);
            assert!(loaded.join().unwrap().is_ok());
            assert_eq!(listed.join().unwrap(), 1);
        });
    }

    #[test]
    fn les_reglages_de_git_n_empechent_pas_d_enregistrer() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let hooks = dir.path().join("hooks");
        fs::create_dir(&hooks).unwrap();
        let hook = hooks.join("commit-msg");
        fs::write(&hook, "#!/bin/sh\nexit 1\n").unwrap();
        #[cfg(unix)]
        fs::set_permissions(&hook, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
        for (key, value) in [
            ("commit.gpgSign", "true"),
            ("core.hooksPath", hooks.to_str().unwrap()),
            // Un PC neuf : ni nom ni adresse.
            ("user.name", ""),
            ("user.email", ""),
        ] {
            vault.git().run(["config", key, value]).unwrap();
        }
        vault.save(&Note::new("A", "un")).unwrap();
        assert!(vault.commit_all("essai").unwrap());
        let author = vault.git().text(["log", "-1", "--format=%an <%ae>"]).unwrap();
        assert_eq!(author, format!("{} <notes@localhost>", hostname()));
    }

    #[test]
    fn profils() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let titles = || -> Vec<_> { vault.profiles().unwrap().into_iter().map(|p| p.title).collect() };
        assert_eq!(titles(), ["Perso"]);
        let pro = vault.save_profile(None, " Boulot ", "violet").unwrap();
        assert_eq!(pro.slug, "boulot");
        assert!(
            vault.save_profile(None, "boulot", "blue").is_err(),
            "deux profils de même nom"
        );
        vault.save_profile(Some("boulot"), "Agence", "green").unwrap();
        vault.save_profile(Some("perso"), "Zoé", "teal").unwrap();
        assert_eq!(titles(), ["Zoé", "Agence"]);
        assert!(vault.save_profile(Some("../x"), "x", "teal").is_err());

        // Un carnet de même nom dans deux profils reste deux carnets.
        let ideas = vault.ensure_notebook("Idées", "perso").unwrap();
        let work = vault.ensure_notebook("Idées", "boulot").unwrap();
        assert_ne!(ideas, work);
        assert_eq!(vault.ensure_notebook("idees", "boulot").unwrap(), work);

        assert!(vault.remove_profile("perso").is_err() && vault.remove_profile("inconnu").is_err());
        vault.remove_profile("boulot").unwrap();
        assert_eq!(titles(), ["Zoé"]);
        let left: Vec<_> = vault.notebooks().unwrap().into_iter().map(|n| n.slug).collect();
        assert_eq!(left, [ideas]);
    }

    #[test]
    fn carnets_ranges_epingles_et_illustres() {
        use NotebookEdit::*;
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let titles = || -> Vec<_> { vault.notebooks().unwrap().into_iter().map(|n| n.title).collect() };
        let card = |slug: &str| fs::read_to_string(vault.root().join(format!("notebooks/{slug}.yml"))).unwrap();
        // Un coffre d'avant les rangs : alphabétique, et un nouveau carnet arrive en bas.
        for title in ["Voyages", "Maison"] {
            fs::write(
                vault.root().join(format!("notebooks/{}.yml", slugify(title))),
                format!("title: {title}\n"),
            )
            .unwrap();
        }
        vault.ensure_notebook("Achats", "perso").unwrap();
        vault.ensure_notebook("Achats pro", "pro").unwrap();
        assert_eq!(titles(), ["Achats pro", "Maison", "Voyages", "Achats"]);
        assert_eq!(card("achats-pro"), "profile: pro\ntitle: Achats pro\n");

        let edit = |slug: &str, edit| (slug.to_owned(), edit);
        vault
            .edit_notebooks(&[
                edit("achats", Order(-1000)),
                edit("voyages", Pinned(true)),
                edit("voyages", Icon(Some("✈️".into()))),
                edit("maison", Icon(Some("house".into()))),
                edit("maison", Color(Some("green".into()))),
            ])
            .unwrap();
        assert_eq!(titles(), ["Voyages", "Achats", "Achats pro", "Maison"]);
        // Renommer garde le reste, et revenir à zéro ne laisse rien dans la fiche.
        vault.rename_notebook("maison", "Chez moi").unwrap();
        assert_eq!(card("maison"), "color: green\nicon: house\ntitle: Chez moi\n");
        vault
            .edit_notebooks(&[edit("maison", Icon(None)), edit("maison", Color(None))])
            .unwrap();
        assert_eq!(card("maison"), "title: Chez moi\n");
        vault.trash_notebook("voyages", &[], true).unwrap();
        vault.restore_notebook("voyages", &[]).unwrap();
        assert_eq!(vault.notebooks().unwrap()[0].icon.as_deref(), Some("✈️"));

        assert!(
            vault
                .edit_notebooks(&[edit("maison", Pinned(true)), edit("../x", Pinned(true))])
                .is_err()
        );
        assert_eq!(card("maison"), "title: Chez moi\n");
    }

    #[test]
    fn refuse_un_jeton_dans_l_url() {
        let dir = tempfile::tempdir().unwrap();
        let url = "https://jeton@github.com/moi/notes.git";
        assert!(Vault::init(&dir.path().join("v"), Some(url)).is_err());
    }
}
