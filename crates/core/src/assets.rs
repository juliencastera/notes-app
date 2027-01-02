//! Le ménage des images. Retirer une image d'une note n'efface pas son fichier : une autre note peut la montrer, et on
//! peut annuler. Il ne part qu'une fois que plus rien ne la cite depuis un moment ; citée à nouveau, elle revient de
//! l'historique Git.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::io::ErrorKind;
use std::path::Path;

use anyhow::Result;
use chrono::{DateTime, TimeDelta, Utc};
use serde::{Deserialize, Serialize};

use crate::note::now;
use crate::vault::{Vault, patiently};

/// Le temps d'annuler, de coller l'image ailleurs, ou d'enregistrer la note où on vient de la mettre.
const SPARED: TimeDelta = TimeDelta::hours(1);

/// Ce que ce PC a vu au dernier passage.
#[derive(Default, Deserialize, Serialize)]
struct Seen {
    /// Le commit d'alors : tant qu'il ne change pas, inutile de relire toutes les notes.
    head: String,
    /// Images que rien ne cite, et depuis quand.
    unused: BTreeMap<String, DateTime<Utc>>,
}

impl Vault {
    /// À lancer juste après une synchro, comme `tidy` : une note venue d'ailleurs peut citer une image.
    /// Rend vrai s'il a changé quelque chose.
    pub(crate) fn tidy_assets(&self) -> Result<bool> {
        let file = self.local("assets.json");
        // Absent ou abîmé : on repart de zéro, et chaque image a de nouveau tout son temps.
        let seen = fs::read(&file).ok();
        let seen: Seen = seen
            .and_then(|json| serde_json::from_slice(&json).ok())
            .unwrap_or_default();
        let head = self.git().text(["rev-parse", "HEAD"])?;
        let at = now();
        let expired = |since: DateTime<Utc>| at - since >= SPARED;
        if seen.head == head && !seen.unused.values().any(|&since| expired(since)) {
            return Ok(false);
        }

        let _guard = self.write_lock()?;
        let mut cited = BTreeSet::new();
        // Toute la corbeille aussi, et les versions mises de côté : on peut encore en reprendre le contenu.
        for folder in ["notes", "meta/conflicts"] {
            collect(&self.root().join(folder), &mut cited)?;
        }
        let mut changed = false;
        for path in &cited {
            changed |= !self.root().join(path).exists() && self.recover(path)?;
        }
        let mut unused = BTreeMap::new();
        for path in self.stored()?.difference(&cited) {
            let since = seen.unused.get(path).copied().unwrap_or(at);
            if expired(since) {
                patiently(|| fs::remove_file(self.root().join(path)))?;
                changed = true;
            } else {
                unused.insert(path.clone(), since);
            }
        }
        fs::write(file, serde_json::to_vec(&Seen { head, unused })?)?;
        Ok(changed)
    }

    /// Remet les images de ce texte que le ménage a retirées.
    pub(crate) fn recover_assets(&self, body: &str) -> Result<()> {
        for path in cited(body.as_bytes()) {
            if !self.root().join(&path).exists() {
                let _guard = self.write_lock()?;
                self.recover(&path)?;
            }
        }
        Ok(())
    }

    /// Le nom d'une image est l'empreinte de son contenu : n'importe quel commit qui l'a ajoutée convient.
    /// À n'appeler que verrou d'écriture tenu. Rend faux si elle n'a jamais été commitée.
    fn recover(&self, path: &str) -> Result<bool> {
        let added = self.git().text([
            "log",
            // Sans quoi git saute les branches dont la fusion n'a pas gardé l'image.
            "--full-history",
            "--diff-filter=A",
            "--max-count=1",
            "--format=%H",
            "--",
            path,
        ])?;
        if added.is_empty() {
            return Ok(false);
        }
        let content = self.git().run(["show", &format!("{added}:{path}")])?;
        self.write_atomic(path, &content)?;
        Ok(true)
    }

    /// Les fichiers rangés par `add_asset` ; ce qu'on aurait ajouté à la main n'est pas à nous.
    fn stored(&self) -> Result<BTreeSet<String>> {
        let mut stored = BTreeSet::new();
        for folder in fs::read_dir(self.root().join("assets"))? {
            let folder = folder?;
            if !folder.file_type()?.is_dir() {
                continue;
            }
            for file in fs::read_dir(folder.path())? {
                let (folder, file) = (folder.file_name(), file?.file_name());
                let path = format!("assets/{}/{}", folder.to_string_lossy(), file.to_string_lossy());
                if asset(path.as_bytes()) == Some(path.as_str()) {
                    stored.insert(path);
                }
            }
        }
        Ok(stored)
    }
}

/// Ce que citent tous les fichiers de ce dossier, même ceux qui ne se lisent pas comme des notes.
fn collect(folder: &Path, found: &mut BTreeSet<String>) -> Result<()> {
    if !folder.is_dir() {
        return Ok(());
    }
    for entry in fs::read_dir(folder)? {
        let entry = entry?;
        if entry.file_type()?.is_dir() {
            collect(&entry.path(), found)?;
            continue;
        }
        match patiently(|| fs::read(entry.path())) {
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            content => found.extend(cited(&content?)),
        }
    }
    Ok(())
}

