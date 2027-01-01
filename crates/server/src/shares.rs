//! Les notes partagées par un lien. Le registre ne vit que sur le serveur : y effacer une ligne coupe le lien aussitôt.
//!
//! Le texte servi est une photo de la copie des notes, refaite après chaque lecture du dépôt : une page s'ouvre sans
//! attendre Git.

use std::collections::{BTreeSet, HashMap};
use std::fmt::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, ensure};
use argon2::{Argon2, PasswordHasher, PasswordVerifier};
use chrono::{Local, Utc};
use notes_core::html::{Picture, html, pictures};
use notes_core::{Note, Vault};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Deserializer, Serialize};
use tokio::sync::Semaphore;

use crate::page::Sheet;
use crate::picture;

const DAYS: u32 = 7;
/// Essais de mot de passe permis pour un lien, sur cette durée.
const TRIES: u32 = 10;
const LOCKED: Duration = Duration::from_secs(15 * 60);

/// Ce que l'app sait d'un partage. Jamais le mot de passe, ni son empreinte.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Share {
    pub note: String,
    pub token: String,
    /// Secondes depuis 1970. `None` : jamais.
    pub expires: Option<i64>,
    pub protected: bool,
}

/// Un réglage absent reste comme il est ; `null` l'enlève.
#[derive(Debug, Default, Deserialize)]
pub struct Wish {
    #[serde(default, deserialize_with = "given")]
    pub days: Option<Option<u32>>,
    #[serde(default, deserialize_with = "given")]
    pub password: Option<Option<String>>,
}

fn given<'de, T: Deserialize<'de>, D: Deserializer<'de>>(value: D) -> Result<Option<Option<T>>, D::Error> {
    Option::deserialize(value).map(Some)
}

impl Wish {
    pub fn check(&self) -> Result<()> {
        if let Some(Some(days)) = self.days {
            ensure!((1..=3650).contains(&days), "échéance hors limites");
        }
        if let Some(Some(password)) = &self.password {
            ensure!(
                (8..=200).contains(&password.chars().count()),
                "mot de passe hors limites"
            );
        }
        Ok(())
    }
}

/// Un lien présenté par un visiteur.
pub struct Link {
    pub note: String,
    pub password: Option<String>,
    pub expired: bool,
}

/// Une note partagée, prête à servir.
pub struct Shown {
    pub sheet: Sheet,
    /// Nom dans l'adresse → fichier du coffre. Aucun autre fichier ne sort.
    files: HashMap<String, PathBuf>,
}

type Size = Option<(u32, u32)>;

pub struct Shares {
    db: Mutex<Connection>,
    /// Par note. `None` : les notes n'ont pas encore été lues.
    shown: RwLock<Option<HashMap<String, Arc<Shown>>>>,
    /// Une image ne change jamais de contenu : la lire une fois suffit. `None` : elle ne peut pas sortir.
    sizes: Mutex<HashMap<String, Option<Size>>>,
    tries: Mutex<HashMap<String, (u32, Instant)>>,
    /// Vérifier un mot de passe coûte exprès de la mémoire : jamais plus de deux à la fois.
    hashing: Semaphore,
}

