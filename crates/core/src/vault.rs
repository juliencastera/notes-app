//! Le coffre : un clone Git local contenant `notes/`, `notebooks/`, `assets/` et `meta/`.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail, ensure};
use chrono::{DateTime, Datelike, Utc};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_yaml_ng::Value;
use ulid::Ulid;

use crate::git::Git;
use crate::note::{Note, now};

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
}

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
            bail!("{} existe déjà et n'est pas vide", root.display());
        }
        fs::create_dir_all(root)?;
        let git = Git(root);
        match remote {
            Some(url) => {
                ensure!(
                    !(url.starts_with("http") && url.contains('@')),
                    "l'URL contient un identifiant, qui serait stocké en clair dans .git/config ; \
                     utilise une URL sans jeton (Git Credential Manager demandera la connexion)"
                );
                git.run(["clone", "--quiet", "--", url, "."])?;
            }
            None => drop(git.run(["init", "--quiet"])?),
        }
        if !git.ok(["rev-parse", "--verify", "--quiet", "HEAD"])? {
            git.run(["symbolic-ref", "HEAD", "refs/heads/main"])?;
        }
        if git.text(["config", "--get", "--default", "", "user.email"])?.is_empty() {
            git.run(["config", "user.name", &hostname()])?;
            git.run(["config", "user.email", "notes@localhost"])?;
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
            root.join(MARKER).is_file() && root.join(".git").is_dir(),
            "{} n'est pas un coffre (lance `notes init`)",
            root.display()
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
            .context("aucun coffre ici : utilise --vault, NOTES_VAULT, ou `notes init`")
            .and_then(Self::open)
    }

    pub fn root(&self) -> &Path {
        &self.root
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
            .context("identifiant invalide")?;
        let created = DateTime::<Utc>::from(ulid.datetime());
        Ok(format!("notes/{}/{id}.md", created.year()))
    }

    pub fn load(&self, id: &str) -> Result<Note> {
        let path = Self::note_path(id)?;
        let source = fs::read_to_string(self.root.join(&path)).with_context(|| path.clone())?;
        Note::parse(&source).context(path)
    }

    pub fn save(&self, note: &Note) -> Result<()> {
        let _guard = self.write_lock()?;
        self.write_note(note)
    }

    /// Relit la note, la modifie et la réécrit sous un seul verrou : une synchro ne peut pas s'intercaler.
    pub fn update(&self, id: &str, edit: impl FnOnce(&mut Note) -> Result<()>) -> Result<()> {
        let _guard = self.write_lock()?;
        let mut note = self.load(id)?;
        edit(&mut note)?;
        note.meta.updated = now();
        self.write_note(&note)
    }

    /// À n'appeler que verrou d'écriture tenu.
    pub(crate) fn write_note(&self, note: &Note) -> Result<()> {
        self.write_atomic(&Self::note_path(&note.meta.id)?, note.render()?.as_bytes())
    }

    /// Écrit à côté puis renomme : une coupure ne laisse jamais un fichier tronqué.
    pub(crate) fn write_atomic(&self, path: &str, content: &[u8]) -> Result<()> {
        let target = self.root.join(path);
        fs::create_dir_all(target.parent().context("chemin sans dossier")?)?;
        let mut file = tempfile::NamedTempFile::new_in(self.local(""))?;
        file.write_all(content)?;
        file.as_file().sync_all()?;
        file.persist(&target).with_context(|| format!("écriture de {path}"))?;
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
        let notebooks = self.notebooks()?;
        let mut mine = notebooks.iter().filter(|notebook| notebook.profile == profile);
        if let Some(notebook) = mine.find(|notebook| same(&notebook.title)) {
            return Ok(notebook.slug.clone());
        }
        let slug = free_slug(title, |slug| notebooks.iter().any(|notebook| notebook.slug == slug))?;
        self.write_notebook(&slug, title, profile)?;
        Ok(slug)
    }

    fn write_notebook(&self, slug: &str, title: &str, profile: &str) -> Result<()> {
        // Il sert à construire un chemin.
        ensure!(slugify(slug) == slug, "carnet inconnu : {slug}");
        let mut card = BTreeMap::from([("title", title)]);
        if profile != DEFAULT_PROFILE {
            card.insert("profile", profile);
        }
        self.write_atomic(
            &format!("notebooks/{slug}.yml"),
            serde_yaml_ng::to_string(&card)?.as_bytes(),
        )
    }

    fn known_notebook(&self, slug: &str) -> Result<Notebook> {
        let mut notebooks = self.notebooks()?.into_iter();
        notebooks
            .find(|notebook| notebook.slug == slug)
            .with_context(|| format!("carnet inconnu : {slug}"))
    }

    /// Ne touche à aucune note : elles citent le carnet par son identifiant, qui ne change pas.
    pub fn rename_notebook(&self, slug: &str, title: &str) -> Result<()> {
        let _guard = self.write_lock()?;
        let title = title.trim();
        ensure!(!title.is_empty(), "le nom du carnet est vide");
        let profile = self.known_notebook(slug)?.profile;
        let taken = self.notebooks()?.into_iter().any(|other| {
            other.slug != slug && other.profile == profile && other.title.to_lowercase() == title.to_lowercase()
        });
        ensure!(!taken, "un carnet s'appelle déjà « {title} »");
        self.write_notebook(slug, title, &profile)
    }

    /// Retire un carnet et en sort `notes`, qui restent dans le profil. Rend sa fiche, pour pouvoir annuler.
    pub fn remove_notebook(&self, slug: &str, notes: &[String]) -> Result<Notebook> {
        let _guard = self.write_lock()?;
        let notebook = self.known_notebook(slug)?;
        self.move_notes(notes, Some(slug), None)?;
        fs::remove_file(self.root.join(format!("notebooks/{slug}.yml")))?;
        Ok(notebook)
    }

    /// Annule [`Vault::remove_notebook`]. Une note rangée ailleurs depuis y reste.
    pub fn restore_notebook(&self, notebook: &Notebook, notes: &[String]) -> Result<()> {
        let _guard = self.write_lock()?;
        self.write_notebook(&notebook.slug, &notebook.title, &notebook.profile)?;
        self.move_notes(notes, None, Some(&notebook.slug))
    }

    /// À n'appeler que verrou d'écriture tenu. Une note supprimée entre-temps est ignorée.
    fn move_notes(&self, notes: &[String], from: Option<&str>, to: Option<&str>) -> Result<()> {
        for id in notes {
            if !self.root.join(Self::note_path(id)?).exists() {
                continue;
            }
            let mut note = self.load(id)?;
            if note.meta.notebook.as_deref() == from {
                note.meta.notebook = to.map(str::to_owned);
                note.meta.updated = now();
                self.write_note(&note)?;
            }
        }
        Ok(())
    }

    pub fn notebooks(&self) -> Result<Vec<Notebook>> {
        #[derive(Default, Deserialize)]
        struct Card {
            title: Option<String>,
            profile: Option<String>,
        }
        let cards = self.cards::<Card>("notebooks")?;
        let mut notebooks: Vec<_> = cards
            .into_iter()
            .map(|(slug, card)| Notebook {
                title: card.title.unwrap_or_else(|| slug.clone()),
                profile: card.profile.unwrap_or_else(|| DEFAULT_PROFILE.into()),
                slug,
            })
            .collect();
        notebooks.sort_by_key(|notebook| notebook.title.to_lowercase());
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
            title: Some("Perso".into()),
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
        ensure!(!title.is_empty(), "le nom du profil est vide");
        let profiles = self.profiles()?;
        let mut others = profiles.iter().filter(|other| Some(other.slug.as_str()) != slug);
        ensure!(
            others.all(|other| other.title.to_lowercase() != title.to_lowercase()),
            "un profil s'appelle déjà « {title} »"
        );
        let slug = match slug {
            Some(slug) => {
                // Il sert à construire un chemin.
                ensure!(slugify(slug) == slug, "profil inconnu : {slug}");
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
        ensure!(slug != DEFAULT_PROFILE, "ce profil accueille les notes sans profil");
        ensure!(
            self.cards::<Value>("profiles")?.contains_key(slug),
            "profil inconnu : {slug}"
        );
        for notebook in self.notebooks()?.iter().filter(|notebook| notebook.profile == slug) {
            fs::remove_file(self.root.join(format!("notebooks/{}.yml", notebook.slug)))?;
        }
        fs::remove_file(self.root.join(format!("profiles/{slug}.yml")))?;
        Ok(())
    }

    /// Les fiches `<slug>.yml` d'un dossier. Une fiche abîmée ne fait pas disparaître ce qu'elle décrit.
    fn cards<T: Default + DeserializeOwned>(&self, folder: &str) -> Result<BTreeMap<String, T>> {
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
                cards.insert(
                    slug,
                    serde_yaml_ng::from_str(&fs::read_to_string(&path)?).unwrap_or_default(),
                );
            }
        }
        Ok(cards)
    }

    pub(crate) fn write_lock(&self) -> Result<File> {
        let file = File::create(self.local("write.lock"))?;
        file.lock()?;
        Ok(file)
    }

    /// Commite tout ce qui a changé. Rend `false` s'il n'y avait rien.
    pub(crate) fn commit_all(&self, message: &str) -> Result<bool> {
        self.git().run(["add", "--all"])?;
        if self.git().ok(["diff", "--cached", "--quiet"])? {
            return Ok(false);
        }
        self.git().run(["commit", "--quiet", "-m", message])?;
        Ok(true)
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
        .context("aucun nom libre")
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
    fn refuse_un_jeton_dans_l_url() {
        let dir = tempfile::tempdir().unwrap();
        let url = "https://jeton@github.com/moi/notes.git";
        assert!(Vault::init(&dir.path().join("v"), Some(url)).is_err());
    }
}
