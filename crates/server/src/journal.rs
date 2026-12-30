//! Ce que le serveur a déjà fait. C'est sa seule donnée qui ne soit pas dans GitHub.

use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, MutexGuard, PoisonError};

use anyhow::Result;
use rusqlite::{Connection, params};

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