impl Shares {
    pub fn open(path: &Path) -> Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "PRAGMA journal_mode = WAL;
             CREATE TABLE IF NOT EXISTS shares (
                 token TEXT PRIMARY KEY, note TEXT NOT NULL UNIQUE, password TEXT, expires INTEGER, created INTEGER NOT NULL
             ) WITHOUT ROWID;",
        )?;
        Ok(Shares {
            db: Mutex::new(db),
            shown: RwLock::new(None),
            sizes: Mutex::default(),
            tries: Mutex::default(),
            hashing: Semaphore::new(2),
        })
    }

    pub fn list(&self) -> Result<Vec<Share>> {
        let db = self.db();
        let mut query = db.prepare_cached("SELECT note, token, expires, password IS NOT NULL FROM shares")?;
        let rows = query.query_map([], share)?;
        Ok(rows.collect::<Result<_, _>>()?)
    }

    /// Partage la note, ou rend son partage s'il existe déjà.
    pub fn create(&self, note: &str, days: Option<u32>, password: Option<&str>) -> Result<Share> {
        let mut random = [0; 16];
        getrandom::fill(&mut random).map_err(|error| anyhow::anyhow!("hasard indisponible : {error}"))?;
        let token = random.iter().fold(String::new(), |mut token, byte| {
            let _ = write!(token, "{byte:02x}");
            token
        });
        Ok(self.db().query_row(
            "INSERT INTO shares (token, note, password, expires, created) VALUES (?, ?, ?, ?, unixepoch())
             ON CONFLICT (note) DO UPDATE SET expires = excluded.expires, password = coalesce(excluded.password, password)
             RETURNING note, token, expires, password IS NOT NULL",
            params![token, note, password, expiry(days)],
            share,
        )?)
    }

    /// `None` : cette note n'est plus partagée.
    pub fn change(
        &self,
        note: &str,
        days: Option<Option<u32>>,
        password: Option<Option<&str>>,
    ) -> Result<Option<Share>> {
        let change = self
            .db()
            .query_row(
                "UPDATE shares SET expires = iif(?2, ?3, expires), password = iif(?4, ?5, password) WHERE note = ?1
                 RETURNING note, token, expires, password IS NOT NULL",
                params![
                    note,
                    days.is_some(),
                    days.and_then(expiry),
                    password.is_some(),
                    password.flatten(),
                ],
                share,
            )
            .optional()?;
        Ok(change)
    }

    pub fn stop(&self, note: &str) -> Result<()> {
        self.db().execute("DELETE FROM shares WHERE note = ?", [note])?;
        if let Some(shown) = self.shown.write().unwrap_or_else(PoisonError::into_inner).as_mut() {
            shown.remove(note);
        }
        Ok(())
    }

    pub fn find(&self, token: &str) -> Result<Option<Link>> {
        let found = self
            .db()
            .prepare_cached("SELECT note, password, expires FROM shares WHERE token = ?")?
            .query_row([token], |row| {
                let expires: Option<i64> = row.get(2)?;
                Ok(Link {
                    note: row.get(0)?,
                    password: row.get(1)?,
                    expired: expires.is_some_and(|expires| expires <= Utc::now().timestamp()),
                })
            });
        Ok(found.optional()?)
    }

    /// `Err` : les notes n'ont pas encore été lues. `None` : celle-ci n'est plus là.
    pub fn shown(&self, note: &str) -> Result<Option<Arc<Shown>>, Unread> {
        let shown = self.shown.read().unwrap_or_else(PoisonError::into_inner);
        Ok(shown.as_ref().ok_or(Unread)?.get(note).cloned())
    }

    /// Relit chaque note partagée. À appeler avec la copie du dépôt en main, pour qu'elle ne change pas pendant ce temps.
    pub fn refresh(&self, vault: &Vault) -> Result<()> {
        let mut fresh = HashMap::new();
        for share in self.list()? {
            if !vault.root().join(Vault::note_path(&share.note)?).exists() {
                // Effacée pour de bon : son lien ne doit pas l'attendre.
                self.stop(&share.note)?;
                continue;
            }
            match vault.load(&share.note) {
                Ok(note) if note.meta.deleted.is_none() => {
                    let shown = self.show(vault.root(), &share.token, &note);
                    fresh.insert(share.note, Arc::new(shown));
                }
                Ok(_) => {}
                Err(error) => eprintln!("partage illisible : {error:#}"),
            }
        }
        *self.shown.write().unwrap_or_else(PoisonError::into_inner) = Some(fresh);
        Ok(())
    }

    fn show(&self, root: &Path, token: &str, note: &Note) -> Shown {
        let cited = pictures(&note.body);
        let sizes = self.sizes(root, &cited);
        let files = sizes.keys().map(|path| (name(path).to_owned(), root.join(path)));
        let render = |english| {
            html(&note.body, english, Local::now().date_naive(), |path| {
                sizes.get(path).map(|size| Picture {
                    address: format!("/p/{token}/{}", name(path)),
                    size: *size,
                })
            })
        };
        let title = note.meta.title.trim();
        Shown {
            sheet: Sheet {
                title: (!["", "Sans titre"].contains(&title)).then(|| title.to_owned()),
                summary: shorten(&note.excerpt()),
                updated: note.meta.updated,
                html: [render(false), render(true)],
            },
            files: files.collect(),
        }
    }

    /// Les images qui peuvent sortir, avec leur taille : la page garde leur place pendant qu'elles arrivent.
    fn sizes(&self, root: &Path, cited: &BTreeSet<String>) -> HashMap<String, Size> {
        let mut known = self.sizes.lock().unwrap_or_else(PoisonError::into_inner);
        let found = cited.iter().filter_map(|path| {
            let size = match known.get(path) {
                Some(size) => *size,
                None => {
                    // Absente, elle peut encore arriver : ne rien retenir.
                    let bytes = std::fs::read(root.join(path)).ok()?;
                    let size = picture::clean(bytes, extension(path)).map(|clean| clean.size);
                    known.insert(path.clone(), size);
                    size
                }
            };
            Some((path.clone(), size?))
        });
        found.collect()
    }

    /// Compte un essai de mot de passe ; `false` s'il y en a eu trop.
    pub fn may_try(&self, token: &str) -> bool {
        let mut tries = self.tries.lock().unwrap_or_else(PoisonError::into_inner);
        tries.retain(|_, (_, since)| since.elapsed() < LOCKED);
        let (count, _) = tries.entry(token.to_owned()).or_insert((0, Instant::now()));
        *count += 1;
        *count <= TRIES
    }

    pub fn forget_tries(&self, token: &str) {
        self.tries.lock().unwrap_or_else(PoisonError::into_inner).remove(token);
    }

    pub async fn hash(&self, password: String) -> Result<String> {
        let _turn = self.hashing.acquire().await?;
        tokio::task::spawn_blocking(move || {
            let hash = Argon2::default().hash_password(password.as_bytes());
            hash.map(|hash| hash.to_string())
                .map_err(|error| anyhow::anyhow!("mot de passe : {error}"))
        })
        .await?
    }

    pub async fn verify(&self, password: String, hash: String) -> Result<bool> {
        let _turn = self.hashing.acquire().await?;
        let same = move || {
            Argon2::default()
                .verify_password(password.as_bytes(), hash.as_str())
                .is_ok()
        };
        Ok(tokio::task::spawn_blocking(same).await?)
    }

    fn db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

