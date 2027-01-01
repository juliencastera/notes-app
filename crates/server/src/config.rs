//! Réglages lus dans l'environnement. Les secrets n'existent qu'ici : jamais dans les notes, jamais dans les journaux.

use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

use anyhow::{Context, Result, ensure};
use notes_core::mirror::{Mirror, repository};

pub struct Config {
    pub mirror: Mirror,
    /// `compte/depot`, tel que GitHub l'annonce dans ses webhooks.
    pub repository: String,
    pub data: PathBuf,
    pub listen: SocketAddr,
    pub poll: Duration,
    /// Présenté par les PC pour être prévenus en direct.
    pub api_token: String,
    pub webhook_secret: String,
    pub telegram: Option<Telegram>,
    pub google: Option<Google>,
    /// Le dossier de la page de présentation, s'il faut la montrer.
    pub site: Option<PathBuf>,
}

pub struct Telegram {
    pub token: String,
    pub url: String,
    pub chats: Routes,
}

pub struct Google {
    pub key_file: PathBuf,
    pub url: String,
    pub time_zone: String,
    pub calendars: Routes,
}

/// Où envoyer ce qui vient d'un profil : `NOM` vaut pour tous, `NOM_PRO` pour le seul profil `pro`.
#[derive(Debug, Default)]
pub struct Routes {
    everyone: Option<String>,
    profiles: HashMap<String, String>,
}

impl Routes {
    pub fn to(&self, profile: &str) -> Option<&str> {
        let own = self.profiles.get(&profile.to_uppercase().replace('-', "_"));
        own.or(self.everyone.as_ref()).map(String::as_str)
    }

    /// Chaque destination, une fois.
    pub fn all(&self) -> Vec<&str> {
        let mut all: Vec<_> = self
            .everyone
            .iter()
            .chain(self.profiles.values())
            .map(String::as_str)
            .collect();
        all.sort_unstable();
        all.dedup();
        all
    }
}

impl Config {
    pub fn from_env() -> Result<Self> {
        Self::new(&std::env::vars().collect())
    }

    pub fn new(env: &HashMap<String, String>) -> Result<Self> {
        let get = |name: &str| {
            env.get(name)
                .map(|value| value.trim())
                .filter(|value| !value.is_empty())
        };
        let need = |name: &str| get(name).with_context(|| format!("{name} manque"));
        let secret = |name: &str| -> Result<String> {
            let value = need(name)?;
            ensure!(value.len() >= 32, "{name} est trop court : openssl rand -hex 32");
            Ok(value.to_owned())
        };
        let routes = |name: &str, needs: &str| -> Result<Routes> {
            let prefix = format!("{name}_");
            let profiles = env
                .keys()
                .filter_map(|key| Some((key.strip_prefix(&prefix)?.to_owned(), get(key)?.to_owned())));
            let routes = Routes {
                everyone: get(name).map(str::to_owned),
                profiles: profiles.collect(),
            };
            let used = !routes.all().is_empty();
            ensure!(used || get(needs).is_none(), "{needs} ne sert à rien sans {name}");
            ensure!(!used || get(needs).is_some(), "{name} demande {needs}");
            Ok(routes)
        };
        let chats = routes("TELEGRAM_CHAT_ID", "TELEGRAM_BOT_TOKEN")?;
        let calendars = routes("GOOGLE_CALENDAR_ID", "GOOGLE_KEY_FILE")?;
        let data = PathBuf::from(get("NOTES_DATA").unwrap_or("/data"));
        let url = need("NOTES_REPO")?;
        let site = get("NOTES_SITE").map(PathBuf::from);
        if let Some(site) = &site {
            let page = site.join("index.html");
            ensure!(page.is_file(), "NOTES_SITE : {} manque", page.display());
        }

        Ok(Config {
            repository: repository(url).context("NOTES_REPO est illisible")?,
            mirror: Mirror {
                dir: data.join("notes"),
                url: url.to_owned(),
                key: get("NOTES_DEPLOY_KEY").map(PathBuf::from),
                known_hosts: get("NOTES_KNOWN_HOSTS").map(PathBuf::from),
            },
            data,
            listen: get("NOTES_LISTEN")
                .unwrap_or("0.0.0.0:8080")
                .parse()
                .context("NOTES_LISTEN")?,
            poll: Duration::from_secs(
                get("POLL_SECONDS")
                    .unwrap_or("300")
                    .parse::<u64>()
                    .context("POLL_SECONDS")?
                    .max(5),
            ),
            api_token: secret("NOTES_API_TOKEN")?,
            webhook_secret: secret("GITHUB_WEBHOOK_SECRET")?,
            telegram: get("TELEGRAM_BOT_TOKEN").map(|token| Telegram {
                token: token.to_owned(),
                url: get("TELEGRAM_API_URL").unwrap_or("https://api.telegram.org").to_owned(),
                chats,
            }),
            google: get("GOOGLE_KEY_FILE").map(|path| Google {
                key_file: path.into(),
                url: get("GOOGLE_API_URL").unwrap_or("https://www.googleapis.com").to_owned(),
                time_zone: get("TZ").unwrap_or("Europe/Paris").to_owned(),
                calendars,
            }),
            site,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(changes: &[(&str, &str)]) -> Result<Config> {
        let secret = "x".repeat(64);
        let mut env: HashMap<String, String> = [
            ("NOTES_REPO", "git@github.com:Moi/notes-memory.git"),
            ("NOTES_API_TOKEN", &secret),
            ("GITHUB_WEBHOOK_SECRET", &secret),
        ]
        .into_iter()
        .chain(changes.iter().copied())
        .map(|(name, value)| (name.to_owned(), value.to_owned()))
        .collect();
        env.retain(|_, value| value != "-");
        Config::new(&env)
    }

    #[test]
    fn une_destination_par_profil() {
        let config = config(&[
            ("TELEGRAM_BOT_TOKEN", "t"),
            ("TELEGRAM_CHAT_ID", "1"),
            ("TELEGRAM_CHAT_ID_PRO", "2"),
            ("GOOGLE_KEY_FILE", "k"),
            ("GOOGLE_CALENDAR_ID_GROS_CLIENT", "c"),
        ])
        .unwrap();
        assert_eq!(config.repository, "moi/notes-memory");
        let chats = config.telegram.unwrap().chats;
        assert_eq!((chats.to("perso"), chats.to("pro")), (Some("1"), Some("2")));
        assert_eq!(chats.all(), ["1", "2"]);
        let calendars = config.google.unwrap().calendars;
        assert_eq!((calendars.to("perso"), calendars.to("gros-client")), (None, Some("c")));
    }

    #[test]
    fn refuse_un_reglage_incomplet() {
        assert!(config(&[]).is_ok());
        for change in [
            ("NOTES_REPO", "-"),
            ("NOTES_API_TOKEN", "court"),
            ("GITHUB_WEBHOOK_SECRET", "-"),
            ("TELEGRAM_CHAT_ID", "12"),
            ("TELEGRAM_BOT_TOKEN", "t"),
            ("GOOGLE_CALENDAR_ID_PRO", "a@b"),
            ("GOOGLE_KEY_FILE", "k"),
            ("NOTES_SITE", "nulle-part"),
        ] {
            assert!(config(&[change]).is_err(), "{change:?}");
        }
    }
}
