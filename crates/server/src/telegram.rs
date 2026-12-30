use std::time::Duration;

use reqwest::Client;
use serde::Deserialize;
use serde_json::{Value, json};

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

/// Un appui sur un bouton.
pub struct Click {
    pub id: String,
    pub chat: String,
    pub message: i64,
    pub data: String,
}

#[derive(Deserialize)]
struct Reply {
    ok: bool,
    #[serde(default)]
    result: Value,
    #[serde(default)]
    description: String,
    #[serde(default)]
    parameters: Parameters,
}

#[derive(Default, Deserialize)]
struct Parameters {
    retry_after: Option<u64>,
}

/// Telegram garde la connexion ouverte ce temps-là quand il ne se passe rien.
const LISTEN: Duration = Duration::from_secs(50);
const ANSWER: Duration = Duration::from_secs(20);

impl Bot {
    pub fn new(client: Client, config: &crate::config::Telegram) -> Self {
        Bot {
            client,
            url: format!("{}/bot{}", config.url, config.token),
        }
    }

    /// `html` : seules les balises de Telegram, tout le reste passé par [`escape`].
    pub async fn send(&self, chat: &str, html: &str, keyboard: Option<Value>) -> Result<(), Refusal> {
        let body = text(json!({ "chat_id": chat }), html, keyboard);
        self.call("sendMessage", body, ANSWER).await.map(drop)
    }

    /// Vérifie qu'on a le droit d'écrire ici sans rien envoyer : au plus, le bot paraît « en train d'écrire ».
    pub async fn reach(&self, chat: &str) -> Result<(), Refusal> {
        let body = json!({ "chat_id": chat, "action": "typing" });
        self.call("sendChatAction", body, ANSWER).await.map(drop)
    }

    /// Sans `keyboard`, les boutons disparaissent.
    pub async fn edit(&self, chat: &str, message: i64, html: &str, keyboard: Option<Value>) -> Result<(), Refusal> {
        let body = text(json!({ "chat_id": chat, "message_id": message }), html, keyboard);
        self.call("editMessageText", body, ANSWER).await.map(drop)
    }

    /// `alert` : une fenêtre à fermer, plutôt qu'un bandeau qui passe.
    pub async fn reply(&self, click: &str, text: &str, alert: bool) -> Result<(), Refusal> {
        let body = json!({ "callback_query_id": click, "text": text, "show_alert": alert });
        self.call("answerCallbackQuery", body, ANSWER).await.map(drop)
    }

    /// Attend les prochains appuis, chacun avec son numéro d'ordre. Demander `offset` efface les précédents.
    pub async fn clicks(&self, offset: i64) -> Result<Vec<(i64, Option<Click>)>, Refusal> {
        let body = json!({
            "offset": offset,
            "timeout": LISTEN.as_secs(),
            "allowed_updates": ["callback_query"],
        });
        let updates = self.call("getUpdates", body, LISTEN + ANSWER).await?;
        let updates = updates.as_array().into_iter().flatten();
        Ok(updates
            .filter_map(|update| Some((update["update_id"].as_i64()?, click(&update["callback_query"]))))
            .collect())
    }

    async fn call(&self, method: &str, body: Value, timeout: Duration) -> Result<Value, Refusal> {
        // L'adresse contient le jeton du bot : elle ne doit pas finir dans un message d'erreur.
        let failed = |error: reqwest::Error| Refusal {
            reason: error.without_url().to_string(),
            wait: None,
        };
        let request = self.client.post(format!("{}/{method}", self.url)).timeout(timeout);
        let reply = request.json(&body).send().await.map_err(failed)?;
        let reply: Reply = reply.json().await.map_err(failed)?;
        if reply.ok {
            return Ok(reply.result);
        }
        Err(Refusal {
            reason: reply.description,
            wait: reply.parameters.retry_after.map(Duration::from_secs),
        })
    }
}

fn text(mut body: Value, html: &str, keyboard: Option<Value>) -> Value {
    body["text"] = html.into();
    body["parse_mode"] = "HTML".into();
    body["link_preview_options"] = json!({ "is_disabled": true });
    if let Some(keyboard) = keyboard {
        body["reply_markup"] = keyboard;
    }
    body
}

fn click(query: &Value) -> Option<Click> {
    Some(Click {
        id: query["id"].as_str()?.to_owned(),
        chat: query["message"]["chat"]["id"].as_i64()?.to_string(),
        message: query["message"]["message_id"].as_i64()?,
        data: query["data"].as_str()?.to_owned(),
    })
}

pub fn escape(text: &str) -> String {
    text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}
