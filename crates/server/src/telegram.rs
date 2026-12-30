use std::time::Duration;

use reqwest::Client;
use serde::Deserialize;
use serde_json::json;

pub struct Bot {
    client: Client,
    url: String,
}

#[derive(Debug)]
pub struct Refusal {
    pub reason: String,
    /// Délai demandé par Telegram avant le prochain essai.
    pub wait: Option<Duration>,
}

#[derive(Deserialize)]
struct Reply {
    ok: bool,
    #[serde(default)]
    description: String,
    #[serde(default)]
    parameters: Parameters,
}

#[derive(Default, Deserialize)]
struct Parameters {
    retry_after: Option<u64>,
}

impl Bot {
    pub fn new(client: Client, config: &crate::config::Telegram) -> Self {
        Bot {
            client,
            url: format!("{}/bot{}/sendMessage", config.url, config.token),
        }
    }

    /// `html` : seules les balises de Telegram, tout le reste passé par [`escape`].
    pub async fn send(&self, chat: &str, html: &str) -> Result<(), Refusal> {
        let body = json!({
            "chat_id": chat,
            "text": html,
            "parse_mode": "HTML",
            "link_preview_options": { "is_disabled": true },
        });
        // L'adresse contient le jeton du bot : elle ne doit pas finir dans un message d'erreur.
        let failed = |error: reqwest::Error| Refusal {
            reason: error.without_url().to_string(),
            wait: None,
        };
        let reply = self.client.post(&self.url).json(&body).send().await.map_err(failed)?;
        let reply: Reply = reply.json().await.map_err(failed)?;
        if reply.ok {
            return Ok(());
        }
        Err(Refusal {
            reason: reply.description,
            wait: reply.parameters.retry_after.map(Duration::from_secs),
        })
    }
}

pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}
