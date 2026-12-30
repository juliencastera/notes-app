//! Le coffre : un clone Git local contenant `notes/`, `notebooks/`, `assets/` et `meta/`.

use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result, bail, ensure};
use chrono::{DateTime, Datelike, Utc};
use serde::{Deserialize, Serialize};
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

#[derive(Debug, Clone, Serialize)]
pub struct Notebook {
    pub slug: String,
    pub title: String,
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

    /// Rend l'identifiant du carnet `title`, en le créant au besoin.
    pub fn ensure_notebook(&self, title: &str) -> Result<String> {
        let _guard = self.write_lock()?;
        let slug = slugify(title);
        if !self.root.join(format!("notebooks/{slug}.yml")).exists() {
            self.write_notebook(&slug, title)?;
        }
        Ok(slug)
    }

    /// Comme `ensure_notebook`, mais au titre exact : « C » et « C++ », de même slug, restent deux carnets.
    pub(crate) fn notebook_titled(&self, title: &str) -> Result<String> {
        let _guard = self.write_lock()?;
        let notebooks = self.notebooks()?;
        if let Some(notebook) = notebooks.iter().find(|notebook| notebook.title == title) {
            return Ok(notebook.slug.clone());
        }
        let slug = slugify(title);
        let free = (1..)
            .map(|n| if n == 1 { slug.clone() } else { format!("{slug}-{n}") })
            .find(|slug| notebooks.iter().all(|notebook| notebook.slug != *slug))
            .context("aucun nom de carnet libre")?;
        self.write_notebook(&free, title)?;
        Ok(free)
    }

    fn write_notebook(&self, slug: &str, title: &str) -> Result<()> {
        let title = serde_yaml_ng::Value::from(title);
        let yaml = serde_yaml_ng::to_string(&std::collections::BTreeMap::from([("title", title)]))?;
        self.write_atomic(&format!("notebooks/{slug}.yml"), yaml.as_bytes())
    }

    pub fn notebooks(&self) -> Result<Vec<Notebook>> {
        #[derive(Deserialize)]
        struct File {
            title: String,
        }
        let mut notebooks = Vec::new();
        for entry in fs::read_dir(self.root.join("notebooks"))? {
            let path = entry?.path();
            if path.extension().is_none_or(|ext| ext != "yml") {
                continue;
            }
            let slug = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            // Un fichier abîmé ne doit pas faire disparaître le carnet : on montre son slug.
            let title =
                serde_yaml_ng::from_str(&fs::read_to_string(&path)?).map_or_else(|_| slug.clone(), |f: File| f.title);
            notebooks.push(Notebook { slug, title });
        }
        notebooks.sort_by_key(|notebook| notebook.title.to_lowercase());
        Ok(notebooks)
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
    fn refuse_un_jeton_dans_l_url() {
        let dir = tempfile::tempdir().unwrap();
        let url = "https://jeton@github.com/moi/notes.git";
        assert!(Vault::init(&dir.path().join("v"), Some(url)).is_err());
    }
}