/// Les pièces jointes dont ce texte écrit le chemin, où que ce soit : image, lien, bloc de code.
fn cited(text: &[u8]) -> BTreeSet<String> {
    let starts = text.windows(FOLDER.len()).enumerate();
    starts
        .filter(|(_, window)| *window == FOLDER)
        .filter_map(|(start, _)| asset(&text[start..]).map(str::to_owned))
        .collect()
}

const FOLDER: &[u8] = b"assets/";

/// Le chemin par lequel commence ce texte, s'il a la forme qu'écrit `add_asset` : `assets/3f/3fa9….png`.
fn asset(text: &[u8]) -> Option<&str> {
    let rest = text.strip_prefix(FOLDER)?;
    let (folder, hash) = (rest.get(..2)?, rest.get(3..67)?);
    let hex = |byte: &u8| byte.is_ascii_digit() || (b'a'..=b'f').contains(byte);
    if !hash.iter().all(hex) || !hash.starts_with(folder) || rest[2] != b'/' || rest.get(67) != Some(&b'.') {
        return None;
    }
    let extension = rest[68..].iter().take_while(|byte| byte.is_ascii_alphanumeric());
    let length = extension.count();
    (length > 0).then(|| std::str::from_utf8(&text[..FOLDER.len() + 68 + length]).ok())?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Note, sync};

    /// Fait comme si le dernier passage datait d'il y a deux heures.
    fn later(vault: &Vault) {
        let file = vault.local("assets.json");
        let mut seen: Seen = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
        for since in seen.unused.values_mut() {
            *since -= TimeDelta::hours(2);
        }
        fs::write(file, serde_json::to_vec(&seen).unwrap()).unwrap();
    }

    fn write(vault: &Vault, id: &str, body: &str) {
        let edit = |note: &mut Note| {
            note.body = body.to_owned();
            Ok(())
        };
        vault.update(id, edit).unwrap();
    }

    fn tracked(vault: &Vault) -> String {
        vault.git().text(["ls-files", "assets"]).unwrap()
    }

    #[test]
    fn une_image_que_rien_ne_cite_part_puis_revient_si_on_la_cite() {
        let dir = tempfile::tempdir().unwrap();
        let vault = Vault::init(&dir.path().join("v"), None).unwrap();
        let (kept, gone) = (
            vault.add_asset(b"gardee", "png").unwrap(),
            vault.add_asset(b"\r\nretiree\r\n", "pdf").unwrap(),
        );
        let has = |path: &str| vault.root().join(path.trim_start_matches("../")).exists();
        fs::write(vault.root().join("assets/a-moi.png"), "x").unwrap();
        let binned = Note::new("Corbeille", &format!("![x]({kept})"));
        vault.save(&binned).unwrap();
        vault.trash_note(&binned.meta.id).unwrap();
        let note = Note::new("Devis", &format!("[devis]({gone})"));
        vault.save(&note).unwrap();
        sync(&vault).unwrap();
        let first = vault.git().text(["rev-parse", "HEAD"]).unwrap();

        write(&vault, &note.meta.id, "plus rien");
        sync(&vault).unwrap();
        assert!(has(&gone), "on peut encore annuler");
        later(&vault);
        assert!(sync(&vault).unwrap().received);
        assert!(!has(&gone) && has(&kept) && has("assets/a-moi.png"));
        assert!(!tracked(&vault).contains(gone.trim_start_matches("../")));
        assert!(!sync(&vault).unwrap().received);

        // Une version d'avant la montre encore.
        vault.version(&note.meta.id, &first).unwrap();
        assert!(has(&gone));
        sync(&vault).unwrap();
        later(&vault);
        sync(&vault).unwrap();
        assert!(!has(&gone));

        // Annuler longtemps après, ou un autre PC qui la citait.
        write(&vault, &note.meta.id, &format!("![x]({gone})"));
        assert!(sync(&vault).unwrap().received);
        let path = vault.root().join(gone.trim_start_matches("../"));
        assert_eq!(fs::read(path).unwrap(), b"\r\nretiree\r\n");
        assert!(tracked(&vault).contains(gone.trim_start_matches("../")));

        // La corbeille vidée, son image part aussi.
        vault.erase(&[binned.meta.id], &[]).unwrap();
        sync(&vault).unwrap();
        later(&vault);
        sync(&vault).unwrap();
        assert!(!has(&kept) && has(&gone));
    }

    #[test]
    fn seuls_les_vrais_chemins_comptent() {
        let hash = format!("3f{}", "a".repeat(62));
        let path = format!("assets/3f/{hash}.png");
        let text = format!("é ![a](../../{path}) <img src=\"../../assets/3f/{hash}.jpg\"> assets/assets/3f/");
        let found: Vec<_> = cited(text.as_bytes()).into_iter().collect();
        assert_eq!(found, [format!("assets/3f/{hash}.jpg"), path]);
        for wrong in [
            format!("assets/aa/{hash}.png"),
            format!("assets/3f/{hash}"),
            format!("assets/3f/{hash}."),
            format!("assets/3f-{hash}.png"),
            "assets/3f/3f.png".into(),
        ] {
            assert!(cited(wrong.as_bytes()).is_empty(), "{wrong}");
        }
    }
}
