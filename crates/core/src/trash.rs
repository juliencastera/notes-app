//! La corbeille. Une note ou un carnet supprimé garde son fichier, marqué `deleted` : la suppression voyage par la
//! synchro comme n'importe quelle modification, et se défait depuis tous les PC jusqu'au ménage.

use std::collections::BTreeSet;
use std::fs;

use anyhow::{Result, ensure};
use chrono::{DateTime, TimeDelta, Utc};
use serde::{Deserialize, Serialize};

use crate::Index;
use crate::note::now;
use crate::tr;
use crate::vault::{Notebook, Vault, patiently};

pub(crate) const SETTING: &str = "meta/trash.yml";
const DEFAULT_DAYS: u32 = 30;

#[derive(Deserialize, Serialize)]
struct Setting {
    /// 0 : jamais de ménage.
    days: u32,
}

impl Vault {
    /// `updated` ne bouge pas : restaurée, la note retrouve sa place dans les listes.
    pub fn trash_note(&self, id: &str) -> Result<()> {
        let _guard = self.write_lock()?;
        self.mark(id, now())
    }

    fn mark(&self, id: &str, at: DateTime<Utc>) -> Result<()> {
        let mut note = self.load(id)?;
        if note.meta.deleted.is_none() {
            note.meta.deleted = Some(at);
            self.write_note(&note)?;
        }
        Ok(())
    }

    /// Chaque note retrouve son carnet, qui sort de la corbeille avec elle ; s'il n'existe plus, elle n'en a plus.
    pub fn restore_notes(&self, ids: &[String]) -> Result<()> {
        let _guard = self.write_lock()?;
        for id in ids {
            let mut note = self.load(id)?;
            if note.meta.deleted.take().is_none() {
                continue;
            }
            if let Some(slug) = &note.meta.notebook {
                match self
                    .every_notebook()?
                    .into_iter()
                    .find(|notebook| notebook.slug == *slug)
                {
                    Some(notebook) => self.revive(notebook)?,
                    None => note.meta.notebook = None,
                }
            }
            self.write_note(&note)?;
        }
        Ok(())
    }

    fn revive(&self, notebook: Notebook) -> Result<()> {
        if notebook.deleted.is_none() {
            return Ok(());
        }
        self.write_notebook(&Notebook {
            deleted: None,
            ..notebook
        })
    }

    /// Met un carnet à la corbeille. `notes`, les siennes, l'y suivent, ou en sortent pour rester si `keep`.
    pub fn trash_notebook(&self, slug: &str, notes: &[String], keep: bool) -> Result<()> {
        let _guard = self.write_lock()?;
        let notebook = self.known_notebook(slug)?;
        let at = now();
        for id in notes {
            if !self.has_note(id)? {
                continue;
            }
            let mut note = self.load(id)?;
            // Rangée ailleurs entre-temps : elle n'est plus concernée.
            if note.meta.notebook.as_deref() != Some(slug) {
                continue;
            }
            if keep {
                note.meta.notebook = None;
                note.meta.updated = at;
                self.write_note(&note)?;
            } else {
                self.mark(id, at)?;
            }
        }
        self.write_notebook(&Notebook {
            deleted: Some(at),
            ..notebook
        })
    }

    /// Annule [`Vault::trash_notebook`] : `notes` reviennent dans le carnet, sauf celles rangées ailleurs depuis.
    pub fn restore_notebook(&self, slug: &str, notes: &[String]) -> Result<()> {
        let _guard = self.write_lock()?;
        let mut notebooks = self.every_notebook()?.into_iter();
        let notebook = notebooks.find(|notebook| notebook.slug == slug);
        self.revive(notebook.ok_or_else(|| {
            anyhow::anyhow!(tr!(
                "ce carnet n'est plus dans la corbeille",
                "this notebook is no longer in the trash"
            ))
        })?)?;
        for id in notes {
            if !self.has_note(id)? {
                continue;
            }
            let mut note = self.load(id)?;
            if note.meta.notebook.as_deref().is_some_and(|current| current != slug) {
                continue;
            }
            note.meta.notebook = Some(slug.to_owned());
            note.meta.deleted = None;
            self.write_note(&note)?;
        }
        Ok(())
    }

