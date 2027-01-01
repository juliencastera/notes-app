//! Serveur du NAS : prévient les PC qu'il y a du nouveau, envoie les rappels, remplit l'agenda, montre les notes partagées.
//!
//! Il n'écrit dans les notes que pour cocher un todo, quand on appuie sur « Fait » dans Telegram. S'il s'arrête, les PC continuent de se synchroniser entre eux par GitHub.

pub mod buttons;
pub mod calendar;
pub mod config;
pub mod google;
pub mod journal;
pub mod links;
pub mod page;
pub mod picture;
pub mod reminders;
pub mod shares;
pub mod site;
pub mod telegram;
pub mod web;
pub mod worker;

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use anyhow::{Context, Result, anyhow};
use notes_core::mirror::Mirror;
use tokio::net::TcpListener;
use tokio::sync::{Notify, broadcast};

use config::{Config, Routes};
use google::{Google, GoogleCalendar};
use journal::Journal;
use shares::Shares;
use site::Site;
use telegram::Bot;

/// Sans signe de vie de la boucle depuis plus longtemps, le serveur se dit malade.
const STUCK: u64 = 300;

pub struct Server {
    api_token: String,
    webhook_secret: String,
    repository: String,
    /// Une seule opération Git à la fois.
    mirror: Mutex<Mirror>,
    poll: Duration,
    telegram: Option<(Bot, Routes)>,
    google: Option<(Google, Routes)>,
    journal: Journal,
    shares: Shares,
    site: Option<Site>,
    /// Le dépôt a bougé : le relire sans attendre.
    wake: Notify,
    /// La copie a changé sans passer par GitHub : la relire même si elle est à jour.
    dirty: AtomicBool,
    /// Pour les PC à l'écoute.
    news: broadcast::Sender<()>,
    beat: AtomicU64,
}

impl Server {
    pub fn new(config: Config) -> Result<Arc<Self>> {
        std::fs::create_dir_all(&config.data).with_context(|| config.data.display().to_string())?;
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .user_agent("notes-server")
            .build()?;
        let telegram = config
            .telegram
            .map(|telegram| (Bot::new(client.clone(), &telegram), telegram.chats));
        let google = match config.google {
            Some(google) => Some((Google::new(client, &google)?, google.calendars)),
            None => None,
        };
        Ok(Arc::new(Server {
            api_token: config.api_token,
            webhook_secret: config.webhook_secret,
            repository: config.repository,
            mirror: Mutex::new(config.mirror),
            poll: config.poll,
            telegram,
            google,
            journal: Journal::open(&config.data.join("journal.db"))?,
            shares: Shares::open(&config.data.join("shares.db"))?,
            site: config.site.as_deref().map(Site::new),
            wake: Notify::new(),
            dirty: AtomicBool::new(false),
            news: broadcast::channel(16).0,
            beat: AtomicU64::new(uptime()),
        }))
    }

    /// Tourne jusqu'à la fin du processus.
    pub async fn run(self: Arc<Self>, listener: TcpListener) -> Result<()> {
        if self.telegram.is_none() && self.google.is_none() {
            eprintln!("ni Telegram ni agenda : aucun rappel ne partira");
        }
        tokio::select! {
            served = axum::serve(listener, web::router(self.clone())) => Ok(served?),
            never = worker::run(self.clone()) => never,
            never = buttons::run(self.clone()) => never,
        }
    }

    /// Vérifie chaque réglage pour de vrai. `message` : envoie aussi un message d'essai. Rend `false` si l'un échoue.
    pub async fn check(self: Arc<Self>, message: bool) -> bool {
        let mut fine = true;
        let mut report = |what: String, result: Result<String>| match result {
            Ok(detail) => println!("ok     {what} {detail}"),
            Err(error) => {
                fine = false;
                println!("ÉCHEC  {what} : {error:#}");
            }
        };
        let server = self.clone();
        let read = tokio::task::spawn_blocking(move || {
            let mirror = server.mirror();
            mirror.update()?;
            let profiles = mirror.vault()?.map(|vault| vault.profiles()).transpose()?;
            Ok(profiles.unwrap_or_default())
        });
        let profiles = read.await.map_err(Into::into).flatten();
        let listed = profiles.as_ref().map_or_else(|_| Vec::new(), Clone::clone);
        report(
            "dépôt".into(),
            profiles.map(|found| if found.is_empty() { "(vide pour l'instant)" } else { "" }.into()),
        );
        // Les noms des profils servis par une destination.
        let served = |routes: &Routes, target: &str| {
            let names = listed.iter().filter(|profile| routes.to(&profile.slug) == Some(target));
            let names: Vec<_> = names.map(|profile| profile.title.as_str()).collect();
            if listed.is_empty() {
                "profils pas encore connus".into()
            } else if names.is_empty() {
                "aucun profil existant".into()
            } else {
                names.join(", ")
            }
        };
        if let Some((bot, chats)) = &self.telegram {
            for chat in chats.all() {
                let names = served(chats, chat);
                let (tried, detail) = if message {
                    let text = format!("Les rappels arriveront ici ({}).", telegram::escape(&names));
                    (bot.send(chat, &text, None).await, "(message d'essai envoyé)")
                } else {
                    (bot.reach(chat).await, "")
                };
                let tried = tried.map_err(|refusal| anyhow!(refusal.reason));
                report(format!("Telegram, {names}"), tried.map(|()| detail.into()));
            }
        }
        if self.telegram.is_some() {
            let server = self.clone();
            let write = tokio::task::spawn_blocking(move || server.mirror().writable()).await;
            match write.map_err(Into::into).flatten() {
                Ok(()) => println!("ok     bouton « Fait »"),
                // Un choix possible, pas une panne : tout le reste marche sans ce droit.
                Err(error) => println!("note   le bouton « Fait » ne marchera pas : {error:#}"),
            }
        }
        if let Some((google, calendars)) = &self.google {
            for calendar in calendars.all() {
                let access = GoogleCalendar { google, calendar }.check().await;
                report(
                    format!("agenda, {}", served(calendars, calendar)),
                    access.map(|()| String::new()),
                );
            }
        }
        fine
    }

    fn mirror(&self) -> MutexGuard<'_, Mirror> {
        self.mirror.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn announce(&self) {
        // Une erreur signifie seulement qu'aucun PC n'écoute.
        let _ = self.news.send(());
    }

    fn alive(&self) -> bool {
        uptime().saturating_sub(self.beat.load(Ordering::Relaxed)) < STUCK
    }
}

/// Secondes depuis le démarrage, insensibles aux changements d'heure.
fn uptime() -> u64 {
    static START: LazyLock<Instant> = LazyLock::new(Instant::now);
    START.elapsed().as_secs()
}
