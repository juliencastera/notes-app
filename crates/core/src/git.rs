//! Appels au binaire `git` du système : il réutilise les identifiants déjà en place (Credential Manager, clé SSH),
//! l'application n'a donc aucun secret GitHub à stocker.

use std::ffi::OsStr;
use std::fs;
use std::io::Write;
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::time::Duration;

use crate::tr;
use anyhow::{Context, Result, bail};

fn absent() -> String {
    tr!(
        "Git est introuvable sur ce PC : installe-le depuis git-scm.com, puis relance Notes",
        "Git can't be found on this computer: install it from git-scm.com, then restart Notes"
    )
}

/// Sous Windows, Git Credential Manager ouvre une fenêtre de connexion ; sous Linux, git n'a rien de tel d'office.
fn unknown() -> String {
    if cfg!(target_os = "linux") {
        tr!(
            "Ce PC n'est pas connecté à GitHub. Dans un terminal, lance « sudo apt install gh », puis « gh auth login » \
             en choisissant HTTPS, puis « gh auth setup-git », et réessaie",
            "This computer isn't connected to GitHub. In a terminal, run “sudo apt install gh”, then “gh auth login” \
             choosing HTTPS, then “gh auth setup-git”, and try again"
        )
    } else {
        tr!(
            "Ce PC n'est pas connecté à GitHub",
            "This computer isn't connected to GitHub"
        )
    }
}

const STALE: Duration = Duration::from_secs(5 * 60);

pub struct Git<'a>(pub &'a Path);

impl Git<'_> {
    pub fn output<S: AsRef<OsStr>>(&self, args: impl IntoIterator<Item = S>) -> Result<Output> {
        self.output_with(args, &[])
    }

    pub fn output_with<S: AsRef<OsStr>>(
        &self,
        args: impl IntoIterator<Item = S>,
        env: &[(&str, &str)],
    ) -> Result<Output> {
        self.command(args)
            .envs(env.iter().copied())
            .output()
            .with_context(absent)
    }

    fn command<S: AsRef<OsStr>>(&self, args: impl IntoIterator<Item = S>) -> Command {
        let mut command = Command::new("git");
        command
            .current_dir(self.0)
            // Réglés pour tous les dépôts du PC, ils bloqueraient nos commits : une signature à déverrouiller, un
            // script qui impose la forme des messages.
            .args(["-c", "commit.gpgSign=false", "-c", "core.hooksPath=/dev/null"])
            .args(args)
            .env("LC_ALL", "C")
            .env("GIT_TERMINAL_PROMPT", "0");
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        command
    }

    /// Lance git en lui donnant `input` sur son entrée, et rend sa réponse.
    pub fn feed<const N: usize>(&self, args: [&str; N], input: Vec<u8>) -> Result<Vec<u8>> {
        let mut child = self
            .command(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .with_context(absent)?;
        // Écrire à part : git répond avant d'avoir tout lu, et attendrait qu'on vide sa sortie.
        let mut stdin = child.stdin.take().context("entrée de git")?;
        let writing = std::thread::spawn(move || stdin.write_all(&input));
        let output = child.wait_with_output()?;
        let written = writing.join().expect("écriture vers git");
        if !output.status.success() {
            bail!("git {} : {}", args[0], stderr(&output));
        }
        written?;
        Ok(output.stdout)
    }

    /// Lance git et échoue si git échoue.
    pub fn run<const N: usize>(&self, args: [&str; N]) -> Result<Vec<u8>> {
        let output = self.output(args)?;
        if !output.status.success() {
            bail!("git {} : {}", args[0], stderr(&output));
        }
        Ok(output.stdout)
    }

    pub fn text<const N: usize>(&self, args: [&str; N]) -> Result<String> {
        Ok(String::from_utf8(self.run(args)?)?.trim().to_owned())
    }

    pub fn ok<const N: usize>(&self, args: [&str; N]) -> Result<bool> {
        Ok(self.output(args)?.status.success())
    }

    /// Une coupure de courant pendant une commande git laisse un verrou qui bloquerait toutes les suivantes.
    pub fn drop_stale_locks(&self) -> Result<()> {
        let git = self.0.join(".git");
        let head = fs::read_to_string(git.join("HEAD"))?;
        let branch = head.trim().strip_prefix("ref: ").map(|branch| format!("{branch}.lock"));
        let names = ["index.lock", "HEAD.lock", "shallow.lock"];
        for name in names.into_iter().chain(branch.as_deref()) {
            let lock = git.join(name);
            let age = fs::metadata(&lock)
                .and_then(|meta| meta.modified())
                .ok()
                .and_then(|time| time.elapsed().ok());
            if age.is_some_and(|age| age > STALE) {
                fs::remove_file(lock)?;
            }
        }
        Ok(())
    }
}

