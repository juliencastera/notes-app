//! Cache de recherche SQLite, propre à chaque PC. On peut le supprimer à tout moment : il se reconstruit des fichiers.

use std::collections::HashMap;
use std::fs;
use std::io::ErrorKind;
use std::time::UNIX_EPOCH;

use anyhow::{Context, Result, bail, ensure};
use rusqlite::{Connection, Row, Transaction, params};
use serde::Serialize;

use crate::tr;
use crate::vault::{DEFAULT_PROFILE, patiently};
use crate::{Note, Vault, todo};

/// À incrémenter à chaque changement de schéma ou d'extraction : l'index est alors reconstruit.
const VERSION: i64 = 9;

const NOTE: &str = "n.id, n.title, n.profile, n.notebook, n.updated, n.conflict_of, n.tags, n.excerpt, n.deleted, n.pinned, n.checklist";

const SCHEMA: &str = "
CREATE TABLE notes (
    num INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, mtime INTEGER NOT NULL, size INTEGER NOT NULL, title TEXT NOT NULL,
    profile TEXT NOT NULL, notebook TEXT, tags TEXT NOT NULL, updated TEXT NOT NULL, conflict_of TEXT, excerpt TEXT NOT NULL,
    deleted TEXT, pinned INTEGER NOT NULL, checklist INTEGER NOT NULL
);
CREATE TABLE todos (
    note_id TEXT NOT NULL, line INTEGER NOT NULL, done INTEGER NOT NULL, text TEXT NOT NULL, priority INTEGER,
    due TEXT, remind_at TEXT, tags TEXT NOT NULL, every TEXT, done_at TEXT, PRIMARY KEY (note_id, line)
) WITHOUT ROWID;
CREATE TABLE links (source TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY (source, target)) WITHOUT ROWID;
CREATE INDEX links_target ON links (target);
-- rowid = notes.num : retrouver une ligne FTS par une autre colonne parcourrait toute la table.
-- `hidden` : ce qui se trouve sans jamais être montré.
CREATE VIRTUAL TABLE fts USING fts5(title, body, tags, hidden, tokenize = 'unicode61 remove_diacritics 2');
";

pub struct Index {
    db: Connection,
}