    /// Supprime pour de bon. Ce qui n'est plus dans la corbeille est laissé tel quel. L'historique Git garde tout.
    pub fn erase(&self, notes: &[String], notebooks: &[String]) -> Result<()> {
        let _guard = self.write_lock()?;
        for id in notes {
            if self.has_note(id)? && self.load(id)?.meta.deleted.is_some() {
                let path = self.root().join(Self::note_path(id)?);
                patiently(|| fs::remove_file(&path))?;
            }
        }
        for notebook in self.trashed_notebooks()? {
            if notebooks.contains(&notebook.slug) {
                self.remove_card(&notebook.slug)?;
            }
        }
        Ok(())
    }

    /// Jours passés dans la corbeille avant le ménage ; 0 : jamais.
    pub fn trash_days(&self) -> Result<u32> {
        let path = self.root().join(SETTING);
        if !path.exists() {
            return Ok(DEFAULT_DAYS);
        }
        // Réglage abîmé : dans le doute, on ne supprime rien.
        Ok(serde_yaml_ng::from_str::<Setting>(&fs::read_to_string(path)?).map_or(0, |setting| setting.days))
    }

    pub fn set_trash_days(&self, days: u32) -> Result<()> {
        ensure!(days <= 3650, tr!("durée trop longue", "time too long"));
        let _guard = self.write_lock()?;
        self.write_atomic(SETTING, serde_yaml_ng::to_string(&Setting { days })?.as_bytes())
    }

    /// Le ménage. À lancer juste après une synchro : une restauration ou un réglage venu d'ailleurs est alors connu.
    /// Rend vrai s'il a changé quelque chose.
    pub(crate) fn tidy(&self) -> Result<bool> {
        let mut index = Index::open(self)?;
        index.refresh(self)?;
        let days = self.trash_days()?;
        let limit = now() - TimeDelta::days(days.into());
        let expired = |at: DateTime<Utc>| days > 0 && at <= limit;

        let _guard = self.write_lock()?;
        let mut changed = false;
        for row in index.trash()? {
            if self.has_note(&row.id)? && self.load(&row.id)?.meta.deleted.is_some_and(expired) {
                let path = self.root().join(Self::note_path(&row.id)?);
                patiently(|| fs::remove_file(&path))?;
                changed = true;
            }
        }
        let live = index.notes(None, None, None)?;
        let used: BTreeSet<_> = live.into_iter().filter_map(|row| row.notebook).collect();
        for notebook in self.trashed_notebooks()? {
            if used.contains(&notebook.slug) {
                // Un autre PC y a rangé une note pendant qu'on le supprimait ici.
                self.revive(notebook)?;
            } else if notebook.deleted.is_some_and(expired) {
                self.remove_card(&notebook.slug)?;
            } else {
                continue;
            }
            changed = true;
        }
        Ok(changed)
    }

