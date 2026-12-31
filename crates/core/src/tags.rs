//! Les couleurs choisies pour les tags, communes à tous les PC. Un tag absent d'ici garde celle que l'application lui
//! donne d'office.

use std::collections::BTreeMap;
use std::fs;

use anyhow::{Result, ensure};

use crate::vault::Vault;

pub(crate) const SETTING: &str = "meta/tags.yml";

type Colors = BTreeMap<String, String>;

impl Vault {
    /// Illisible, le fichier ne prive pas des notes : les tags reprennent leur couleur d'office.
    pub fn tag_colors(&self) -> Result<Colors> {
        let path = self.root().join(SETTING);
        if !path.exists() {
            return Ok(Colors::new());
        }
        Ok(serde_yaml_ng::from_str(&fs::read_to_string(path)?).unwrap_or_default())
    }

    /// `None` : la couleur d'office.
    pub fn set_tag_color(&self, tag: &str, color: Option<&str>) -> Result<()> {
        ensure!(!tag.trim().is_empty(), "tag sans nom");
        let _guard = self.write_lock()?;
        let mut colors = self.tag_colors()?;
        match color {
            Some(color) => colors.insert(tag.into(), color.into()),
            None => colors.remove(tag),
        };
        self.write_atomic(SETTING, serde_yaml_ng::to_string(&colors)?.as_bytes())
    }
}

/// Fusion tag par tag ; pour un tag changé des deux côtés, le distant l'emporte. `None` : un côté est illisible.
pub(crate) fn merge(base: Option<&[u8]>, ours: &[u8], theirs: &[u8]) -> Option<String> {
    let parse = |bytes| serde_yaml_ng::from_slice::<Colors>(bytes).ok();
    let base = base.and_then(parse).unwrap_or_default();
    let (ours, theirs) = (parse(ours)?, parse(theirs)?);
    let mut merged = theirs.clone();
    for tag in base.keys().chain(ours.keys()) {
        let before = base.get(tag);
        if theirs.get(tag) != before {
            continue;
        }
        match ours.get(tag) {
            Some(color) => merged.insert(tag.clone(), color.clone()),
            None => merged.remove(tag),
        };
    }
    serde_yaml_ng::to_string(&merged).ok()
}

#[cfg(test)]
mod tests {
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

    #[test]
    fn chaque_tag_se_fusionne_a_part() {
        let merge = |base: Option<&str>, ours: &str, theirs: &str| {
            super::merge(base.map(str::as_bytes), ours.as_bytes(), theirs.as_bytes()).map(|text| {
                serde_yaml_ng::from_str::<Colors>(&text)
                    .unwrap()
                    .into_iter()
                    .collect::<Vec<_>>()
            })
        };
        let pair = |tag: &str, color: &str| (tag.to_string(), color.to_string());
        assert_eq!(
            merge(
                Some("a: red\nb: red\nc: red\n"),
                "a: blue\nb: blue\nd: pink\n",
                "a: red\nb: green\nc: red\n"
            )
            .unwrap(),
            [pair("a", "blue"), pair("b", "green"), pair("d", "pink")]
        );
        // Premier choix fait sur deux PC à la fois : aucun ancêtre commun.
        assert_eq!(
            merge(None, "a: red\n", "b: blue\n").unwrap(),
            [pair("a", "red"), pair("b", "blue")]
        );
        assert!(merge(None, "- abîmé\n", "b: blue\n").is_none());
    }
}
