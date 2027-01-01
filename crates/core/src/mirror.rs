//! Copie d'un dépôt de notes, pour le serveur : elle suit GitHub, et ne lui envoie que les todos cochés dans Telegram.

use std::path::PathBuf;

use anyhow::{Context, Result, bail, ensure};

use crate::git::{Git, raced, stderr};
use crate::vault::Vault;

pub struct Mirror {
    pub dir: PathBuf,
    pub url: String,
    /// Clé de déploiement de ce dépôt ; GitHub n'accepte pas la même pour deux dépôts.
    pub key: Option<PathBuf>,
    pub known_hosts: Option<PathBuf>,
}

impl Mirror {
    /// Modifie les notes et envoie le résultat. `change` repart d'une copie fraîche si un PC a envoyé entre-temps.
    pub fn send(&self, message: &str, change: impl Fn(&Vault) -> Result<()>) -> Result<()> {
        const ROUNDS: u32 = 5;
        let git = Git(&self.dir);
        for _ in 0..ROUNDS {
            self.update()?;
            // Un envoi interrompu a pu laisser une modification en plan.
            git.run(["reset", "--quiet", "--hard", "FETCH_HEAD"])?;
            let vault = self.vault()?.context("dépôt encore vide")?;
            git.run(["config", "user.name", "notes-server"])?;
            git.run(["config", "user.email", "notes-server@localhost"])?;
            let sent = change(&vault).and_then(|()| {
                if !vault.commit_all(message)? {
                    return Ok(None);
                }
                self.push(false).map(Some)
            });
            match sent {
                Ok(None | Some(Push::Done)) => return Ok(()),
                // `update` repart de GitHub et abandonne ce qui n'est pas parti.
                Ok(Some(Push::Raced)) => {}
                Err(error) => {
                    git.run(["reset", "--quiet", "--hard", "FETCH_HEAD"])?;
                    return Err(error);
                }
            }
        }
        bail!("trop d'envois simultanés")
    }

    /// Vérifie le droit d'écrire, sans rien envoyer.
    pub fn writable(&self) -> Result<()> {
        self.push(true).map(drop)
    }

    fn push(&self, trial: bool) -> Result<Push> {
        let git = Git(&self.dir);
        let ssh = self.ssh();
        let env = network(&ssh);
        let head = git.output_with(["ls-remote", "--symref", "origin", "HEAD"], &env)?;
        ensure!(head.status.success(), "dépôt illisible : {}", stderr(&head));
        let listed = String::from_utf8_lossy(&head.stdout);
        let branch = listed
            .lines()
            .find_map(|line| line.strip_prefix("ref: ")?.split_once('\t'))
            .context("branche principale introuvable")?
            .0;
        let target = format!("HEAD:{branch}");
        let mut args = vec!["push", "--quiet", "origin", &target];
        if trial {
            args.insert(1, "--dry-run");
        }
        let push = git.output_with(args, &env)?;
        if push.status.success() {
            return Ok(Push::Done);
        }
        let error = stderr(&push);
        if raced(&error) {
            return Ok(Push::Raced);
        }
        if ["read only", "denied", "not granted"]
            .iter()
            .any(|sign| error.contains(sign))
        {
            bail!("la clé du serveur ne permet que de lire le dépôt");
        }
        bail!("envoi refusé : {error}")
    }

    /// Aligne la copie sur GitHub. Rend `true` si quelque chose a changé.
    pub fn update(&self) -> Result<bool> {
        std::fs::create_dir_all(&self.dir)?;
        let git = Git(&self.dir);
        if !self.dir.join(".git/HEAD").is_file() {
            git.run(["init", "--quiet"])?;
        }
        git.drop_stale_locks()?;
        // Plutôt que `remote add` ou `set-url` : vaut aussi si la création a été interrompue.
        git.run(["config", "remote.origin.url", &self.url])?;
        let ssh = self.ssh();
        let fetch = git.output_with(["fetch", "--quiet", "--depth", "1", "origin", "HEAD"], &network(&ssh))?;
        let error = stderr(&fetch);
        // Dépôt tout neuf, où aucun PC n'a encore rien envoyé.
        if error.contains("couldn't find remote ref HEAD") {
            return Ok(false);
        }
        ensure!(fetch.status.success(), "dépôt illisible : {error}");
        let wanted = git.text(["rev-parse", "FETCH_HEAD"])?;
        let current = git.output(["rev-parse", "--verify", "--quiet", "HEAD"])?;
        if String::from_utf8_lossy(&current.stdout).trim() == wanted {
            return Ok(false);
        }
        git.run(["reset", "--quiet", "--hard", &wanted])?;
        Ok(true)
    }

