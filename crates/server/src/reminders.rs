//! Quels rappels envoyer maintenant, et ce qu'ils disent.

use chrono::{Datelike, Days, Duration, NaiveDate, NaiveDateTime};
use notes_core::index::TodoRow;

use crate::telegram::escape;

/// Au-delà, un rappel manqué n'apprend plus rien. Importer de vieux todos ne doit pas non plus vider dix ans d'échéances
/// dans Telegram.
const TOO_LATE: Duration = Duration::days(3);
/// En deçà, le message n'est pas présenté comme en retard.
const ON_TIME: Duration = Duration::minutes(2);
/// Écriture d'un moment dans les notes et dans le journal.
pub const MINUTE: &str = "%Y-%m-%dT%H:%M";

#[derive(Debug, PartialEq)]
pub enum Due {
    NotYet,
    Now,
    /// Trop ancien : à classer sans l'envoyer.
    Expired,
}

pub fn due(todo: &TodoRow, now: NaiveDateTime) -> Due {
    let Some(at) = todo.remind_at.as_deref().filter(|_| !todo.done).and_then(moment) else {
        return Due::NotYet;
    };
    if at > now {
        Due::NotYet
    } else if now - at > TOO_LATE {
        Due::Expired
    } else {
        Due::Now
    }
}

/// `profile` : son nom, s'il y en a plusieurs. `late` : dire s'il part en retard.
pub fn message(todo: &TodoRow, profile: Option<&str>, late: bool, now: NaiveDateTime) -> String {
    let mut lines = vec![format!("<b>{}</b>", escape(&short(&todo.text, 3000)))];
    let due = todo.due.as_deref().and_then(|due| {
        let at = moment(due);
        let day = at.map(|at| at.date()).or_else(|| due.parse().ok())?;
        Some(format!("Échéance : {}", spoken(day, at, now)))
    });
    lines.extend(due);
    if todo.priority == Some(1) {
        lines.push("Priorité haute".into());
    }
    if let Some(at) = todo
        .remind_at
        .as_deref()
        .and_then(moment)
        .filter(|at| late && now - *at > ON_TIME)
    {
        lines.push(format!("Rappel en retard, prévu {}", spoken(at.date(), Some(at), now)));
    }
    let origin: Vec<String> = profile
        .into_iter()
        .chain([todo.note_title.as_str()])
        .map(|name| escape(&short(name, 200)))
        .collect();
    lines.push(format!("<i>{}</i>", origin.join(" · ")));
    lines.join("\n")
}

/// Telegram refuse plus de 4096 caractères, et un rappel refusé retiendrait tous les suivants.
fn short(text: &str, longest: usize) -> String {
    match text.char_indices().nth(longest) {
        Some((end, _)) => format!("{}…", &text[..end]),
        None => text.to_owned(),
    }
}

/// « demain à 09:30 », « mardi 5 janvier à 09:30 ».
pub fn spoken(day: NaiveDate, at: Option<NaiveDateTime>, now: NaiveDateTime) -> String {
    const DAYS: [&str; 7] = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    const MONTHS: [&str; 12] = [
        "janvier",
        "février",
        "mars",
        "avril",
        "mai",
        "juin",
        "juillet",
        "août",
        "septembre",
        "octobre",
        "novembre",
        "décembre",
    ];
    let today = now.date();
    let name = if day == today {
        "aujourd'hui".into()
    } else if today.checked_add_days(Days::new(1)) == Some(day) {
        "demain".into()
    } else if today.checked_sub_days(Days::new(1)) == Some(day) {
        "hier".into()
    } else {
        let number = if day.day() == 1 {
            "1er".into()
        } else {
            day.day().to_string()
        };
        let year = if day.year() == today.year() {
            String::new()
        } else {
            format!(" {}", day.year())
        };
        let weekday = DAYS[day.weekday().num_days_from_monday() as usize];
        format!("{weekday} {number} {}{year}", MONTHS[day.month0() as usize])
    };
    at.map_or(name.clone(), |at| format!("{name} à {}", at.format("%H:%M")))
}

pub fn moment(value: &str) -> Option<NaiveDateTime> {
    NaiveDateTime::parse_from_str(value, MINUTE).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn todo(due: Option<&str>, remind_at: Option<&str>) -> TodoRow {
        TodoRow {
            note_id: "n".into(),
            note_title: "Maison & <jardin>".into(),
            line: 1,
            done: false,
            text: "Appeler le <plombier>".into(),
            priority: Some(1),
            due: due.map(Into::into),
            every: None,
            done_at: None,
            remind_at: remind_at.map(Into::into),
            tags: vec![],
            profile: "pro".into(),
            notebook: None,
        }
    }

    #[test]
    fn a_l_heure_ni_avant_ni_apres_trois_jours() {
        let now = moment("2027-01-05T09:30").unwrap();
        let at = |value| due(&todo(None, Some(value)), now);
        assert_eq!(at("2027-01-05T09:31"), Due::NotYet);
        assert_eq!(at("2027-01-05T09:30"), Due::Now);
        assert_eq!(at("2027-01-02T09:30"), Due::Now);
        assert_eq!(at("2027-01-02T09:29"), Due::Expired);
        assert_eq!(due(&todo(None, None), now), Due::NotYet);
        let done = TodoRow {
            done: true,
            ..todo(None, Some("2027-01-05T09:00"))
        };
        assert_eq!(due(&done, now), Due::NotYet);
    }

    #[test]
    fn message_lisible_et_sans_html_des_notes() {
        let row = todo(Some("2027-01-06T09:30"), Some("2027-01-05T09:30"));
        assert_eq!(
            message(&row, Some("Pro"), true, moment("2027-01-05T09:30").unwrap()),
            "<b>Appeler le &lt;plombier&gt;</b>\nÉchéance : demain à 09:30\nPriorité haute\n<i>Pro · Maison &amp; &lt;jardin&gt;</i>"
        );
        let late = message(&row, None, true, moment("2027-01-07T08:00").unwrap());
        assert!(
            late.contains("Rappel en retard, prévu mardi 5 janvier à 09:30"),
            "{late}"
        );
        let again = message(&row, None, false, moment("2027-01-07T08:00").unwrap());
        assert!(!again.contains("retard"), "{again}");
        let day = message(
            &todo(Some("2028-03-01"), None),
            None,
            true,
            moment("2027-01-07T08:00").unwrap(),
        );
        assert!(day.contains("Échéance : mercredi 1er mars 2028\n"), "{day}");
    }

    #[test]
    fn un_todo_interminable_tient_dans_un_message() {
        let row = TodoRow {
            text: "é".repeat(9000),
            note_title: "t".repeat(9000),
            ..todo(None, None)
        };
        let text = message(&row, None, true, moment("2027-01-07T08:00").unwrap());
        assert!(text.chars().count() < 4096 && text.contains("é…</b>"));
    }
}
