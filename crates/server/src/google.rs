//! Google Agenda par un compte de service : l'agenda est partagé avec lui, il n'y a ni page de connexion ni jeton à
//! renouveler à la main.

use std::time::{Duration, Instant};

use anyhow::{Context, Result, bail};
use chrono::{Days, TimeDelta, Utc};
use jsonwebtoken::{Algorithm, EncodingKey, Header};
use reqwest::{Client, Method, RequestBuilder, StatusCode};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::calendar::{CalendarProvider, Event};
use crate::config;

/// Accès de ce serveur à Google, commun à tous les agendas.
pub struct Google {
    client: Client,
    url: String,
    time_zone: String,
    account: Account,
    key: EncodingKey,
    token: Mutex<Option<(String, Instant)>>,
}

#[derive(Deserialize)]
struct Account {
    client_email: String,
    private_key: String,
    token_uri: String,
}

pub struct GoogleCalendar<'a> {
    pub google: &'a Google,
    pub calendar: &'a str,
}

impl Google {
    pub fn new(client: Client, config: &config::Google) -> Result<Self> {
        let source = std::fs::read(&config.key_file).with_context(|| config.key_file.display().to_string())?;
        // Sans la cause : elle pourrait citer un bout de la clé.
        let account: Account = serde_json::from_slice(&source)
            .ok()
            .context("GOOGLE_KEY_FILE n'est pas la clé JSON d'un compte de service")?;
        let key = EncodingKey::from_rsa_pem(account.private_key.as_bytes()).context("clé Google illisible")?;
        Ok(Google {
            client,
            url: config.url.clone(),
            time_zone: config.time_zone.clone(),
            account,
            key,
            token: Mutex::new(None),
        })
    }

    async fn token(&self) -> Result<String> {
        let mut known = self.token.lock().await;
        if let Some((token, _)) = known.as_ref().filter(|(_, until)| *until > Instant::now()) {
            return Ok(token.clone());
        }
        #[derive(Deserialize)]
        struct Reply {
            access_token: String,
            expires_in: u64,
        }
        let now = Utc::now().timestamp();
        let claims = json!({
            "iss": self.account.client_email,
            "scope": "https://www.googleapis.com/auth/calendar.events",
            "aud": self.account.token_uri,
            "iat": now,
            "exp": now + 3600,
        });
        let assertion = jsonwebtoken::encode(&Header::new(Algorithm::RS256), &claims, &self.key)?;
        let form = [
            ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
            ("assertion", &assertion),
        ];
        let reply = self.client.post(&self.account.token_uri).form(&form).send().await?;
        if !reply.status().is_success() {
            bail!("Google refuse le compte de service : {}", reason(reply).await);
        }
        let Reply {
            access_token,
            expires_in,
        } = reply.json().await?;
        let until = Instant::now() + Duration::from_secs(expires_in.saturating_sub(60));
        *known = Some((access_token.clone(), until));
        Ok(access_token)
    }

    fn body(&self, event: &Event) -> Value {
        let (start, end) = match event.time {
            Some(time) => {
                let start = event.day.and_time(time);
                let at = |at: chrono::NaiveDateTime| json!({ "dateTime": at.format("%Y-%m-%dT%H:%M:%S").to_string(), "timeZone": self.time_zone });
                (at(start), at(start + TimeDelta::minutes(30)))
            }
            // Google exclut le jour de fin.
            None => (
                json!({ "date": event.day }),
                json!({ "date": event.day + Days::new(1) }),
            ),
        };
        let alerts: Vec<Value> = event
            .alert
            .iter()
            .map(|minutes| json!({ "method": "popup", "minutes": minutes }))
            .collect();
        json!({
            "id": event.id,
            "status": "confirmed",
            "summary": event.title,
            "description": event.description,
            "start": start,
            "end": end,
            "reminders": { "useDefault": false, "overrides": alerts },
        })
    }
}

impl GoogleCalendar<'_> {
    async fn request(&self, method: Method, id: Option<&str>) -> Result<RequestBuilder> {
        let mut url = reqwest::Url::parse(&self.google.url)?;
        url.path_segments_mut()
            .ok()
            .context("GOOGLE_API_URL")?
            .pop_if_empty()
            .extend(["calendar", "v3", "calendars", self.calendar, "events"])
            .extend(id);
        Ok(self
            .google
            .client
            .request(method, url)
            .bearer_auth(self.google.token().await?))
    }

    /// Pour vérifier l'installation : l'agenda existe et accepte nos événements.
    pub async fn check(&self) -> Result<()> {
        let reply = self
            .request(Method::GET, None)
            .await?
            .query(&[("maxResults", "1")])
            .send()
            .await?;
        if !reply.status().is_success() {
            bail!("agenda inaccessible : {}", reason(reply).await);
        }
        let access: Value = reply.json().await?;
        match access["accessRole"].as_str() {
            Some("writer" | "owner") => Ok(()),
            role => bail!(
                "le compte de service n'a que le droit « {} » : partage l'agenda avec {} en autorisant les modifications",
                role.unwrap_or("aucun"),
                self.google.account.client_email
            ),
        }
    }
}

impl CalendarProvider for GoogleCalendar<'_> {
    async fn put(&self, event: &Event) -> Result<()> {
        let body = self.google.body(event);
        let created = self.request(Method::POST, None).await?.json(&body).send().await?;
        // Déjà là, ou supprimé à la main dans l'agenda : Google garde l'identifiant, on remplace.
        let reply = if created.status() == StatusCode::CONFLICT {
            self.request(Method::PUT, Some(&event.id))
                .await?
                .json(&body)
                .send()
                .await?
        } else {
            created
        };
        if !reply.status().is_success() {
            bail!("événement refusé : {}", reason(reply).await);
        }
        Ok(())
    }

    async fn remove(&self, id: &str) -> Result<()> {
        let reply = self.request(Method::DELETE, Some(id)).await?.send().await?;
        let gone = [StatusCode::NOT_FOUND, StatusCode::GONE].contains(&reply.status());
        if !gone && !reply.status().is_success() {
            bail!("événement non retiré : {}", reason(reply).await);
        }
        Ok(())
    }
}

async fn reason(reply: reqwest::Response) -> String {
    let status = reply.status();
    let body: Value = reply.json().await.unwrap_or_default();
    let message = [&body["error"]["message"], &body["error_description"], &body["error"]];
    let message = message
        .iter()
        .find_map(|value| value.as_str())
        .unwrap_or("sans explication");
    format!("{status}, {message}")
}
