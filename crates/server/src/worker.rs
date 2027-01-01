//! La boucle du serveur : relit le dépôt, envoie les rappels, tient les agendas.

use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use anyhow::Result;
use chrono::Local;
use notes_core::index::{TodoFilter, TodoRow};
use notes_core::mirror::Mirror;
use serde_json::Value;

use crate::calendar::reconcile;
use crate::google::GoogleCalendar;
use crate::journal::Sent;
use crate::reminders::{self, Due};
use crate::telegram::Refusal;
use crate::{Server, buttons, uptime};

const TICK: Duration = Duration::from_secs(5);
/// Après un échec : 15 s, puis de plus en plus, jusqu'à 5 min.
const FIRST_RETRY: Duration = Duration::from_secs(15);
const LAST_RETRY: Duration = Duration::from_secs(300);
/// Un dépôt illisible depuis plus longtemps se signale : sinon les rappels se tairaient sans que personne ne le sache.
const SILENT: Duration = Duration::from_secs(3600);

/// Espace les essais tant qu'ils échouent.
#[derive(Default)]
struct Backoff {
    until: Option<Instant>,
    delay: Duration,
}

impl Backoff {
    fn ready(&self) -> bool {
        self.until.is_none_or(|until| Instant::now() >= until)
    }
    fn failed(&mut self, wait: Option<Duration>) {
        self.delay = (self.delay * 2).clamp(FIRST_RETRY, LAST_RETRY);
        self.until = Some(Instant::now() + wait.unwrap_or(self.delay));
    }
    fn succeeded(&mut self) {
        *self = Self::default();
    }
}

/// Ce que le serveur retient des notes.
#[derive(Default)]
struct Content {
    todos: Vec<TodoRow>,
    /// Nom de chaque profil, par identifiant.
    profiles: HashMap<String, String>,
}

/// Une attente par conversation : celle qui refuse nos messages ne retarde pas les autres.
type Chats = HashMap<String, Backoff>;

pub async fn run(server: Arc<Server>) -> ! {
    show(server.clone()).await;
    // `None` : pas encore lu. Ne jamais confondre avec « aucun todo », qui viderait l'agenda.
    let mut content: Option<Content> = None;
    let mut next_read = Instant::now();
    let (mut reading, mut filing) = (Backoff::default(), Backoff::default());
    let mut sending = Chats::default();
    let mut failing_since: Option<Instant> = None;
    let (mut warned, mut woken, mut stale) = (false, false, true);

    loop {
        if woken || (Instant::now() >= next_read && reading.ready()) {
            next_read = Instant::now() + server.poll;
            match read(server.clone(), content.is_none()).await {
                Ok(fresh) => {
                    if let Some(fresh) = fresh {
                        // Trouvé sans webhook : les PC ne le savent pas encore.
                        if content.is_some() && !woken {
                            server.announce();
                        }
                        println!("notes lues : {} todos à faire", fresh.todos.len());
                        content = Some(fresh);
                        stale = true;
                    }
                    reading.succeeded();
                    (failing_since, warned) = (None, false);
                }
                Err(error) => {
                    eprintln!("{error:#}");
                    reading.failed(None);
                    next_read = Instant::now();
                    failing_since.get_or_insert_with(Instant::now);
                }
            }
        }

        if let Some(content) = &content
            && let Err(error) = remind(&server, content, &mut sending).await
        {
            eprintln!("journal : {error:#}");
        }
        if !warned && failing_since.is_some_and(|since| since.elapsed() > SILENT) {
            warned = warn(&server, &mut sending).await;
        }

        if let (Some(content), true, true) = (&content, stale, filing.ready()) {
            match file(&server, &content.todos).await {
                Ok(()) => {
                    stale = false;
                    filing.succeeded();
                }
                Err(error) => {
                    eprintln!("agenda : {error:#}");
                    filing.failed(None);
                }
            }
        }

        server.beat.store(uptime(), Ordering::Relaxed);
        woken = tokio::select! {
            () = tokio::time::sleep(TICK) => false,
            () = server.wake.notified() => true,
        };
    }
}

/// Les notes partagées s'ouvrent dès le démarrage, même si GitHub ne répond pas : la copie d'hier vaut mieux que rien.
async fn show(server: Arc<Server>) {
    let shown = tokio::task::spawn_blocking(move || match server.mirror().vault()? {
        Some(vault) => server.shares.refresh(&vault),
        None => Ok(()),
    });
    if let Err(error) = shown.await.map_err(Into::into).flatten() {
        eprintln!("partages : {error:#}");
    }
}

