//! Les couleurs choisies pour les tags, communes à tous les PC. Un tag absent d'ici garde celle que l'application lui
//! donne d'office.

use std::collections::BTreeMap;

use anyhow::{Result, ensure};

use crate::choices::Choices;
use crate::tr;
use crate::vault::Vault;

pub(crate) const SETTING: &str = "meta/tags.yml";

impl Vault {
    pub fn tag_colors(&self) -> Result<Choices> {
        self.choices(SETTING)
    }

    /// `None` : la couleur d'office.
    pub fn set_tag_color(&self, tag: &str, color: Option<&str>) -> Result<()> {
        ensure!(!tag.trim().is_empty(), tr!("tag sans nom", "tag without a name"));
        self.choose(SETTING, &BTreeMap::from([(tag.into(), color.map(str::to_string))]))
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    #[test]
    fn une_couleur_se_choisit_et_se_retire() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(dir.path(), None).unwrap();
        assert!(vault.tag_colors().unwrap().is_empty());
        vault.set_tag_color("accès", Some("red")).unwrap();
        // Un nom que YAML prendrait pour un nombre, et un autre pour un booléen.
        vault.set_tag_color("2027", Some("blue")).unwrap();
        vault.set_tag_color("no", Some("green")).unwrap();
        vault.set_tag_color("accès", None).unwrap();
        let colors = vault.tag_colors().unwrap();
        assert_eq!(
            colors.into_iter().collect::<Vec<_>>(),
            [("2027".into(), "blue".into()), ("no".into(), "green".into())]
        );
        assert!(vault.set_tag_color(" ", Some("red")).is_err());

        fs::write(vault.root().join(SETTING), "- abîmé\n").unwrap();
        assert!(vault.tag_colors().unwrap().is_empty());
    }
}
