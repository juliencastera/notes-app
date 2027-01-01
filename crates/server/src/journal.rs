//! Ce que le serveur a déjà fait. Avec les partages, c'est sa seule donnée qui ne soit pas dans GitHub.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

use anyhow::Result;
use rusqlite::{Connection, OptionalExtension, Row, params};

/// Un rappel parti, retrouvé quand on appuie sur un de ses boutons.
#[derive(Debug, Clone)]
pub struct Sent {
    pub note: String,
    pub line: usize,
    pub text: String,
    /// Moment du rappel, tel qu'écrit dans la note.
    pub at: String,
    pub html: String,
}

pub struct Journal(Mutex<Connection>);

impl Journal {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS reminders (
                 note TEXT, text TEXT, at TEXT, handled TEXT, PRIMARY KEY (note, text, at)
             ) WITHOUT ROWID;
             CREATE TABLE IF NOT EXISTS events (
                 calendar TEXT, id TEXT, content TEXT, PRIMARY KEY (calendar, id)
             ) WITHOUT ROWID;
             -- AUTOINCREMENT : un vieux bouton ne doit jamais désigner un rappel plus récent.
             CREATE TABLE IF NOT EXISTS sent (
                 id INTEGER PRIMARY KEY AUTOINCREMENT,
                 note TEXT, line INTEGER, text TEXT, at TEXT, html TEXT, day TEXT, UNIQUE (note, text, at)
             );
             CREATE TABLE IF NOT EXISTS snoozes (
                 note TEXT, text TEXT, at TEXT, until TEXT, PRIMARY KEY (note, text, at)
             ) WITHOUT ROWID;
             DELETE FROM sent WHERE day < date('now', '-90 days');
             DELETE FROM snoozes WHERE until < date('now', '-30 days');
             -- Un rappel de plus de trois jours ne part plus : inutile de retenir qu'il est parti.
             DELETE FROM reminders WHERE at < date('now', '-30 days');",
        )?;
        Ok(Journal(Mutex::new(db)))
    }

    pub fn handled(&self, note: &str, text: &str, at: &str) -> Result<bool> {
        Ok(self
            .db()
            .prepare_cached("SELECT 1 FROM reminders WHERE note = ? AND text = ? AND at = ?")?
            .exists([note, text, at])?)
    }

    pub fn handle(&self, note: &str, text: &str, at: &str) -> Result<()> {
        self.db().execute(
            "INSERT OR IGNORE INTO reminders VALUES (?, ?, ?, datetime('now'))",
            [note, text, at],
        )?;
        Ok(())
    }

    /// Rend l'identifiant du rappel, le même s'il repart.
    pub fn keep_sent(&self, sent: &Sent) -> Result<i64> {
        Ok(self.db().query_row(
            "INSERT INTO sent (note, line, text, at, html, day) VALUES (?, ?, ?, ?, ?, date('now'))
             ON CONFLICT DO UPDATE SET line = excluded.line, html = excluded.html, day = excluded.day
             RETURNING id",
            params![sent.note, sent.line as i64, sent.text, sent.at, sent.html],
            |row| row.get(0),
        )?)
    }

    pub fn sent(&self, id: i64) -> Result<Option<Sent>> {
        let read = |row: &Row| {
            Ok(Sent {
                note: row.get(0)?,
                line: row.get::<_, i64>(1)? as usize,
                text: row.get(2)?,
                at: row.get(3)?,
                html: row.get(4)?,
            })
        };
        let db = self.db();
        let mut query = db.prepare_cached("SELECT note, line, text, at, html FROM sent WHERE id = ?")?;
        Ok(query.query_row([id], read).optional()?)
    }

    pub fn snooze(&self, sent: &Sent, until: &str) -> Result<()> {
        self.db().execute(
            "INSERT OR REPLACE INTO snoozes VALUES (?, ?, ?, ?)",
            [&sent.note, &sent.text, &sent.at, until],
        )?;
        Ok(())
    }

    /// Rappels remis à plus tard : (note, texte, moment écrit) → nouveau moment.
    pub fn snoozes(&self) -> Result<HashMap<(String, String, String), String>> {
        let db = self.db();
        let mut query = db.prepare_cached("SELECT note, text, at, until FROM snoozes")?;
        let rows = query.query_map([], |row| Ok(((row.get(0)?, row.get(1)?, row.get(2)?), row.get(3)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Oublie un report. `until` : seulement s'il n'a pas été repoussé entre-temps.
    pub fn wake_up(&self, sent: &Sent, until: Option<&str>) -> Result<()> {
        self.db().execute(
            "DELETE FROM snoozes WHERE note = ? AND text = ? AND at = ? AND until = coalesce(?, until)",
            params![sent.note, sent.text, sent.at, until],
        )?;
        Ok(())
    }

    /// Événements placés dans l'agenda : identifiant → contenu envoyé.
    pub fn events(&self, calendar: &str) -> Result<HashMap<String, String>> {
        let db = self.db();
        let mut query = db.prepare_cached("SELECT id, content FROM events WHERE calendar = ?")?;
        let rows = query.query_map([calendar], |row| Ok((row.get(0)?, row.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn keep_event(&self, calendar: &str, id: &str, content: &str) -> Result<()> {
        self.db().execute(
            "INSERT OR REPLACE INTO events VALUES (?, ?, ?)",
            params![calendar, id, content],
        )?;
        Ok(())
    }

    pub fn drop_event(&self, calendar: &str, id: &str) -> Result<()> {
        self.db()
            .execute("DELETE FROM events WHERE calendar = ? AND id = ?", [calendar, id])?;
        Ok(())
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
