//! Copie en lecture seule d'un dépôt de notes, pour le serveur : elle suit GitHub et n'écrit jamais dedans.

use std::path::PathBuf;

use anyhow::{Result, ensure};

use crate::git::{Git, stderr};
use crate::vault::Vault;

pub struct Mirror {
    pub dir: PathBuf,
    pub url: String,
    /// Clé de déploiement de ce dépôt ; GitHub n'accepte pas la même pour deux dépôts.
    pub key: Option<PathBuf>,
    pub known_hosts: Option<PathBuf>,
}

impl Mirror {
    /// Aligne la copie sur GitHub. Rend `true` si quelque chose a changé.
    pub fn update(&self) -> Result<bool> {
        std::fs::create_dir_all(&self.dir)?;
        let git = Git(&self.dir);
        if !self.dir.join(".git").is_dir() {
            git.run(["init", "--quiet"])?;
            git.run(["remote", "add", "origin", &self.url])?;
        } else {
            git.run(["remote", "set-url", "origin", &self.url])?;
        }
        let ssh = self.ssh();
        let fetch = git.output_with(
            ["fetch", "--quiet", "--depth", "1", "origin", "HEAD"],
            &[
                ("GIT_SSH_COMMAND", &ssh),
                ("GIT_HTTP_LOW_SPEED_LIMIT", "100"),
                ("GIT_HTTP_LOW_SPEED_TIME", "20"),
            ],
        )?;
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