/// Un autre a poussé entre notre fetch et notre push : il suffit de recommencer.
pub fn raced(error: &str) -> bool {
    [
        "[rejected]",
        "cannot lock ref",
        "failed to update ref",
        // Depuis git 2.50.
        "incorrect old value provided",
        "reference already exists",
    ]
    .iter()
    .any(|sign| error.contains(sign))
}

/// Pourquoi un échange avec le dépôt distant a échoué, en clair. Une erreur inconnue garde les mots de git.
pub fn reason(error: &str) -> String {
    let says = |signs: &[&str]| signs.iter().any(|sign| error.contains(sign));
    if says(&["could not read Username"]) {
        unknown()
    } else if says(&["Authentication failed", "Permission denied", "error: 403"]) {
        tr!(
            "GitHub refuse l'accès à ce dépôt",
            "GitHub refuses access to this repository"
        )
    } else if says(&[
        "epository not found",
        "' not found",
        "does not appear to be a git repository",
        "' does not exist",
    ]) {
        tr!(
            "aucun dépôt à cette adresse, ou ton compte GitHub n'y a pas accès",
            "no repository at this address, or your GitHub account can't access it"
        )
    } else if says(&[
        "Could not resolve host",
        "Failed to connect",
        "Could not connect",
        "Connection timed out",
        "Connection was reset",
        "Operation too slow",
    ]) {
        tr!(
            "GitHub ne répond pas, vérifie ta connexion",
            "GitHub isn't responding, check your connection"
        )
    } else {
        let line = error.lines().find_map(|line| line.strip_prefix("fatal: "));
        line.unwrap_or(error).to_owned()
    }
}

pub fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::{reason, unknown};

    #[test]
    fn errors_are_told_in_plain_words() {
        let offline = "fatal: unable to access 'https://github.com/a/b/': Could not resolve host: github.com";
        assert_eq!(reason(offline), "GitHub ne répond pas, vérifie ta connexion");
        let stranger = "fatal: could not read Username for 'https://github.com': terminal prompts disabled";
        assert_eq!(reason(stranger), unknown());
        let refused = "remote: Invalid username or token.\nfatal: Authentication failed for 'https://github.com/a/b/'";
        assert_eq!(reason(refused), "GitHub refuse l'accès à ce dépôt");
        let absent = "remote: Repository not found.\nfatal: repository 'https://github.com/a/b/' not found";
        assert_eq!(
            reason(absent),
            "aucun dépôt à cette adresse, ou ton compte GitHub n'y a pas accès"
        );
        // Un dossier absent : git ne le dit pas pareil sous Linux et sous Windows.
        for missing in [
            "fatal: repository '/tmp/absent' does not exist",
            "fatal: 'C:/absent' does not appear to be a git repository",
        ] {
            assert_eq!(
                reason(missing),
                "aucun dépôt à cette adresse, ou ton compte GitHub n'y a pas accès"
            );
        }
        assert_eq!(reason("hint: x\nfatal: bad object HEAD"), "bad object HEAD");
    }
}