/// Les notes si le dépôt a changé (ou si `always`).
async fn read(server: Arc<Server>, always: bool) -> Result<Option<Content>> {
    tokio::task::spawn_blocking(move || {
        let mirror = server.mirror();
        let dirty = server.dirty.swap(false, Ordering::Relaxed);
        let read = mirror.update().and_then(|changed| {
            if !(changed || always || dirty) {
                return Ok(None);
            }
            load(&server, &mirror).map(Some)
        });
        if read.is_err() {
            server.dirty.fetch_or(dirty, Ordering::Relaxed);
        }
        read
    })
    .await?
}

fn load(server: &Server, mirror: &Mirror) -> Result<Content> {
    let Some(vault) = mirror.vault()? else {
        return Ok(Content::default());
    };
    server.shares.refresh(&vault)?;
    let mut index = notes_core::Index::open(&vault)?;
    for problem in index.refresh(&vault)? {
        eprintln!("note illisible : {problem}");
    }
    let todos = index.todos(&TodoFilter {
        done: Some(false),
        ..TodoFilter::default()
    })?;
    let profiles = vault
        .profiles()?
        .into_iter()
        .map(|profile| (profile.slug, profile.title));
    Ok(Content {
        todos,
        profiles: profiles.collect(),
    })
}

async fn remind(server: &Server, content: &Content, sending: &mut Chats) -> Result<()> {
    let snoozes = server.journal.snoozes()?;
    for todo in &content.todos {
        let now = Local::now().naive_local();
        let Some(at) = &todo.remind_at else {
            continue;
        };
        let until = snoozes.get(&(todo.note_id.clone(), todo.text.clone(), at.clone()));
        let ready = match until.and_then(|until| reminders::moment(until)) {
            Some(until) => until <= now,
            None => reminders::due(todo, now) == Due::Now && !server.journal.handled(&todo.note_id, &todo.text, at)?,
        };
        if !ready {
            continue;
        }
        let Some(chat) = server.telegram.as_ref().and_then(|(_, chats)| chats.to(&todo.profile)) else {
            continue;
        };
        let name = content.profiles.get(&todo.profile).unwrap_or(&todo.profile);
        let name = (content.profiles.len() > 1).then_some(name.as_str());
        // Redemandé pour maintenant, il n'est pas en retard.
        let late = until.is_none();
        let sent = Sent {
            note: todo.note_id.clone(),
            line: todo.line,
            text: todo.text.clone(),
            at: at.clone(),
            html: reminders::message(todo, name, late, now),
        };
        let keyboard = buttons::keyboard(server.journal.keep_sent(&sent)?);
        if send(server, chat, &sent.html, Some(keyboard), sending).await {
            // Après l'envoi : une coupure entre les deux répète un rappel, elle n'en perd jamais.
            server.journal.handle(&todo.note_id, &todo.text, at)?;
            if let Some(until) = until {
                server.journal.wake_up(&sent, Some(until))?;
            }
            println!("rappel de {at} envoyé");
        }
    }
    Ok(())
}

async fn warn(server: &Server, sending: &mut Chats) -> bool {
    let chats = server
        .telegram
        .as_ref()
        .map(|(_, chats)| chats.all())
        .unwrap_or_default();
    let text = "Je n'arrive plus à lire tes notes depuis une heure : des rappels peuvent manquer. \
                Le journal du serveur dit pourquoi.";
    match chats.first() {
        Some(chat) => send(server, chat, text, None, sending).await,
        None => true,
    }
}

/// Rend `true` si le message est parti ; sinon, il sera à renvoyer.
async fn send(server: &Server, chat: &str, html: &str, keyboard: Option<Value>, sending: &mut Chats) -> bool {
    let Some((bot, _)) = &server.telegram else {
        return false;
    };
    let line = sending.entry(chat.to_owned()).or_default();
    if !line.ready() {
        return false;
    }
    match bot.send(chat, html, keyboard).await {
        Ok(()) => {
            line.succeeded();
            true
        }
        Err(Refusal { reason, wait }) => {
            eprintln!("Telegram, conversation {chat} : {reason}");
            line.failed(wait);
            false
        }
    }
}

async fn file(server: &Server, todos: &[TodoRow]) -> Result<()> {
    let Some((google, calendars)) = &server.google else {
        return Ok(());
    };
    let today = Local::now().date_naive();
    let chats = server.telegram.as_ref().map(|(_, chats)| chats);
    // Une seule alerte par rappel : Telegram s'il est réglé pour ce profil, sinon l'agenda.
    let alerts = |todo: &TodoRow| chats.and_then(|chats| chats.to(&todo.profile)).is_none();
    let mut result = Ok(());
    for calendar in calendars.all() {
        let mine: Vec<TodoRow> = todos
            .iter()
            .filter(|todo| calendars.to(&todo.profile) == Some(calendar))
            .cloned()
            .collect();
        let provider = GoogleCalendar { google, calendar };
        let done = reconcile(&provider, &server.journal, calendar, &mine, alerts, today).await;
        result = result.and(done);
    }
    result
}
