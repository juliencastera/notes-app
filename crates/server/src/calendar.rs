//! Recopie des todos datés dans un agenda, en sens unique : ce qu'on change dans l'agenda ne revient pas dans les notes.

use std::collections::BTreeMap;

use anyhow::Result;
use chrono::{NaiveDate, NaiveDateTime, NaiveTime};
use notes_core::index::TodoRow;
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::journal::Journal;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Event {
    /// Déduit de la note et du texte : rejouer un envoi interrompu ne crée jamais de doublon.
    pub id: String,
    pub title: String,
    pub description: String,
    pub day: NaiveDate,
    /// `None` : toute la journée.
    pub time: Option<NaiveTime>,
    /// Minutes avant l'échéance ; `None` quand c'est Telegram qui prévient.
    pub alert: Option<i64>,
}

/// Un agenda où écrire. Google Agenda en est la première implémentation.
pub trait CalendarProvider {
    /// Crée ou remplace l'événement.
    fn put(&self, event: &Event) -> impl Future<Output = Result<()>> + Send;
    /// Réussit aussi si l'événement n'existe plus.
    fn remove(&self, id: &str) -> impl Future<Output = Result<()>> + Send;
}

/// Aligne l'agenda sur les todos. Rejouable : seul ce qui diffère est envoyé.
pub async fn reconcile(
    provider: &impl CalendarProvider,
    journal: &Journal,
    calendar: &str,
    todos: &[TodoRow],
    alerts: impl Fn(&TodoRow) -> bool,
    today: NaiveDate,
) -> Result<()> {
    let known = journal.events(calendar)?;
    let wanted: BTreeMap<String, Event> = todos
        .iter()
        .filter(|todo| !todo.done)
        .filter_map(|todo| event(todo, alerts(todo)))
        // Une échéance passée reste dans l'agenda, mais on n'y verse pas celles d'avant l'installation.
        .filter(|event| event.day >= today || known.contains_key(&event.id))
        .map(|event| (event.id.clone(), event))
        .collect();
    for (id, event) in &wanted {
        let content = serde_json::to_string(event)?;
        if known.get(id) != Some(&content) {
            provider.put(event).await?;
            journal.keep_event(calendar, id, &content)?;
        }
    }
    for id in known.keys().filter(|id| !wanted.contains_key(*id)) {
        provider.remove(id).await?;
        journal.drop_event(calendar, id)?;
    }
    Ok(())
}

fn event(todo: &TodoRow, alerts: bool) -> Option<Event> {
    let due = todo.due.as_deref()?;
    let at = NaiveDateTime::parse_from_str(due, "%Y-%m-%dT%H:%M").ok();
    let day = at.map(|at| at.date()).or_else(|| due.parse().ok())?;
    let remind = todo
        .remind_at
        .as_deref()
        .and_then(|value| NaiveDateTime::parse_from_str(value, "%Y-%m-%dT%H:%M").ok());
    let start = at.unwrap_or_else(|| day.and_time(NaiveTime::MIN));
    Some(Event {
        id: Sha256::digest(format!("{}\0{}", todo.note_id, todo.text))[..20]
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect(),
        title: todo.text.clone(),
        description: todo.note_title.clone(),
        day,
        time: at.map(|at| at.time()),
        // Google n'accepte ni alerte après le début, ni plus de quatre semaines avant.
        alert: remind
            .filter(|_| alerts)
            .map(|remind| (start - remind).num_minutes().clamp(0, 40_320)),
    })
}

#[cfg(test)]
mod tests {
    use std::sync::Mutex;

    use anyhow::bail;

    use super::*;

    #[derive(Default)]
    struct Fake {
        calls: Mutex<Vec<String>>,
        down: bool,
    }

    impl Fake {
        fn call(&self, call: String) -> Result<()> {
            if self.down {
                bail!("hors ligne");
            }
            self.calls.lock().unwrap().push(call);
            Ok(())
        }
        fn calls(&self) -> Vec<String> {
            std::mem::take(&mut self.calls.lock().unwrap())
        }
    }

    impl CalendarProvider for Fake {
        async fn put(&self, event: &Event) -> Result<()> {
            self.call(format!("+{} {} {:?}", event.title, event.day, event.alert))
        }
        async fn remove(&self, _: &str) -> Result<()> {
            self.call("-".into())
        }
    }

    fn todo(text: &str, due: Option<&str>) -> TodoRow {
        TodoRow {
            note_id: "n".into(),
            note_title: "Note".into(),
            line: 1,
            done: false,
            text: text.into(),
            priority: None,
            due: due.map(Into::into),
            every: None,
            done_at: None,
            remind_at: Some("2027-01-05T08:30".into()),
            tags: vec![],
            profile: "perso".into(),
            notebook: None,
        }
    }

    #[tokio::test]
    async fn n_envoie_que_les_differences() {
        let dir = tempfile::tempdir().unwrap();
        let journal = Journal::open(&dir.path().join("j.db")).unwrap();
        let (calendar, today) = (Fake::default(), "2027-01-01".parse().unwrap());
        let align = async |todos: &[TodoRow], alerts| {
            reconcile(&calendar, &journal, "p", todos, |_| alerts, today)
                .await
                .unwrap();
            calendar.calls()
        };
        let a = todo("a", Some("2027-01-05T09:30"));
        let old = todo("vieux", Some("2020-01-05"));
        assert_eq!(
            align(&[a.clone(), todo("b", None), old], true).await,
            ["+a 2027-01-05 Some(60)"]
        );
        assert!(
            align(std::slice::from_ref(&a), true).await.is_empty(),
            "rien n'a changé"
        );
        let moved = TodoRow {
            due: Some("2027-01-06".into()),
            line: 9,
            ..a.clone()
        };
        assert_eq!(align(std::slice::from_ref(&moved), false).await, ["+a 2027-01-06 None"]);
        // Un autre agenda ne voit pas ces événements.
        reconcile(&calendar, &journal, "autre", &[], |_| false, today)
            .await
            .unwrap();
        assert!(calendar.calls().is_empty());

        let down = Fake {
            down: true,
            ..Fake::default()
        };
        let ticked = [TodoRow { done: true, ..moved }];
        assert!(
            reconcile(&down, &journal, "p", &ticked, |_| false, today)
                .await
                .is_err()
        );
        assert_eq!(align(&ticked, false).await, ["-"], "l'échec est rejoué");
        assert!(align(&ticked, false).await.is_empty());
    }
}