    /// `None` tant que le dépôt est vide.
    pub fn vault(&self) -> Result<Option<Vault>> {
        if !self.dir.join("meta/vault.yml").is_file() {
            return Ok(None);
        }
        Vault::open(&self.dir).map(Some)
    }

    fn ssh(&self) -> String {
        // Un NAS ne doit pas rester pendu à une connexion morte.
        let mut command = "ssh -o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15".to_owned();
        if let Some(key) = &self.key {
            command.push_str(&format!(" -o IdentitiesOnly=yes -i '{}'", key.display()));
        }
        if let Some(hosts) = &self.known_hosts {
            command.push_str(&format!(
                " -o StrictHostKeyChecking=yes -o UserKnownHostsFile='{}'",
                hosts.display()
            ));
        }
        command
    }
}

enum Push {
    Done,
    /// Un PC a envoyé juste avant.
    Raced,
}

fn network(ssh: &str) -> [(&'static str, &str); 3] {
    [
        ("GIT_SSH_COMMAND", ssh),
        ("GIT_HTTP_LOW_SPEED_LIMIT", "100"),
        ("GIT_HTTP_LOW_SPEED_TIME", "20"),
    ]
}

/// `compte/depot`, tel que GitHub le nomme, quelle que soit l'écriture de l'adresse.
pub fn repository(url: &str) -> Option<String> {
    let url = url.trim().trim_end_matches('/');
    let url = url
        .strip_suffix(".git")
        .unwrap_or(url)
        .to_lowercase()
        .replace('\\', "/");
    if url.is_empty() {
        return None;
    }
    let path = if let Some((_, rest)) = url.split_once("://") {
        rest.split_once('/')?.1
    } else if let Some((host, path)) = url.split_once(':').filter(|(host, _)| host.len() > 1) {
        // `git@github.com:compte/depot`, à ne pas confondre avec `c:/depots/notes`.
        debug_assert!(!host.contains('/'));
        path
    } else {
        &url
    };
    Some(path.trim_matches('/').to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn une_copie_coupee_en_plein_travail_repart() {
        let dir = tempfile::tempdir().unwrap();
        let source = Vault::init(&dir.path().join("pc"), None).unwrap();
        let mirror = Mirror {
            dir: dir.path().join("copie"),
            url: source.root().to_str().unwrap().to_owned(),
            key: None,
            known_hosts: None,
        };
        // Arrêté juste après la création du dossier.
        std::fs::create_dir(&mirror.dir).unwrap();
        Git(&mirror.dir).run(["init", "--quiet"]).unwrap();
        assert!(mirror.update().unwrap());
        for name in ["shallow.lock", "index.lock"] {
            source.save(&crate::Note::new(name, "x")).unwrap();
            source.commit_all("essai").unwrap();
            let lock = std::fs::File::create(mirror.dir.join(".git").join(name)).unwrap();
            assert!(mirror.update().is_err(), "{name}");
            let old = std::time::SystemTime::now() - std::time::Duration::from_secs(600);
            lock.set_modified(old).unwrap();
            drop(lock);
            assert!(mirror.update().unwrap(), "{name}");
        }
    }

    #[test]
    fn meme_depot_sous_toutes_ses_ecritures() {
        for url in [
            "https://github.com/Moi/Notes-Pro",
            "https://github.com/moi/notes-pro.git",
            "https://github.com/moi/notes-pro/",
            "git@github.com:moi/notes-pro.git",
            "ssh://git@github.com/moi/notes-pro.git",
        ] {
            assert_eq!(repository(url).as_deref(), Some("moi/notes-pro"), "{url}");
        }
        assert_eq!(repository("C:\\depots\\n.git").as_deref(), Some("c:/depots/n"));
        assert_eq!(repository(" "), None);
    }
}
