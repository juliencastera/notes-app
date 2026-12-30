//! Modifications venues d'une interface : jamais d'écrasement de ce qu'une synchro ou la CLI a écrit entre-temps.

use anyhow::{Context, Result, bail};
use chrono::Local;
use serde::{Deserialize, Serialize};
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

/// Ce qu'on change à un todo sans ouvrir sa note.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum TodoEdit {
    Done(bool),
    /// Échéance et rappel, remplacés ensemble : un rappel relatif n'a de sens qu'avec la sienne.
    Plan {
        due: Option<String>,
        remind: Option<String>,
    },
    Priority(Option<u8>),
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

    /// Modifie un todo. `text` vérifie qu'on vise toujours le bon todo si la note a bougé depuis l'affichage.
    pub fn edit_todo(&self, id: &str, line: usize, text: &str, change: &TodoEdit) -> Result<()> {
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
            let content = mark + 2;
            let end = note.body[content..]
                .find('\n')
                .map_or(note.body.len(), |length| content + length);
            let written = &note.body[content..end];
            let (range, new) = match change {
                TodoEdit::Done(done) => (mark..mark + 1, if *done { "x" } else { " " }.to_owned()),
                TodoEdit::Plan { due, remind } => {
                    let tokens = [("due:", due), ("remind:", remind)];
                    let tokens = tokens.map(|(name, value)| value.as_ref().map(|value| format!("{name}{value}")));
                    (content..end, todo::retoken(written, &["due:", "remind:"], &tokens)?)
                }
                TodoEdit::Priority(priority) => {
                    let token = priority.map(|priority| format!("p:{priority}"));
                    (content..end, todo::retoken(written, &["p:"], &[token])?)
                }
            };
            note.body.replace_range(range, &new);
            Ok(())
        })
    }

    /// Coche ou décoche.
    pub fn set_todo(&self, id: &str, line: usize, text: &str, done: bool) -> Result<()> {
        self.edit_todo(id, line, text, &TodoEdit::Done(done))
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

    #[test]
    fn replanifier_un_todo_garde_le_reste_de_la_ligne() {
        let (_dir, vault) = vault();
        let note = Note::new(
            "n",
            "\n- [ ] Appeler  **Paul** due:2027-01-05 p:2 remind:-1h #pro\n- [ ] autre\n",
        );
        let id = &note.meta.id;
        vault.save(&note).unwrap();
        let body = || vault.load(id).unwrap().body;
        let line = || body().lines().find(|line| line.starts_with("- [")).unwrap().to_owned();
        let change = |edit: TodoEdit| vault.edit_todo(id, 2, "Appeler **Paul**", &edit);
        let plan = |due: Option<&str>, remind: Option<&str>| TodoEdit::Plan {
            due: due.map(Into::into),
            remind: remind.map(Into::into),
        };
        change(plan(Some("2027-02-01T09:00"), Some("-0m"))).unwrap();
        assert_eq!(
            line(),
            "- [ ] Appeler  **Paul** p:2 #pro due:2027-02-01T09:00 remind:-0m"
        );
        change(TodoEdit::Priority(Some(1))).unwrap();
        assert_eq!(
            line(),
            "- [ ] Appeler  **Paul** #pro due:2027-02-01T09:00 remind:-0m p:1"
        );
        change(TodoEdit::Priority(None)).unwrap();
        change(plan(None, None)).unwrap();
        change(TodoEdit::Done(true)).unwrap();
        assert_eq!(line(), "- [x] Appeler  **Paul** #pro");
        assert!(change(plan(Some("demain"), None)).is_err());
        assert!(change(TodoEdit::Priority(Some(7))).is_err());
        assert!(body().ends_with("#pro\n- [ ] autre\n"));
    }

    #[test]
    fn supprimer_un_carnet_garde_ses_notes_et_s_annule() {
        let (_dir, vault) = vault();
        let slug = vault.ensure_notebook("Travaux", "perso").unwrap();
        let mut inside = Note::new("dedans", "a");
        inside.meta.notebook = Some(slug.clone());
        let outside = Note::new("dehors", "b");
        vault.save(&inside).unwrap();
        vault.save(&outside).unwrap();
        vault.rename_notebook(&slug, "Chantier").unwrap();
        assert_eq!(vault.notebooks().unwrap()[0].title, "Chantier");
        let removed = vault.remove_notebook(&slug, &[inside.meta.id.clone()]).unwrap();
        assert!(vault.notebooks().unwrap().is_empty());
        assert_eq!(vault.load(&inside.meta.id).unwrap().meta.notebook, None);
        vault.restore_notebook(&removed, &[inside.meta.id.clone()]).unwrap();
        assert_eq!(vault.notebooks().unwrap()[0].title, "Chantier");
        assert_eq!(vault.load(&inside.meta.id).unwrap().meta.notebook, Some(slug));
        assert!(vault.rename_notebook("../x", "y").is_err());
    }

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