pub struct Unread;

impl Shown {
    pub fn has(&self, name: &str) -> bool {
        self.files.contains_key(name)
    }

    /// L'image de ce nom, si la note la montre.
    pub fn picture(&self, name: &str) -> Option<Result<picture::Clean>> {
        let path = self.files.get(name)?;
        let read = || {
            let bytes = std::fs::read(path).with_context(|| path.display().to_string())?;
            picture::clean(bytes, extension(name)).context("image illisible")
        };
        Some(read())
    }
}

fn share(row: &Row) -> rusqlite::Result<Share> {
    Ok(Share {
        note: row.get(0)?,
        token: row.get(1)?,
        expires: row.get(2)?,
        protected: row.get(3)?,
    })
}

fn expiry(days: Option<u32>) -> Option<i64> {
    days.map(|days| Utc::now().timestamp() + i64::from(days) * 86_400)
}

/// Sans demande, une semaine.
pub fn default_days(wish: &Wish) -> Option<u32> {
    wish.days.unwrap_or(Some(DAYS))
}

/// Le début du texte, sans couper un mot.
fn shorten(excerpt: &str) -> String {
    const WHOLE: usize = 140;
    let text = excerpt.trim();
    if excerpt.chars().count() < WHOLE {
        return text.to_owned();
    }
    let cut = text.rsplit_once(' ').map_or(text, |(start, _)| start);
    format!("{}…", cut.trim_end_matches([' ', ',', ';', ':', '.']))
}

