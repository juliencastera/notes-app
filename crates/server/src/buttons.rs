//! Les boutons sous chaque rappel : le redemander plus tard, ou cocher le todo.

use std::cell::Cell;
use std::sync::Arc;
use std::sync::atomic::Ordering;
use std::time::Duration;

use anyhow::Result;
use chrono::{Days, Local, NaiveDateTime, NaiveTime, TimeDelta, Timelike};
use notes_core::{Note, todo};
use serde_json::{Value, json};

use crate::Server;
use crate::journal::Sent;
use crate::reminders::{MINUTE, spoken};
use crate::telegram::{Bot, Click, Refusal, escape};

const RETRY: Duration = Duration::from_secs(15);
/// Limite de Telegram pour une réponse à un appui.
const LONGEST: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq)]
enum Action {
    Soon,
    Tomorrow,
    Done,
}

const ACTIONS: [(Action, &str, &str); 3] = [
    (Action::Soon, "15m", "+15 min"),
    (Action::Tomorrow, "demain", "Demain"),
    (Action::Done, "fait", "Fait"),
];

/// `id` : celui du rappel dans le journal. Telegram n'accepte que 64 octets, trop peu pour le todo lui-même.
pub fn keyboard(id: i64) -> Value {
    let row = ACTIONS.map(|(_, name, label)| json!({ "text": label, "callback_data": format!("{name}:{id}") }));
    json!({ "inline_keyboard": [row] })
}

fn parse(data: &str) -> Option<(Action, i64)> {
    let (name, id) = data.split_once(':')?;
    let (action, ..) = ACTIONS.into_iter().find(|(_, known, _)| *known == name)?;
    Some((action, id.parse().ok()?))
}

/// Attend les appuis, à part de la boucle qui envoie les rappels.
pub async fn run(server: Arc<Server>) -> ! {
    let Some((bot, chats)) = &server.telegram else {
        loop {
            std::future::pending::<()>().await;
        }
    };
    let mut offset = 0;
    loop {
        let clicks = match bot.clicks(offset).await {
            Ok(clicks) => clicks,
            Err(refusal) => {
                eprintln!("boutons Telegram : {}", refusal.reason);
                tokio::time::sleep(refusal.wait.unwrap_or(RETRY)).await;
                continue;
            }
        };
        for (update, click) in clicks {
            offset = offset.max(update + 1);
            // Seules les conversations réglées ici ont le droit d'agir.
            if let Some(click) = click.filter(|click| chats.all().contains(&click.chat.as_str())) {
                answer(&server, bot, &click).await;
            }
        }
    }
}

async fn answer(server: &Arc<Server>, bot: &Bot, click: &Click) {
    let known = parse(&click.data).and_then(|(action, id)| Some((action, id, server.journal.sent(id).ok()??)));
    let Some((action, id, sent)) = known else {
        report(bot.reply(&click.id, "Ce rappel est trop ancien.", true).await);
        return;
    };
    let result = act(server, action, &sent).await;
    if let Err(error) = &result {
        eprintln!("bouton : {error:#}");
    }
    // Seul un todo coché n'a plus rien à proposer.
    let keep = (action != Action::Done || result.is_err()).then(|| keyboard(id));
    let failed = result.is_err();
    let outcome = result.unwrap_or_else(|error| format!("Raté : {error:#}"));
    let short: String = outcome.chars().take(LONGEST).collect();
    report(bot.reply(&click.id, &short, failed).await);
    // Écrit aussi dans le message : Telegram oublie une réponse qui a trop tardé.
    let html = format!("{}\n\n{}", sent.html, escape(&outcome));
    report(bot.edit(&click.chat, click.message, &html, keep).await);
}

fn report(result: Result<(), Refusal>) {
    if let Err(refusal) = result {
        eprintln!("boutons Telegram : {}", refusal.reason);
    }
}

