//! Les raccourcis clavier choisis pour tous les PC : `identifiant: combinaison`, ou `none` pour un raccourci désactivé.
//! Ceux propres à un PC n'entrent jamais dans le dépôt ; l'application seule connaît la liste et les touches d'office.

use std::collections::BTreeMap;

use anyhow::{Result, ensure};

use crate::choices::Choices;
use crate::vault::Vault;

pub(crate) const SETTING: &str = "meta/keymap.yml";

impl Vault {
    pub fn keymap(&self) -> Result<Choices> {
        self.choices(SETTING)
    }

    /// `None` : la touche d'office.
    pub fn set_keymap(&self, changes: &BTreeMap<String, Option<String>>) -> Result<()> {
        ensure!(
            changes.keys().all(|id| !id.trim().is_empty()),
            "raccourci sans identifiant"
        );
        self.choose(SETTING, changes)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn plusieurs_raccourcis_changent_ensemble() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(dir.path(), None).unwrap();
        assert!(vault.keymap().unwrap().is_empty());
        let change = |id: &str, key: Option<&str>| (id.to_string(), key.map(str::to_string));
        vault
            .set_keymap(&BTreeMap::from([
                change("note.new", Some("Mod+E")),
                change("mode", Some("none")),
                // YAML y verrait une séquence.
                change("settings", Some("Mod+,")),
            ]))
            .unwrap();
        vault
            .set_keymap(&BTreeMap::from([change("note.new", None), change("sync", Some("F5"))]))
            .unwrap();
        let expected = [("mode", "none"), ("settings", "Mod+,"), ("sync", "F5")];
        assert_eq!(
            vault.keymap().unwrap().into_iter().collect::<Vec<_>>(),
            expected.map(|(id, key)| (id.to_string(), key.to_string()))
        );
        assert!(vault.set_keymap(&BTreeMap::from([change(" ", Some("F5"))])).is_err());

        fs::write(vault.root().join(SETTING), "- abîmé\n").unwrap();
        assert!(vault.keymap().unwrap().is_empty());
    }
}
