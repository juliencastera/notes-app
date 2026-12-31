//! Modifications venues d'une interface : jamais d'écrasement de ce qu'une synchro ou la CLI a écrit entre-temps.

use anyhow::{Context, Result, bail, ensure};
use chrono::{Local, NaiveDate};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use ulid::Ulid;

use crate::note::{self, Note, now};
use crate::sync::merge_text;
use crate::tr;
use crate::vault::{DEFAULT_PROFILE, Vault, hostname};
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
    /// Reporte l'échéance à ce jour, sans changer l'heure.
    Postpone(NaiveDate),
    /// `day`, `week` ou `month`. Sans échéance, la première est aujourd'hui.
    Repeat(Option<String>),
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

        let before = current.clone();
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
        note.meta.updated = match before {
            Some(before) if before.reads_like(&note) => before.meta.updated,
            _ => now(),
        };
        self.write_note(&note)?;
        Ok(Saved { note, conflict: false })
    }

    /// Modifie un todo. `text` vérifie qu'on vise toujours le bon todo si la note a bougé depuis l'affichage.
    pub fn edit_todo(&self, id: &str, line: usize, text: &str, change: &TodoEdit) -> Result<()> {
        self.update(id, |note| {
            let todos: Vec<Todo> = todo::extract(&note.body)
                .into_iter()
                .filter(|t| t.text == text)
                .collect();
            // Cocher un todo répété a pu écrire le suivant à sa place : celui qu'on décoche est juste dessous.
            let moved = matches!(change, TodoEdit::Done(false))
                && todos.iter().any(|t| t.line == line && !t.done && t.every.is_some())
                && todos.iter().any(|t| t.line == line + 1 && t.done);
            let line = line + usize::from(moved);
            let todo = match todos.iter().find(|t| t.line == line) {
                Some(todo) => todo,
                None if todos.len() == 1 => &todos[0],
                None => bail!(tr!("ce todo a changé entre-temps", "this todo changed in the meantime")),
            };
            let start: usize = note.body.split_inclusive('\n').take(todo.line - 1).map(str::len).sum();
            let mark = start
                + note.body[start..]
                    .find('[')
                    .with_context(|| tr!("case introuvable", "checkbox not found"))?
                + 1;
            let content = mark + 2;
            let end = note.body[content..]
                .find('\n')
                .map_or(note.body.len(), |length| content + length);
            let written = &note.body[content..end];
            let now = Local::now().naive_local();
            let new = match change {
                TodoEdit::Done(true) => {
                    let (ticked, next) = todo::complete(written, now);
                    // Au-dessus : ce qui dépend du todo coché reste sous lui.
                    let next = next.map(|next| format!("{} ]{next}\n", &note.body[start..mark]));
                    let line = format!("{}{}x]{ticked}", next.unwrap_or_default(), &note.body[start..mark]);
                    note.body.replace_range(start..end, &line);
                    return Ok(());
                }
                TodoEdit::Done(false) => {
                    let prefix = format!("{} ]", &note.body[start..mark]);
                    let above = note.body[..start].trim_end_matches('\n');
                    let above = above.rfind('\n').map_or(0, |at| at + 1);
                    let (open, born) = todo::reopen(written, note.body[above..start].trim_end().strip_prefix(&prefix));
                    let from = if born { above } else { start };
                    note.body.replace_range(from..end, &format!("{prefix}{open}"));
                    return Ok(());
                }
                TodoEdit::Plan { due, remind } => {
                    let tokens = [("due:", due), ("remind:", remind)];
                    let tokens = tokens.map(|(name, value)| value.as_ref().map(|value| format!("{name}{value}")));
                    // Sans échéance, il n'y a plus rien à répéter.
                    let names = ["due:", "remind:", "every:"];
                    let names = if due.is_some() { &names[..2] } else { &names[..] };
                    todo::retoken(written, names, &tokens)?
                }
                TodoEdit::Priority(priority) => {
                    let token = priority.map(|priority| format!("p:{priority}"));
                    todo::retoken(written, &["p:"], &[token])?
                }
                TodoEdit::Postpone(to) => todo::postpone(written, *to, now)?,
                TodoEdit::Repeat(every) => {
                    let first = every.is_some() && todo.due.is_none();
                    let first = first.then(|| format!("due:{}", now.format("%Y-%m-%d")));
                    let every = every.as_ref().map(|every| format!("every:{every}"));
                    todo::retoken(written, &["every:"], &[first, every])?
                }
            };
            note.body.replace_range(content..end, &new);
            Ok(())
        })
    }

    /// Ajoute un todo au bout de la note `id`, ou d'une nouvelle note `title` de ce profil. Rend son identifiant.
    pub fn add_todo(&self, id: Option<&str>, title: &str, profile: &str, text: &str) -> Result<String> {
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        ensure!(!text.is_empty(), tr!("le todo est vide", "the todo is empty"));
        let line = format!("- [ ] {text}\n");
        let Some(id) = id else {
            let mut note = Note::new(title, &line);
            note.meta.profile = (profile != DEFAULT_PROFILE).then(|| profile.to_owned());
            self.save(&note)?;
            return Ok(note.meta.id);
        };
        self.update(id, |note| {
            let body = note.body.trim_end();
            let last = body.lines().last().unwrap_or("").trim_start();
            // À la suite d'une liste, sinon après un blanc : collé à un paragraphe, il en ferait partie.
            let gap = if last.starts_with("- [") || body.is_empty() {
                "\n"
            } else {
                "\n\n"
            };
            note.body = format!("{body}{gap}{line}");
            Ok(())
        })?;
        Ok(id.to_owned())
    }

    /// Coche ou décoche.
    pub fn set_todo(&self, id: &str, line: usize, text: &str, done: bool) -> Result<()> {
        self.edit_todo(id, line, text, &TodoEdit::Done(done))
    }

    /// Range une pièce jointe sous le nom de son contenu ; rend son chemin vu depuis une note.
    pub fn add_asset(&self, content: &[u8], extension: &str) -> Result<String> {
        const MAX: usize = 100 * 1024 * 1024;
        if content.len() >= MAX {
            bail!(tr!(
                "fichier trop gros : GitHub refuse au-delà de 100 Mo",
                "file too large: GitHub refuses anything over 100 MB"
            ));
        }
        let extension = extension.to_ascii_lowercase();
        if extension.is_empty() || extension.len() > 8 || !extension.bytes().all(|b| b.is_ascii_alphanumeric()) {
            bail!(tr!("type de fichier non reconnu", "unknown file type"));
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
    copy.meta.pinned = false;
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
        assert!(line().starts_with("- [x] Appeler  **Paul** #pro done:20"), "{}", line());
        change(TodoEdit::Done(false)).unwrap();
        assert_eq!(line(), "- [ ] Appeler  **Paul** #pro");
        assert!(change(TodoEdit::Repeat(Some("jamais".into()))).is_err());
        assert!(change(plan(Some("demain"), None)).is_err());
        assert!(change(TodoEdit::Priority(Some(7))).is_err());
        assert!(body().ends_with("#pro\n- [ ] autre\n"));
    }

    #[test]
    fn un_todo_repete_passe_au_suivant_et_en_revient() {
        let (_dir, vault) = vault();
        let source = "texte\n\n- [ ] avant\n  - [ ] Point due:2020-01-01T09:00 remind:-0m p:1\n    - [ ] sous-point\n";
        let note = Note::new("n", source);
        let id = &note.meta.id;
        vault.save(&note).unwrap();
        let body = || vault.load(id).unwrap().body;
        let change = |line, edit| vault.edit_todo(id, line, "Point", &edit);
        change(5, TodoEdit::Repeat(Some("week".into()))).unwrap();
        let repeated = body();
        assert!(repeated.contains("p:1 every:week\n"));
        change(5, TodoEdit::Done(true)).unwrap();
        let lines: Vec<_> = todo::extract(&body());
        assert_eq!(
            lines.iter().map(|t| (t.done, t.text.as_str())).collect::<Vec<_>>(),
            [
                (false, "avant"),
                (false, "Point"),
                (true, "Point"),
                (false, "sous-point")
            ]
        );
        assert!(body().contains("\n    - [ ] sous-point") && lines[1].due > lines[2].due && lines[2].every.is_none());
        change(6, TodoEdit::Done(false)).unwrap();
        assert_eq!(body(), repeated);
        change(5, TodoEdit::Done(true)).unwrap();
        change(5, TodoEdit::Done(false)).unwrap();
        assert_eq!(body(), repeated, "décoché avec le numéro de ligne d'avant");
        change(5, TodoEdit::Repeat(None)).unwrap();
        assert_eq!(body(), format!("\n{source}"));
        // Sans échéance, répéter en donne une ; la retirer retire aussi la répétition.
        vault
            .edit_todo(id, 6, "sous-point", &TodoEdit::Repeat(Some("day".into())))
            .unwrap();
        assert!(todo::extract(&body())[2].due.is_some());
        vault
            .edit_todo(
                id,
                6,
                "sous-point",
                &TodoEdit::Plan {
                    due: None,
                    remind: None,
                },
            )
            .unwrap();
        assert_eq!(body(), format!("\n{source}"));
    }

    #[test]
    fn ranger_une_note_ne_la_date_pas() {
        let (_dir, vault) = vault();
        let mut note = Note::new("n", "\ntexte\n");
        note.meta.updated -= chrono::Duration::days(3);
        vault.save(&note).unwrap();
        let mut filed = note.clone();
        filed.meta.notebook = Some("maison".into());
        filed.meta.tags = vec!["urgent".into()];
        filed.meta.pinned = true;
        let saved = vault.save_edit(Some(&note), &filed).unwrap().note;
        assert_eq!((&saved, saved.meta.updated), (&filed, note.meta.updated));
        // Rangée ici pendant que la CLI écrit : c'est le texte qui la date, et le carnet est gardé.
        vault
            .update(&note.meta.id, |note| {
                note.body.push_str("suite\n");
                Ok(())
            })
            .unwrap();
        let written = vault.load(&note.meta.id).unwrap().meta.updated;
        assert!(written > note.meta.updated);
        let mut moved = saved.clone();
        moved.meta.notebook = None;
        let merged = vault.save_edit(Some(&saved), &moved).unwrap().note;
        assert_eq!((merged.meta.updated, merged.meta.notebook), (written, None));
        assert!(merged.body.ends_with("texte\nsuite\n"));
        vault
            .update(&note.meta.id, |note| {
                note.meta.tags.clear();
                Ok(())
            })
            .unwrap();
        let mut renamed = vault.load(&note.meta.id).unwrap();
        assert_eq!(renamed.meta.updated, written);
        renamed.meta.title = "m".into();
        assert!(vault.save_edit(None, &renamed).unwrap().note.meta.updated > note.meta.updated);
    }

    #[test]
    fn ajouter_un_todo_a_la_suite() {
        let (_dir, vault) = vault();
        let id = vault.add_todo(None, "À trier", "pro", "  Pain\n p:1 ").unwrap();
        assert_eq!(vault.add_todo(Some(&id), "À trier", "pro", "Lait").unwrap(), id);
        let note = vault.load(&id).unwrap();
        assert_eq!(note.meta.profile.as_deref(), Some("pro"));
        assert_eq!(note.body, "\n- [ ] Pain p:1\n- [ ] Lait\n");
        vault
            .update(&id, |note| {
                note.body = "\ntexte\n".into();
                Ok(())
            })
            .unwrap();
        vault.add_todo(Some(&id), "À trier", "pro", "Sel").unwrap();
        assert_eq!(vault.load(&id).unwrap().body, "\ntexte\n\n- [ ] Sel\n");
        assert!(vault.add_todo(None, "À trier", "pro", " \n").is_err());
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
    fn ecrire_dans_une_note_supprimee_ailleurs_garde_l_ecrit_dans_la_corbeille() {
        let (_dir, vault) = vault();
        let note = vault.save_edit(None, &Note::new("T", "un")).unwrap().note;
        vault.trash_note(&note.meta.id).unwrap();
        let saved = vault.save_edit(Some(&note), &edit(&note, "un", "deux")).unwrap();
        assert!(!saved.conflict && saved.note.meta.deleted.is_some());
        assert_eq!(saved.note.body, "\ndeux\n");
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
        let marks = |note: Note| {
            todo::extract(&note.body)
                .into_iter()
                .map(|t| (t.text, t.done, t.done_at.is_some()))
        };
        let expected = [("é [a]", true), ("b", false), ("b", true)].map(|(text, done)| (text.to_owned(), done, done));
        assert!(marks(vault.load(id).unwrap()).eq(expected));
        assert!(vault.set_todo(id, 9, "b", true).is_err());
        vault.set_todo(id, 2, "é [a]", false).unwrap();
        assert!(vault.load(id).unwrap().body.starts_with("\n- [ ] é [a]\n"));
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