#[derive(Debug, Clone, Serialize)]
pub struct NoteRow {
    pub id: String,
    pub title: String,
    pub profile: String,
    pub notebook: Option<String>,
    pub updated: String,
    pub conflict_of: Option<String>,
    pub tags: Vec<String>,
    pub excerpt: String,
    /// Dans la corbeille depuis cette date.
    pub deleted: Option<String>,
    /// En tête de son carnet et de toutes les notes.
    pub pinned: bool,
    /// Liste à part : ses cases sans échéance ni rappel ne se mêlent pas aux todos.
    pub checklist: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct Hit {
    pub id: String,
    /// Passage trouvé, comme on le lit ; chaque mot reconnu est entre U+0001 et U+0002. Sans marque, la note répond
    /// par son titre, un tag, ou l'adresse d'un lien.
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TodoRow {
    pub note_id: String,
    pub note_title: String,
    pub line: usize,
    pub done: bool,
    pub text: String,
    pub priority: Option<u8>,
    pub due: Option<String>,
    pub remind_at: Option<String>,
    pub every: Option<String>,
    pub done_at: Option<String>,
    pub tags: Vec<String>,
    pub profile: String,
    pub notebook: Option<String>,
}

#[derive(Debug, Default, Clone)]
pub struct TodoFilter {
    /// `None` = tous.
    pub done: Option<bool>,
    pub priority: Option<u8>,
    /// Échéance au plus tard ce jour-là (`AAAA-MM-JJ`, inclus).
    pub due_by: Option<String>,
    /// Laisse de côté les cases des listes à part, sauf celles qui ont une échéance ou un rappel.
    pub without_checklists: bool,
    /// Porté par le todo ou par sa note.
    pub tag: Option<String>,
    pub profile: Option<String>,
    pub notebook: Option<String>,
}

impl Index {
    pub fn open(vault: &Vault) -> Result<Self> {
        let path = vault.local("index.db");
        let mut db = Connection::open(&path)?;
        db.busy_timeout(std::time::Duration::from_secs(5))?;
        db.pragma_update(None, "journal_mode", "WAL")?;
        db.pragma_update(None, "synchronous", "NORMAL")?;
        let tx = db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let version: i64 = tx.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version != VERSION {
            for table in ["notes", "todos", "links", "fts"] {
                tx.execute_batch(&format!("DROP TABLE IF EXISTS {table}"))?;
            }
            tx.execute_batch(SCHEMA)?;
            tx.pragma_update(None, "user_version", VERSION)?;
        }
        tx.commit()?;
        Ok(Index { db })
    }

    /// Réindexe les seuls fichiers modifiés. Rend les notes illisibles, à signaler sans bloquer les autres.
    pub fn refresh(&mut self, vault: &Vault) -> Result<Vec<String>> {
        let tx = self
            .db
            .transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
        let mut known: HashMap<String, (i64, i64)> = tx
            .prepare("SELECT id, mtime, size FROM notes")?
            .query_map([], |row| Ok((row.get(0)?, (row.get(1)?, row.get(2)?))))?
            .collect::<rusqlite::Result<_>>()?;
        let mut problems = Vec::new();

        let _settled = vault.settled()?;
        for year in fs::read_dir(vault.root().join("notes"))? {
            let year = year?;
            if !year.file_type()?.is_dir() {
                continue;
            }
            for file in fs::read_dir(year.path())? {
                let file = file?;
                let path = file.path();
                if path.extension().is_none_or(|ext| ext != "md") {
                    continue;
                }
                let stat = match file.metadata() {
                    // Supprimée depuis qu'on liste le dossier.
                    Err(error) if error.kind() == ErrorKind::NotFound => continue,
                    stat => stat?,
                };
                let mtime = stat
                    .modified()?
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_nanos() as i64;
                let stamp = (mtime, stat.len() as i64);
                let id = path.file_stem().unwrap().to_string_lossy().into_owned();
                if known.get(&id) == Some(&stamp) {
                    known.remove(&id);
                    continue;
                }
                match read_note(&path, &id) {
                    Ok(note) => {
                        known.remove(&id);
                        remove(&tx, &id)?;
                        insert(&tx, &note, stamp)?;
                    }
                    Err(error) if is_gone(&error) => {}
                    Err(error) => problems.push(format!("{} : {error:#}", path.display())),
                }
            }
        }
        // Ce qui reste a disparu du disque, ou n'est plus lisible.
        for id in known.keys() {
            remove(&tx, id)?;
        }
        tx.commit()?;
        Ok(problems)
    }

    /// Chaque critère à `None` laisse tout passer.
    pub fn notes(&self, profile: Option<&str>, notebook: Option<&str>, tag: Option<&str>) -> Result<Vec<NoteRow>> {
        self.query_notes(
            &format!(
                "SELECT {NOTE} FROM notes n
             WHERE deleted IS NULL
               AND (?1 IS NULL OR notebook = ?1)
               AND (?2 IS NULL OR EXISTS (SELECT 1 FROM json_each(tags) WHERE value = ?2))
               AND (?3 IS NULL OR profile = ?3)
             ORDER BY updated DESC, id DESC"
            ),
            params![notebook, tag, profile],
        )
    }

    /// Ce qui est dans la corbeille, le dernier supprimé d'abord.
    pub fn trash(&self) -> Result<Vec<NoteRow>> {
        self.query_notes(
            &format!("SELECT {NOTE} FROM notes n WHERE deleted IS NOT NULL ORDER BY deleted DESC, id DESC"),
            [],
        )
    }

    /// Recherche plein texte, insensible aux accents ; chaque mot est un préfixe.
    pub fn search(&self, profile: Option<&str>, query: &str) -> Result<Vec<NoteRow>> {
        self.query_notes(
            &format!(
                "SELECT {NOTE} FROM fts JOIN notes n ON n.num = fts.rowid
                 WHERE fts MATCH ?1 AND (?2 IS NULL OR n.profile = ?2) ORDER BY bm25(fts, 10, 1, 5, 0.5) LIMIT 50"
            ),
            params![match_expression(query)?, profile],
        )
    }

    /// Comme `search`, avec le passage trouvé.
    pub fn search_snippets(&self, profile: Option<&str>, query: &str) -> Result<Vec<Hit>> {
        let mut statement = self.db.prepare(
            "SELECT n.id, snippet(fts, 1, char(1), char(2), '…', 14) FROM fts JOIN notes n ON n.num = fts.rowid
             WHERE fts MATCH ?1 AND (?2 IS NULL OR n.profile = ?2) ORDER BY bm25(fts, 10, 1, 5, 0.5) LIMIT 200",
        )?;
        let rows = statement.query_map(params![match_expression(query)?, profile], |row| {
            Ok(Hit {
                id: row.get(0)?,
                snippet: row.get(1)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn todos(&self, filter: &TodoFilter) -> Result<Vec<TodoRow>> {
        let mut statement = self.db.prepare(
            "SELECT t.note_id, n.title, t.line, t.done, t.text, t.priority, t.due, t.remind_at, t.tags, n.notebook, n.profile,
                    t.every, t.done_at
             FROM todos t JOIN notes n ON n.id = t.note_id
             WHERE (?1 IS NULL OR t.done = ?1)
               AND (?2 IS NULL OR t.priority = ?2)
               AND (?3 IS NULL OR substr(t.due, 1, 10) <= ?3)
               AND (?4 IS NULL OR EXISTS (SELECT 1 FROM json_each(t.tags) WHERE value = ?4)
                               OR EXISTS (SELECT 1 FROM json_each(n.tags) WHERE value = ?4))
               AND (?5 IS NULL OR n.notebook = ?5)
               AND (?6 IS NULL OR n.profile = ?6)
               AND (NOT ?7 OR NOT n.checklist OR t.due IS NOT NULL OR t.remind_at IS NOT NULL)
             ORDER BY t.done, t.due IS NULL, t.due, t.priority IS NULL, t.priority, t.note_id, t.line",
        )?;
        let rows = statement.query_map(
            params![
                filter.done,
                filter.priority,
                filter.due_by,
                filter.tag,
                filter.notebook,
                filter.profile,
                filter.without_checklists
            ],
            |row| {
                Ok(TodoRow {
                    note_id: row.get(0)?,
                    note_title: row.get(1)?,
                    line: row.get::<_, i64>(2)? as usize,
                    done: row.get(3)?,
                    text: row.get(4)?,
                    priority: row.get(5)?,
                    due: row.get(6)?,
                    remind_at: row.get(7)?,
                    tags: json_list(row, 8)?,
                    notebook: row.get(9)?,
                    profile: row.get(10)?,
                    every: row.get(11)?,
                    done_at: row.get(12)?,
                })
            },
        )?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn backlinks(&self, id: &str) -> Result<Vec<NoteRow>> {
        self.query_notes(
            &format!(
                "SELECT {NOTE}
             FROM links l JOIN notes n ON n.id = l.source WHERE l.target = ?1 ORDER BY n.title"
            ),
            params![id],
        )
    }

    /// Désigne une note par la fin de son identifiant (4 caractères au moins) ou par son titre exact.
    pub fn find(&self, needle: &str) -> Result<NoteRow> {
        let mut found = self.query_notes(
            &format!(
                "SELECT {NOTE} FROM notes n
             WHERE deleted IS NULL AND ((length(?1) >= 4 AND substr(id, -length(?1)) = upper(?1)) OR title = ?1)"
            ),
            params![needle],
        )?;
        match found.len() {
            0 => bail!(tr!("aucune note « {needle} »", "no note “{needle}”")),
            1 => Ok(found.remove(0)),
            _ => {
                let ids: Vec<_> = found.iter().map(|n| n.id.as_str()).collect();
                bail!(tr!(
                    "« {needle} » est ambigu : {}",
                    "“{needle}” is ambiguous: {}",
                    ids.join(", ")
                ))
            }
        }
    }

    fn query_notes(&self, sql: &str, params: impl rusqlite::Params) -> Result<Vec<NoteRow>> {
        let to_note = |row: &Row<'_>| {
            Ok(NoteRow {
                id: row.get(0)?,
                title: row.get(1)?,
                profile: row.get(2)?,
                notebook: row.get(3)?,
                updated: row.get(4)?,
                conflict_of: row.get(5)?,
                tags: json_list(row, 6)?,
                excerpt: row.get(7)?,
                deleted: row.get(8)?,
                pinned: row.get(9)?,
                checklist: row.get(10)?,
            })
        };
        let mut statement = self.db.prepare(sql)?;
        let rows = statement.query_map(params, to_note)?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }
}

/// Chaque mot est cité : la saisie ne peut pas être interprétée comme de la syntaxe FTS5.
fn match_expression(query: &str) -> Result<String> {
    let terms: Vec<String> = query
        .split_whitespace()
        .map(|word| format!("\"{}\"*", word.replace('"', "\"\"")))
        .collect();
    ensure!(!terms.is_empty(), tr!("recherche vide", "empty search"));
    Ok(terms.join(" "))
}

fn json_list(row: &Row<'_>, column: usize) -> rusqlite::Result<Vec<String>> {
    let json: String = row.get(column)?;
    Ok(serde_json::from_str(&json).unwrap_or_default())
}

fn is_gone(error: &anyhow::Error) -> bool {
    error
        .downcast_ref::<std::io::Error>()
        .is_some_and(|error| error.kind() == ErrorKind::NotFound)
}

fn read_note(path: &std::path::Path, id: &str) -> Result<Note> {
    let source = patiently(|| fs::read_to_string(path)).with_context(|| {
        tr!(
            "lecture impossible (UTF-8 attendu)",
            "couldn't read it (UTF-8 expected)"
        )
    })?;
    let note = Note::parse(&source)?;
    ensure!(
        note.meta.id == id,
        tr!(
            "le fichier a changé de nom : il ne correspond plus à l'id écrit dans la note",
            "the file was renamed: it no longer matches the id written in the note"
        )
    );
    Ok(note)
}

fn remove(tx: &Transaction<'_>, id: &str) -> Result<()> {
    tx.execute(
        "DELETE FROM fts WHERE rowid = (SELECT num FROM notes WHERE id = ?1)",
        [id],
    )?;
    tx.execute("DELETE FROM notes WHERE id = ?1", [id])?;
    tx.execute("DELETE FROM todos WHERE note_id = ?1", [id])?;
    tx.execute("DELETE FROM links WHERE source = ?1", [id])?;
    Ok(())
}

fn insert(tx: &Transaction<'_>, note: &Note, (mtime, size): (i64, i64)) -> Result<()> {
    let meta = &note.meta;
    let date = |at: chrono::DateTime<chrono::Utc>| at.to_rfc3339_opts(chrono::SecondsFormat::Secs, true);
    tx.execute(
        "INSERT INTO notes (id, mtime, size, title, notebook, tags, updated, conflict_of, excerpt, profile, deleted, pinned,
                            checklist)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            meta.id,
            mtime,
            size,
            meta.title,
            meta.notebook,
            serde_json::to_string(&meta.tags)?,
            date(meta.updated),
            meta.conflict_of,
            note.excerpt(),
            meta.profile.as_deref().unwrap_or(DEFAULT_PROFILE),
            meta.deleted.map(date),
            meta.pinned,
            meta.checklist,
        ],
    )?;
    // Dans la corbeille, elle n'est plus ni trouvée, ni citée, et ses todos ne rappellent plus rien.
    if meta.deleted.is_some() {
        return Ok(());
    }
    let (text, hidden) = note.plain(usize::MAX);
    tx.execute(
        "INSERT INTO fts (rowid, title, body, tags, hidden) VALUES (last_insert_rowid(), ?1, ?2, ?3, ?4)",
        params![meta.title, text, meta.tags.join(" "), hidden],
    )?;
    for todo in todo::extract(&note.body) {
        tx.execute(
            "INSERT INTO todos VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                meta.id,
                todo.line as i64,
                todo.done,
                todo.text,
                todo.priority,
                todo.due,
                todo.remind_at,
                serde_json::to_string(&todo.tags)?,
                todo.every,
                todo.done_at,
            ],
        )?;
    }
    for target in note.links() {
        tx.execute("INSERT INTO links VALUES (?1, ?2)", params![meta.id, target])?;
    }
    Ok(())
}
