//! Modifications venues d'une interface : jamais d'écrasement de ce qu'une synchro ou la CLI a écrit entre-temps.

use anyhow::{Context, Result, bail};
use chrono::Local;
use serde::Serialize;
use sha2::{Digest, Sha256};
use ulid::Ulid;

use crate::note::{self, Note, now};
use crate::sync::merge_text;
use crate::vault::{Vault, hostname};
use crate::{todo, todo::Todo};

#[derive(Debug, Serialize)]
pub struct Saved {
    /// La note telle qu'elle est maintenant sur le disque.
    pub note: Note,
    /// Vrai si `note` est une copie de conflit : l'original avait changé au même endroit et a été laissé intact.
    pub conflict: bool,
}

impl Vault {
    /// Enregistre `edited`, écrite à partir de `base` (`None` pour une nouvelle note).
    pub fn save_edit(&self, base: Option<&Note>, edited: &Note) -> Result<Saved> {
        let _guard = self.write_lock()?;
        let path = self.root().join(Self::note_path(&edited.meta.id)?);
        // Fichier absent : note nouvelle, ou supprimée ailleurs pendant qu'on l'écrivait. On garde ce qui est écrit.
        let current = if path.exists() {
            Some(self.load(&edited.meta.id)?)
        } else {
            None
        };

        let mut note = match current {
            Some(current) if base != Some(&current) => {
                let merged = note::merge(base, edited, &current, |b, o, t| merge_text(self, b, o, t))?;
                match merged {
                    Some(merged) if merged == current => {
                        return Ok(Saved {
                            note: current,
                            conflict: false,
                        });
                    }
                    Some(merged) => merged,
                    None => {
                        let copy = conflict_copy(edited);
                        self.write_note(&copy)?;
                        return Ok(Saved {
                            note: copy,
                            conflict: true,
                        });
                    }
                }
            }
            Some(current) if current == *edited => {
                return Ok(Saved {
                    note: current,
                    conflict: false,
                });
            }
            _ => edited.clone(),
        };
        note.meta.updated = now();
        self.write_note(&note)?;
        Ok(Saved { note, conflict: false })
    }

    /// Supprime une note et la rend, pour pouvoir annuler. Elle reste aussi dans l'historique Git.
    pub fn remove_note(&self, id: &str) -> Result<Note> {
        let _guard = self.write_lock()?;
        let note = self.load(id)?;
        std::fs::remove_file(self.root().join(Self::note_path(id)?))?;
        Ok(note)
    }

    /// Coche ou décoche. `text` vérifie qu'on vise toujours le bon todo si la note a bougé depuis l'affichage.
    pub fn set_todo(&self, id: &str, line: usize, text: &str, done: bool) -> Result<()> {
        self.update(id, |note| {
            let todos: Vec<Todo> = todo::extract(&note.body)
                .into_iter()
                .filter(|t| t.text == text)
                .collect();
            let todo = match todos.iter().find(|t| t.line == line) {
                Some(todo) => todo,
                None if todos.len() == 1 => &todos[0],
                None => bail!("ce todo a changé entre-temps"),
            };
            let start: usize = note.body.split_inclusive('\n').take(todo.line - 1).map(str::len).sum();
            let mark = start + note.body[start..].find('[').context("case introuvable")? + 1;
            note.body.replace_range(mark..mark + 1, if done { "x" } else { " " });
            Ok(())
        })
    }

    /// Range une pièce jointe sous le nom de son contenu ; rend son chemin vu depuis une note.
    pub fn add_asset(&self, content: &[u8], extension: &str) -> Result<String> {
        const MAX: usize = 100 * 1024 * 1024;
        if content.len() >= MAX {
            bail!("fichier trop gros : GitHub refuse au-delà de 100 Mo");
        }
        let extension = extension.to_ascii_lowercase();
        if extension.is_empty() || extension.len() > 8 || !extension.bytes().all(|b| b.is_ascii_alphanumeric()) {
            bail!("type de fichier non reconnu");
        }
        let hash: String = Sha256::digest(content)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        let path = format!("assets/{}/{hash}.{extension}", &hash[..2]);
        if !self.root().join(&path).exists() {
            let _guard = self.write_lock()?;
            self.write_atomic(&path, content)?;
        }
        Ok(format!("../../{path}"))
    }
}