    fn has_note(&self, id: &str) -> Result<bool> {
        Ok(self.root().join(Self::note_path(id)?).exists())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Note;
    use crate::index::TodoFilter;

    fn vault() -> (tempfile::TempDir, Vault) {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        (dir, vault)
    }

    fn note(vault: &Vault, title: &str, notebook: Option<&str>) -> String {
        let mut note = Note::new(title, "- [ ] appeler due:2027-01-05T09:30 remind:-0m");
        note.meta.notebook = notebook.map(str::to_owned);
        vault.save(&note).unwrap();
        note.meta.id
    }

    fn age(vault: &Vault, id: &str, days: i64) {
        let edit = |note: &mut Note| {
            note.meta.deleted = Some(now() - TimeDelta::days(days));
            Ok(())
        };
        vault.update(id, edit).unwrap();
    }

    fn titles(vault: &Vault) -> Vec<String> {
        vault.notebooks().unwrap().into_iter().map(|n| n.title).collect()
    }

    #[test]
    fn une_note_supprimee_quitte_tout_sauf_la_corbeille() {
        let (_dir, vault) = vault();
        let id = note(&vault, "Plombier", None);
        let before = vault.load(&id).unwrap();
        let mut index = Index::open(&vault).unwrap();
        let mut seen = || {
            index.refresh(&vault).unwrap();
            (
                index.notes(None, None, None).unwrap().len(),
                index.todos(&TodoFilter::default()).unwrap().len(),
                index.search(None, "plombier").unwrap().len(),
                index.trash().unwrap().len(),
            )
        };
        assert_eq!(seen(), (1, 1, 1, 0));
        vault.trash_note(&id).unwrap();
        assert_eq!(seen(), (0, 0, 0, 1));
        vault.restore_notes(std::slice::from_ref(&id)).unwrap();
        assert_eq!(seen(), (1, 1, 1, 0));
        assert_eq!(vault.load(&id).unwrap(), before);

        // Une note vivante ne s'efface pas : seule la corbeille se vide.
        vault.erase(std::slice::from_ref(&id), &[]).unwrap();
        assert_eq!(seen(), (1, 1, 1, 0));
        vault.trash_note(&id).unwrap();
        vault.erase(&[id], &[]).unwrap();
        assert_eq!(seen(), (0, 0, 0, 0));
    }

    #[test]
    fn un_carnet_part_avec_ses_notes_ou_sans_elles() {
        let (_dir, vault) = vault();
        let slug = vault.ensure_notebook("Travaux", "perso").unwrap();
        let ids = [note(&vault, "a", Some(&slug)), note(&vault, "b", Some(&slug))];
        let state = |id: &String| {
            let meta = vault.load(id).unwrap().meta;
            (meta.notebook, meta.deleted.is_some())
        };

        vault.trash_notebook(&slug, &ids, true).unwrap();
        assert!(titles(&vault).is_empty());
        assert_eq!(state(&ids[0]), (None, false));
        vault.restore_notebook(&slug, &ids).unwrap();
        assert_eq!(state(&ids[0]), (Some(slug.clone()), false));

        vault.trash_notebook(&slug, &ids, false).unwrap();
        assert_eq!(state(&ids[1]), (Some(slug.clone()), true));
        // Un nouveau carnet du même nom ne reprend pas celui de la corbeille.
        assert_eq!(vault.ensure_notebook("Travaux", "perso").unwrap(), "travaux-2");
        vault.restore_notebook(&slug, &ids).unwrap();
        assert_eq!(state(&ids[1]), (Some(slug.clone()), false));
        assert_eq!(titles(&vault), ["Travaux", "Travaux"]);

        // Restaurer une seule note ramène son carnet ; s'il a été effacé, elle revient sans.
        vault.trash_notebook(&slug, &ids, false).unwrap();
        vault.restore_notes(&ids[..1]).unwrap();
        assert_eq!(titles(&vault), ["Travaux", "Travaux"]);
        vault.trash_notebook(&slug, &ids, false).unwrap();
        vault.erase(&[], std::slice::from_ref(&slug)).unwrap();
        vault.restore_notes(&ids).unwrap();
        assert_eq!(state(&ids[0]), (None, false));
        assert!(vault.trash_notebook("../x", &[], true).is_err());
    }

    #[test]
    fn le_menage_suit_le_reglage() {
        let (_dir, vault) = vault();
        let slug = vault.ensure_notebook("Vieux", "perso").unwrap();
        let (old, recent) = (note(&vault, "vieille", Some(&slug)), note(&vault, "récente", None));
        vault.trash_note(&old).unwrap();
        vault.trash_note(&recent).unwrap();
        age(&vault, &old, 40);
        age(&vault, &recent, 10);
        let left = |id: &str| vault.load(id).is_ok();

        assert_eq!(vault.trash_days().unwrap(), 30);
        vault.set_trash_days(0).unwrap();
        assert!(!vault.tidy().unwrap());
        vault.set_trash_days(30).unwrap();
        assert!(vault.tidy().unwrap());
        assert_eq!((left(&old), left(&recent)), (false, true));
        assert_eq!(titles(&vault), ["Vieux"], "un carnet vivant n'est pas concerné");
        assert!(!vault.tidy().unwrap());
        vault.set_trash_days(7).unwrap();
        assert!(vault.tidy().unwrap());
        assert!(!left(&recent));

        fs::write(vault.root().join(SETTING), "days: bientôt\n").unwrap();
        assert_eq!(vault.trash_days().unwrap(), 0, "réglage abîmé : rien n'est supprimé");
    }
}
