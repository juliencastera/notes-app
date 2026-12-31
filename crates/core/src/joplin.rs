//! Import depuis Joplin, lu directement dans son profil : rien à exporter, et rien n'y est jamais écrit.
//!
//! L'identifiant d'une note importée se déduit de celui de Joplin : relancer l'import, même depuis un autre PC, ne crée
//! donc aucun doublon et n'écrase pas une note modifiée depuis.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, Local, SubsecRound, Utc};
use rusqlite::{Connection, OpenFlags};
use serde::Serialize;
use sha2::{Digest, Sha256};
use ulid::Ulid;

use crate::note::{Meta, Note};
use crate::tr;
use crate::vault::{DEFAULT_PROFILE, Vault};

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct JoplinReport {
    /// Notes à importer, ou importées.
    pub notes: usize,
    /// Notes déjà présentes dans le coffre, laissées telles quelles.
    pub known: usize,
    pub notebooks: usize,
    /// Le détail par carnet, avant l'import.
    pub folders: Vec<JoplinFolder>,
    pub assets: usize,
    /// Ce qui n'a pas pu être repris, et pourquoi.
    pub problems: Vec<String>,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct JoplinFolder {
    pub id: String,
    pub title: String,
    /// Notes à importer.
    pub notes: usize,
}

struct Item {
    id: String,
    parent: String,
    title: String,
    body: String,
    created: i64,
    updated: i64,
    todo: bool,
    due: i64,
    completed: bool,
    url: String,
    encrypted: bool,
}

pub struct Joplin {
    profile: PathBuf,
    notes: Vec<Item>,
    /// Titre complet de chaque carnet : « Parent / Enfant ».
    folders: BTreeMap<String, String>,
    tags: HashMap<String, Vec<String>>,
    /// Pièce jointe → extension.
    resources: HashMap<String, String>,
}

/// Le profil de Joplin sur ce PC, s'il existe.
pub fn default_profile() -> Option<PathBuf> {
    let home = std::env::home_dir()?;
    Some(home.join(".config/joplin-desktop")).filter(|path| path.join("database.sqlite").is_file())
}

impl Joplin {
    pub fn open(profile: &Path) -> Result<Self> {
        let path = profile.join("database.sqlite");
        ensure!(
            path.is_file(),
            "{} n'est pas un profil Joplin (database.sqlite absent)",
            profile.display()
        );
        let mut db = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
        db.busy_timeout(Duration::from_secs(5))?;
        // Une seule transaction : Joplin peut rester ouvert, on lit un état cohérent.
        let db = db.transaction()?;

        let notes = db
            .prepare(
                "SELECT id, parent_id, title, body, iif(user_created_time > 0, user_created_time, created_time),
                        iif(user_updated_time > 0, user_updated_time, updated_time), is_todo, todo_due, todo_completed,
                        source_url, encryption_applied
                 FROM notes WHERE deleted_time = 0 AND is_conflict = 0 ORDER BY id",
            )
            .with_context(|| tr!("version de Joplin non reconnue", "unknown Joplin version"))?
            .query_map([], |row| {
                Ok(Item {
                    id: row.get(0)?,
                    parent: row.get(1)?,
                    title: row.get(2)?,
                    body: row.get(3)?,
                    created: row.get(4)?,
                    updated: row.get(5)?,
                    todo: row.get(6)?,
                    due: row.get(7)?,
                    completed: row.get::<_, i64>(8)? > 0,
                    url: row.get(9)?,
                    encrypted: row.get(10)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        let folders = db
            .prepare("SELECT id, title, parent_id FROM folders WHERE deleted_time = 0 AND encryption_applied = 0")?
            .query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))))?
            .collect::<rusqlite::Result<HashMap<String, (String, String)>>>()?;

        let mut tags: HashMap<String, Vec<String>> = HashMap::new();
        let mut query = db.prepare(
            "SELECT nt.note_id, t.title FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
             WHERE t.encryption_applied = 0 ORDER BY t.title",
        )?;
        for row in query.query_map([], |row| Ok((row.get(0)?, row.get::<_, String>(1)?)))? {
            let (note, tag) = row?;
            // Même écriture que dans l'application, où un tag est un seul mot.
            let tag = tag
                .split([' ', ','])
                .filter(|part| !part.is_empty())
                .collect::<Vec<_>>()
                .join("-");
            tags.entry(note).or_default().push(tag);
        }
        drop(query);

        let resources = db
            .prepare("SELECT id, file_extension FROM resources")?
            .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;

        Ok(Joplin {
            profile: profile.to_owned(),
            notes,
            folders: folders
                .keys()
                .map(|id| (id.clone(), full_title(id, &folders)))
                .collect(),
            tags,
            resources,
        })
    }

    /// Ce que donnerait l'import, sans rien écrire.
    pub fn survey(&self, vault: &Vault) -> Result<JoplinReport> {
        let mut report = JoplinReport::default();
        let mut waiting: HashMap<&str, usize> = HashMap::new();
        for item in &self.notes {
            if item.encrypted {
                report.problems.push(encrypted(item));
            } else if exists(vault, item)? {
                report.known += 1;
            } else {
                report.notes += 1;
                *waiting.entry(&item.parent).or_default() += 1;
                report.assets += references(&item.body)
                    .filter(|(_, id)| self.resources.contains_key(*id))
                    .count();
            }
        }
        report.notebooks = self.folders.len();
        report.folders = self
            .folders
            .iter()
            .map(|(id, title)| JoplinFolder {
                id: id.clone(),
                title: title.clone(),
                notes: waiting.get(id.as_str()).copied().unwrap_or(0),
            })
            .collect();
        report.folders.sort_by_key(|folder| folder.title.to_lowercase());
        Ok(report)
    }

    /// `only` : les carnets à reprendre, par identifiant Joplin ; tous par défaut.
    pub fn import(&self, vault: &Vault, profile: &str, only: Option<&[String]>) -> Result<JoplinReport> {
        let wanted = |folder: &String| only.is_none_or(|only| only.contains(folder));
        let mut report = JoplinReport::default();
        let mut notebooks = HashMap::new();
        let mut folders: Vec<_> = self.folders.iter().filter(|(id, _)| wanted(id)).collect();
        // Un nouveau carnet arrive en bas : créés dans l'ordre alphabétique, ils y restent.
        folders.sort_by_key(|(_, title)| title.to_lowercase());
        for (id, title) in folders {
            notebooks.insert(id.as_str(), vault.notebook_titled(title, profile)?);
        }
        report.notebooks = notebooks.len();

        // Même ceux des carnets laissés de côté : leur identifiant est déjà connu, le lien vivra dès leur import.
        let known: HashMap<&str, &Item> = self.notes.iter().map(|item| (item.id.as_str(), item)).collect();
        for item in self.notes.iter().filter(|item| wanted(&item.parent)) {
            if item.encrypted {
                report.problems.push(encrypted(item));
                continue;
            }
            if exists(vault, item)? {
                report.known += 1;
                continue;
            }
            let body = self.convert(vault, item, &known, &mut report)?;
            let mut extra = BTreeMap::new();
            if !item.url.is_empty() {
                extra.insert("source_url".to_owned(), item.url.clone().into());
            }
            vault.save(&Note {
                meta: Meta {
                    id: ulid(item).to_string(),
                    title: title(item),
                    profile: (profile != DEFAULT_PROFILE).then(|| profile.to_owned()),
                    notebook: notebooks.get(item.parent.as_str()).cloned(),
                    tags: self.tags.get(&item.id).cloned().unwrap_or_default(),
                    created: date(item.created),
                    updated: date(item.updated),
                    pinned: false,
                    checklist: false,
                    conflict_of: None,
                    deleted: None,
                    extra,
                },
                body,
            })?;
            report.notes += 1;
        }
        Ok(report)
    }

    fn convert(
        &self,
        vault: &Vault,
        item: &Item,
        known: &HashMap<&str, &Item>,
        report: &mut JoplinReport,
    ) -> Result<String> {
        let source = item.body.replace("\r\n", "\n");
        let mut body = String::from("\n");
        if item.todo {
            body.push_str(if item.completed { "- [x] " } else { "- [ ] " });
            body.push_str(&title(item));
            if item.due > 0 {
                let due = DateTime::<Utc>::from_timestamp_millis(item.due).unwrap_or_default();
                body.push_str(
                    &due.with_timezone(&Local)
                        .format(" due:%Y-%m-%dT%H:%M remind:-0m")
                        .to_string(),
                );
            }
            body.push_str("\n\n");
        }
        let mut copied = 0;
        for (start, id) in references(&source) {
            let end = start + 2 + id.len();
            let (target, end) = if let Some(extension) = self.resources.get(id) {
                let file = self.profile.join("resources").join(if extension.is_empty() {
                    id.to_owned()
                } else {
                    format!("{id}.{extension}")
                });
                let stored = std::fs::read(&file)
                    .with_context(|| {
                        tr!(
                            "fichier absent du profil Joplin",
                            "file missing from the Joplin profile"
                        )
                    })
                    .and_then(|content| {
                        vault.add_asset(&content, if extension.is_empty() { "bin" } else { extension })
                    });
                match stored {
                    Ok(path) => {
                        report.assets += 1;
                        (path, end)
                    }
                    Err(error) => {
                        report.problems.push(tr!(
                            "pièce jointe de « {} » : {error:#}",
                            "attachment of “{}”: {error:#}",
                            title(item)
                        ));
                        continue;
                    }
                }
            } else if let Some(note) = known.get(id) {
                // Une ancre `#titre` n'a pas d'équivalent ici : le lien mène à la note.
                let anchor = source[end..]
                    .strip_prefix('#')
                    .map_or(0, |rest| 1 + rest.find([')', ' ', '"']).unwrap_or(rest.len()));
                let path = Vault::note_path(&ulid(note).to_string())?;
                (path.replacen("notes/", "../", 1), end + anchor)
            } else {
                continue;
            };
            body.push_str(&source[copied..start]);
            body.push_str(&target);
            copied = end;
        }
        body.push_str(&source[copied..]);
        Ok(format!("{}\n", body.trim_end()))
    }
}

/// Les liens internes de Joplin, `:/` suivi de 32 chiffres hexadécimaux : position et identifiant.
fn references(body: &str) -> impl Iterator<Item = (usize, &str)> {
    body.match_indices(":/").filter_map(|(start, _)| {
        let id = body.get(start + 2..start + 34)?;
        id.bytes().all(|b| b.is_ascii_hexdigit()).then_some((start, id))
    })
}

fn full_title(id: &str, folders: &HashMap<String, (String, String)>) -> String {
    let mut parts = Vec::new();
    let mut next = id;
    while let Some((title, parent)) = folders.get(next) {
        parts.push(title.as_str());
        next = parent;
        // Un carnet rangé dans lui-même ne doit pas bloquer l'import.
        if parts.len() > folders.len() {
            break;
        }
    }
    parts.reverse();
    parts.join(" / ")
}

fn ulid(item: &Item) -> Ulid {
    let hash = Sha256::digest(format!("joplin:{}", item.id));
    let random = hash[..10].iter().fold(0u128, |sum, byte| sum << 8 | u128::from(*byte));
    Ulid::from_parts(item.created.max(0) as u64, random)
}

fn exists(vault: &Vault, item: &Item) -> Result<bool> {
    Ok(vault.root().join(Vault::note_path(&ulid(item).to_string())?).exists())
}

fn title(item: &Item) -> String {
    let title = item.title.trim();
    if title.is_empty() { "Sans titre" } else { title }.to_owned()
}

fn date(millis: i64) -> DateTime<Utc> {
    DateTime::from_timestamp_millis(millis)
        .unwrap_or_default()
        .trunc_subsecs(0)
}

fn encrypted(item: &Item) -> String {
    tr!(
        "note {} encore chiffrée : déverrouille-la d'abord dans Joplin",
        "note {} still encrypted: unlock it in Joplin first",
        &item.id[..8.min(item.id.len())]
    )
}