/// Une nouvelle note portant la version locale, rattachée à l'originale.
pub(crate) fn conflict_copy(ours: &Note) -> Note {
    let mut copy = ours.clone();
    copy.meta.id = Ulid::generate().to_string();
    copy.meta.title = format!(
        "{} (conflit {}, {})",
        ours.meta.title,
        hostname(),
        Local::now().format("%d/%m/%Y %H:%M")
    );
    copy.meta.conflict_of = Some(ours.meta.id.clone());
    copy.meta.updated = now();
    copy
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vault() -> (tempfile::TempDir, Vault) {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        (dir, vault)
    }

    fn edit(note: &Note, from: &str, to: &str) -> Note {
        assert!(note.body.contains(from));
        Note {
            body: note.body.replace(from, to),
            ..note.clone()
        }
    }

    #[test]
    fn enregistrer_fusionne_avec_ce_qui_a_ete_ecrit_entre_temps() {
        let (_dir, vault) = vault();
        let base = vault
            .save_edit(None, &Note::new("T", "un\n\ndeux\n\ntrois"))
            .unwrap()
            .note;
        vault.save_edit(Some(&base), &edit(&base, "trois", "TROIS")).unwrap();

        let mut mine = edit(&base, "un", "UN");
        mine.meta.tags = vec!["x".into()];
        let saved = vault.save_edit(Some(&base), &mine).unwrap();
        assert!(!saved.conflict);
        assert_eq!(saved.note.body, "\nUN\n\ndeux\n\nTROIS\n");
        assert_eq!(saved.note.meta.tags, ["x"]);

        let clash = vault.save_edit(Some(&base), &edit(&base, "un", "autre")).unwrap();
        assert!(clash.conflict);
        assert!(clash.note.body.contains("autre"));
        assert!(vault.load(&base.meta.id).unwrap().body.contains("UN"));
    }

    #[test]
    fn enregistrer_sans_changement_n_ecrit_rien() {
        let (_dir, vault) = vault();
        let note = vault.save_edit(None, &Note::new("T", "x")).unwrap().note;
        let path = vault.root().join(Vault::note_path(&note.meta.id).unwrap());
        let before = std::fs::metadata(&path).unwrap().modified().unwrap();
        vault.save_edit(Some(&note), &note).unwrap();
        assert_eq!(std::fs::metadata(&path).unwrap().modified().unwrap(), before);
    }

    #[test]
    fn supprimer_puis_annuler() {
        let (_dir, vault) = vault();
        let note = vault.save_edit(None, &Note::new("T", "x")).unwrap().note;
        let removed = vault.remove_note(&note.meta.id).unwrap();
        assert!(vault.load(&note.meta.id).is_err());
        assert_eq!(vault.save_edit(None, &removed).unwrap().note.body, note.body);
    }

    #[test]
    fn cocher_suit_un_todo_qui_a_bouge() {
        let (_dir, vault) = vault();
        let note = vault
            .save_edit(None, &Note::new("T", "- [ ] é [a]\n- [ ] b\n- [ ] b"))
            .unwrap()
            .note;
        let id = &note.meta.id;
        vault.set_todo(id, 9, "é [a]", true).unwrap();
        vault.set_todo(id, 4, "b", true).unwrap();
        assert_eq!(vault.load(id).unwrap().body, "\n- [x] é [a]\n- [ ] b\n- [x] b\n");
        assert!(vault.set_todo(id, 9, "b", true).is_err());
        vault.set_todo(id, 2, "é [a]", false).unwrap();
        assert!(vault.load(id).unwrap().body.starts_with("\n- [ ] é"));
    }

    #[test]
    fn pieces_jointes_dedoublonnees() {
        let (_dir, vault) = vault();
        let path = vault.add_asset(b"image", "PNG").unwrap();
        assert_eq!(vault.add_asset(b"image", "png").unwrap(), path);
        assert!(vault.root().join(path.trim_start_matches("../../")).is_file());
        assert!(vault.add_asset(b"x", "../e").is_err());
    }
}