/// `assets/3f/3fa9….png` → `3fa9….png`.
fn name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn extension(path: &str) -> &str {
    path.rsplit('.').next().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shares() -> (tempfile::TempDir, Shares) {
        let dir = tempfile::tempdir().unwrap();
        let shares = Shares::open(&dir.path().join("shares.db")).unwrap();
        (dir, shares)
    }

    #[test]
    fn un_lien_par_note_impossible_a_deviner() {
        let (_dir, shares) = shares();
        let first = shares.create("A", Some(7), None).unwrap();
        assert!(first.token.len() == 32 && first.token.bytes().all(|byte| byte.is_ascii_hexdigit()));
        assert_eq!(shares.create("A", Some(7), None).unwrap().token, first.token);
        assert_ne!(shares.create("B", Some(7), None).unwrap().token, first.token);
        // Arrêté puis repris : l'ancien lien reste mort.
        shares.stop("A").unwrap();
        shares.stop("A").unwrap();
        assert!(shares.find(&first.token).unwrap().is_none());
        assert_ne!(shares.create("A", Some(7), None).unwrap().token, first.token);
        assert_eq!(shares.list().unwrap().len(), 2);
    }

    #[test]
    fn chaque_reglage_change_seul() {
        let (_dir, shares) = shares();
        let share = shares.create("A", Some(1), Some("empreinte")).unwrap();
        assert!(share.protected && share.expires.unwrap() > Utc::now().timestamp() + 86_000);
        // Reprendre un partage ne lui enlève pas son mot de passe.
        assert!(shares.create("A", Some(1), None).unwrap().protected);
        let never = shares.change("A", Some(None), None).unwrap().unwrap();
        assert_eq!((never.expires, never.protected), (None, true));
        let open = shares.change("A", None, Some(None)).unwrap().unwrap();
        assert_eq!((open.expires, open.protected), (None, false));
        assert!(shares.change("B", Some(None), None).unwrap().is_none());

        // Expiré, puis prolongé.
        shares.db().execute("UPDATE shares SET expires = 1", []).unwrap();
        assert!(shares.find(&share.token).unwrap().unwrap().expired);
        shares.change("A", Some(Some(1)), None).unwrap();
        assert!(!shares.find(&share.token).unwrap().unwrap().expired);
    }

    #[test]
    fn un_apercu_finit_sur_un_mot() {
        assert_eq!(shorten("Tout court. "), "Tout court.");
        let long: String = "abcdefg, ".repeat(20).chars().take(140).collect();
        let short = shorten(&long);
        assert!(short.ends_with("abcdefg…"), "{short}");
        assert!(shorten(&"é".repeat(140)).ends_with("é…"));
    }

    #[test]
    fn dix_essais_puis_plus_rien() {
        let (_dir, shares) = shares();
        assert!((0..TRIES).all(|_| shares.may_try("a")));
        assert!(!shares.may_try("a"));
        assert!(shares.may_try("b"));
        shares.forget_tries("a");
        assert!(shares.may_try("a"));
    }

    #[test]
    fn un_reglage_absent_n_est_pas_un_reglage_enleve() {
        let wish = |text: &str| serde_json::from_str::<Wish>(text).unwrap();
        assert!(wish("{}").days.is_none() && wish("{}").password.is_none());
        assert_eq!(wish(r#"{"days":null}"#).days, Some(None));
        assert_eq!(wish(r#"{"days":30}"#).days, Some(Some(30)));
        assert_eq!(wish(r#"{"password":null}"#).password, Some(None));
        for wrong in [r#"{"days":0}"#, r#"{"days":4000}"#, r#"{"password":"court"}"#] {
            assert!(wish(wrong).check().is_err(), "{wrong}");
        }
        assert!(wish(r#"{"days":1,"password":"éééééééé"}"#).check().is_ok());
    }
}
