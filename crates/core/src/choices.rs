//! Des choix faits un par un et communs à tous les PC, dans un fichier YAML d'une ligne `nom: valeur` chacun.

use std::collections::BTreeMap;
use std::fs;

use anyhow::Result;

use crate::vault::Vault;

pub type Choices = BTreeMap<String, String>;

impl Vault {
    /// Illisible, le fichier ne prive de rien : tout reprend sa valeur d'office.
    pub(crate) fn choices(&self, setting: &str) -> Result<Choices> {
        let path = self.root().join(setting);
        if !path.exists() {
            return Ok(Choices::new());
        }
        Ok(serde_yaml_ng::from_str(&fs::read_to_string(path)?).unwrap_or_default())
    }

    /// `None` : la valeur d'office.
    pub(crate) fn choose(&self, setting: &str, changes: &BTreeMap<String, Option<String>>) -> Result<()> {
        let _guard = self.write_lock()?;
        let mut choices = self.choices(setting)?;
        for (name, value) in changes {
            match value {
                Some(value) => choices.insert(name.clone(), value.clone()),
                None => choices.remove(name),
            };
        }
        self.write_atomic(setting, serde_yaml_ng::to_string(&choices)?.as_bytes())
    }
}

/// Fusion ligne par ligne ; pour une ligne changée des deux côtés, le distant l'emporte. `None` : un côté est illisible.
pub(crate) fn merge(base: Option<&[u8]>, ours: &[u8], theirs: &[u8]) -> Option<String> {
    let parse = |bytes| serde_yaml_ng::from_slice::<Choices>(bytes).ok();
    let base = base.and_then(parse).unwrap_or_default();
    let (ours, theirs) = (parse(ours)?, parse(theirs)?);
    let mut merged = theirs.clone();
    for name in base.keys().chain(ours.keys()) {
        let before = base.get(name);
        if theirs.get(name) != before {
            continue;
        }
        match ours.get(name) {
            Some(value) => merged.insert(name.clone(), value.clone()),
            None => merged.remove(name),
        };
    }
    serde_yaml_ng::to_string(&merged).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chaque_ligne_se_fusionne_a_part() {
        let merge = |base: Option<&str>, ours: &str, theirs: &str| {
            super::merge(base.map(str::as_bytes), ours.as_bytes(), theirs.as_bytes()).map(|text| {
                serde_yaml_ng::from_str::<Choices>(&text)
                    .unwrap()
                    .into_iter()
                    .collect::<Vec<_>>()
            })
        };
        let pair = |name: &str, value: &str| (name.to_string(), value.to_string());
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
