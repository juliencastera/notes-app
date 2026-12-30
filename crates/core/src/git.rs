//! Appels au binaire `git` du système : il réutilise les identifiants déjà en place (Credential Manager, clé SSH),
//! l'application n'a donc aucun secret GitHub à stocker.

use std::ffi::OsStr;
use std::path::Path;
use std::process::{Command, Output};

use anyhow::{Context, Result, bail};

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
        let mut command = Command::new("git");
        command
            .current_dir(self.0)
            .args(args)
            .env("LC_ALL", "C")
            .env("GIT_TERMINAL_PROMPT", "0")
            .envs(env.iter().copied());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        command
            .output()
            .context("impossible de lancer git : est-il installé et dans le PATH ?")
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
}

/// Un autre a poussé entre notre fetch et notre push : il suffit de recommencer.
pub fn raced(error: &str) -> bool {
    ["[rejected]", "cannot lock ref", "failed to update ref"]
        .iter()
        .any(|sign| error.contains(sign))
}

pub fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).trim().to_owned()
}