async fn act(server: &Arc<Server>, action: Action, sent: &Sent) -> Result<String> {
    let now = Local::now().naive_local();
    if let Some(until) = later(action, now) {
        server.journal.snooze(sent, &until.format(MINUTE).to_string())?;
        return Ok(format!("Nouveau rappel {}.", spoken(until.date(), Some(until), now)));
    }
    let (writer, todo) = (server.clone(), sent.clone());
    let ticked = tokio::task::spawn_blocking(move || {
        let ticked = Cell::new(true);
        writer.mirror().send("notes: todo coché depuis Telegram", |vault| {
            ticked.set(!passed(&vault.load(&todo.note)?, &todo));
            if !ticked.get() {
                return Ok(());
            }
            vault.set_todo(&todo.note, todo.line, &todo.text, true)
        })?;
        anyhow::Ok(ticked.get())
    })
    .await??;
    if !ticked {
        return Ok("Déjà fait : le suivant est prévu.".into());
    }
    server.journal.wake_up(sent, None)?;
    // La copie est déjà à jour : la relecture ne verrait aucun changement.
    server.dirty.store(true, Ordering::Relaxed);
    server.wake.notify_one();
    server.announce();
    Ok("Fait.".into())
}

/// Vrai si ce rappel d'un todo répété a déjà été coché ailleurs : le todo ouvert de même nom est le suivant.
fn passed(note: &Note, sent: &Sent) -> bool {
    let mut open = todo::extract(&note.body)
        .into_iter()
        .filter(|todo| !todo.done && todo.text == sent.text);
    open.clone().any(|todo| todo.every.is_some()) && open.all(|todo| todo.remind_at.as_ref() != Some(&sent.at))
}

/// `None` : l'action n'est pas de remettre à plus tard.
fn later(action: Action, now: NaiveDateTime) -> Option<NaiveDateTime> {
    match action {
        // À la minute suivante : pas avant quinze minutes entières.
        Action::Soon => (now + TimeDelta::seconds(15 * 60 + 59))
            .with_second(0)?
            .with_nanosecond(0),
        Action::Tomorrow => Some(
            now.date()
                .checked_add_days(Days::new(1))?
                .and_time(NaiveTime::from_hms_opt(9, 0, 0)?),
        ),
        Action::Done => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chaque_bouton_se_relit() {
        let sent = keyboard(42);
        let row = sent["inline_keyboard"][0].as_array().unwrap();
        let read: Vec<_> = row
            .iter()
            .map(|button| parse(button["callback_data"].as_str().unwrap()))
            .collect();
        assert_eq!(read, ACTIONS.map(|(action, ..)| Some((action, 42))));
        for wrong in ["", "fait", "fait:", "fait:x", "autre:1"] {
            assert_eq!(parse(wrong), None, "{wrong}");
        }
    }

    #[test]
    fn un_ancien_rappel_ne_coche_pas_le_suivant() {
        let sent = |at: &str| Sent {
            note: String::new(),
            line: 1,
            text: "Point".into(),
            at: at.into(),
            html: String::new(),
        };
        let note = Note::new(
            "n",
            "- [ ] Point due:2027-01-11T09:00 remind:-0m every:week\n- [x] Point due:2027-01-04T09:00\n",
        );
        assert!(passed(&note, &sent("2027-01-04T09:00")));
        assert!(!passed(&note, &sent("2027-01-11T09:00")));
        // Un todo simple, même reporté, se coche toujours.
        let note = Note::new("n", "- [ ] Point due:2027-01-11T09:00 remind:-0m\n");
        assert!(!passed(&note, &sent("2027-01-04T09:00")));
    }

    #[test]
    fn plus_tard() {
        let at = |value: &str| NaiveDateTime::parse_from_str(value, "%Y-%m-%dT%H:%M:%S").unwrap();
        assert_eq!(
            later(Action::Soon, at("2027-01-05T09:30:00")),
            Some(at("2027-01-05T09:45:00"))
        );
        assert_eq!(
            later(Action::Soon, at("2027-01-05T23:50:01")),
            Some(at("2027-01-06T00:06:00"))
        );
        assert_eq!(
            later(Action::Tomorrow, at("2027-01-31T18:00:00")),
            Some(at("2027-02-01T09:00:00"))
        );
        assert_eq!(later(Action::Done, at("2027-01-05T09:30:00")), None);
    }
}
