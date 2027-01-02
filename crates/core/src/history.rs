//! Les versions d'avant d'une note, telles que les synchros les ont commitées. On ne réécrit jamais l'historique.

use anyhow::{Context, Result, ensure};
use chrono::{DateTime, TimeDelta, Utc};
use serde::Serialize;

use crate::note::Note;
use crate::tr;
use crate::vault::{Vault, hostname};

/// Au-delà, les plus anciennes ne sont pas proposées.
const MOST: usize = 500;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Version {
    pub commit: String,
    pub at: DateTime<Utc>,
    /// Le PC qui l'a écrite, ou ce que faisait l'application.
    pub origin: String,
    /// Écrite sur ce PC.
    pub here: bool,
}

impl Vault {
    /// De la plus récente à la plus ancienne, sans celles qui se lisent comme la note d'aujourd'hui ou comme leur voisine.
    pub fn versions(&self, id: &str) -> Result<Vec<Version>> {
        let path = Self::note_path(id)?;
        let log = self.git().text([
            "log",
            &format!("--max-count={MOST}"),
            "--format=%H%x09%aI%x09%s",
            "--",
            &path,
        ]);
        // Un coffre tout neuf n'a pas encore de commit.
        let log = match log {
            Err(_) if !self.git().ok(["rev-parse", "--verify", "--quiet", "HEAD"])? => return Ok(Vec::new()),
            log => log?,
        };
        let me = hostname();
        let versions = log
            .lines()
            .map(|line| {
                let mut parts = line.splitn(3, '\t');
                let mut next = || {
                    parts
                        .next()
                        .with_context(|| tr!("historique illisible", "unreadable history"))
                };
                let commit = next()?.to_owned();
                let at = DateTime::parse_from_rfc3339(next()?)?.to_utc();
                let subject = next()?;
                let origin = subject.strip_prefix("notes: ").unwrap_or(subject).to_owned();
                let here = origin == me;
                Ok(Version {
                    commit,
                    at,
                    origin,
                    here,
                })
            })
            .collect::<Result<Vec<_>>>()?;
        let texts = self.read_versions(&versions, &path)?;

        let mut newer = self.load(id).ok();
        let mut kept: Vec<Version> = Vec::new();
        let mut same_as_now = true;
        for (version, note) in versions.into_iter().zip(texts) {
            let Some(note) = note else { continue };
            if newer.as_ref().is_some_and(|newer| newer.reads_like(&note)) {
                // Le même texte, plus tôt : c'est de là qu'il date.
                if let Some(last) = kept.last_mut().filter(|_| !same_as_now) {
                    *last = version;
                }
                continue;
            }
            same_as_now = false;
            kept.push(version);
            newer = Some(note);
        }
        Ok(thin(kept))
    }

    /// La note telle qu'elle était à ce commit.
    pub fn version(&self, id: &str, commit: &str) -> Result<Note> {
        ensure!(
            !commit.is_empty() && commit.bytes().all(|byte| byte.is_ascii_hexdigit()),
            tr!("version inconnue", "unknown version")
        );
        let path = Self::note_path(id)?;
        let content = self.git().run(["show", &format!("{commit}:{path}")])?;
        let note = Note::parse(&String::from_utf8(content)?).context(path)?;
        // Son texte se lit même si une image manque.
        let _ = self.recover_assets(&note.body);
        Ok(note)
    }

    /// Commite ce qui est écrit maintenant, pour pouvoir y revenir après un retour en arrière.
    pub fn keep_version(&self) -> Result<()> {
        let _guard = self.write_lock()?;
        ensure!(
            !self.root().join(".git/MERGE_HEAD").exists(),
            tr!(
                "une synchronisation est à terminer d'abord",
                "a sync has to finish first"
            )
        );
        self.commit_all(&format!("notes: {}", hostname()))?;
        Ok(())
    }

    /// Toutes d'un coup : un seul lancement de git, quel que soit leur nombre.
    fn read_versions(&self, versions: &[Version], path: &str) -> Result<Vec<Option<Note>>> {
        let asked: String = versions
            .iter()
            .map(|version| format!("{}:{path}\n", version.commit))
            .collect();
        let output = self.git().feed(["cat-file", "--batch"], asked.into_bytes())?;
        let mut rest = output.as_slice();
        versions
            .iter()
            .map(|_| {
                let end = rest
                    .iter()
                    .position(|&byte| byte == b'\n')
                    .with_context(|| tr!("réponse de git incomplète", "incomplete answer from git"))?;
                let header = std::str::from_utf8(&rest[..end])?;
                let size = header.rsplit(' ').next().and_then(|size| size.parse::<usize>().ok());
                rest = &rest[end + 1..];
                let Some(size) = size else { return Ok(None) };
                let content = rest
                    .get(..size)
                    .with_context(|| tr!("réponse de git incomplète", "incomplete answer from git"))?;
                let note = std::str::from_utf8(content)
                    .ok()
                    .and_then(|source| Note::parse(source).ok());
                rest = rest.get(size + 1..).unwrap_or_default();
                Ok(note)
            })
            .collect()
    }
}

/// Pendant qu'on écrit, une version part à chaque pause : on en garde une par dizaine de minutes et par PC.
fn thin(versions: Vec<Version>) -> Vec<Version> {
    let mut kept: Vec<Version> = Vec::new();
    for version in versions {
        let close = kept.last().is_some_and(|newer| {
            newer.origin == version.origin && (newer.at - version.at).abs() < TimeDelta::minutes(10)
        });
        if !close {
            kept.push(version);
        }
    }
    kept
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn les_versions_rapprochees_n_en_font_qu_une() {
        let version = |minute: i64, origin: &str| Version {
            commit: minute.to_string(),
            at: DateTime::UNIX_EPOCH + TimeDelta::minutes(minute),
            origin: origin.into(),
            here: false,
        };
        let all = [
            (60, "a"),
            (55, "a"),
            (51, "a"),
            (50, "a"),
            (45, "b"),
            (44, "a"),
            (1, "a"),
        ];
        let kept = thin(all.iter().map(|&(minute, origin)| version(minute, origin)).collect());
        let kept: Vec<_> = kept.iter().map(|version| version.commit.as_str()).collect();
        assert_eq!(kept, ["60", "50", "45", "44", "1"]);
    }
}
