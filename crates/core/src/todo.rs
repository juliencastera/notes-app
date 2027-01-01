//! Todos : cases à cocher GFM, enrichies de jetons `due:`, `remind:`, `every:`, `done:`, `p:` et `#tag` en texte simple.

use crate::tr;
use anyhow::{Result, bail, ensure};
use chrono::{Days, Duration, Months, NaiveDate, NaiveDateTime, NaiveTime};
use pulldown_cmark::{Event, Options, Parser};

#[derive(Debug, Clone, PartialEq)]
pub struct Todo {
    /// Ligne dans le corps de la note, à partir de 1.
    pub line: usize,
    pub done: bool,
    pub text: String,
    /// 1 (haute) à 3 (basse).
    pub priority: Option<u8>,
    /// `AAAA-MM-JJ` ou `AAAA-MM-JJTHH:MM`, heure locale.
    pub due: Option<String>,
    /// `AAAA-MM-JJTHH:MM`, déjà résolu si le rappel était relatif à l'échéance.
    pub remind_at: Option<String>,
    /// `day`, `week` ou `month` : une fois coché, le suivant s'écrit au-dessus.
    pub every: Option<String>,
    /// Quand il a été coché. Absent s'il l'a été par une version qui ne le notait pas.
    pub done_at: Option<String>,
    pub tags: Vec<String>,
}

const MINUTE: &str = "%Y-%m-%dT%H:%M";

pub fn extract(body: &str) -> Vec<Todo> {
    // Un vrai parseur Markdown plutôt qu'une regex : une case dans un bloc de code n'est pas un todo.
    Parser::new_ext(body, Options::ENABLE_TASKLISTS)
        .into_offset_iter()
        .filter_map(|(event, range)| match event {
            Event::TaskListMarker(done) => {
                let text = body[range.end..].lines().next().unwrap_or("");
                let line = body[..range.start].matches('\n').count() + 1;
                Some(parse_line(line, done, text))
            }
            _ => None,
        })
        .collect()
}

fn parse_line(line: usize, done: bool, source: &str) -> Todo {
    let mut words = Vec::new();
    let (mut priority, mut due, mut remind, mut tags) = (None, None, None, Vec::new());
    let (mut every, mut done_at) = (None, None);
    for word in source.split_whitespace() {
        // Un jeton mal formé reste dans le texte : l'utilisateur voit que sa date n'a pas été comprise.
        if let Some(value) = word.strip_prefix("p:").and_then(parse_priority) {
            priority = Some(value);
        } else if let Some(value) = word.strip_prefix("due:").and_then(parse_moment) {
            due = Some(value);
        } else if let Some(value) = word.strip_prefix("remind:").and_then(parse_remind) {
            remind = Some((word, value));
        } else if let Some(value) = word
            .strip_prefix("every:")
            .filter(|value| Every::parse(value).is_some())
        {
            every = Some((word, value));
        } else if let Some(value) = word.strip_prefix("done:").and_then(parse_moment) {
            done_at = Some(value);
        } else if let Some(tag) = word.strip_prefix('#').filter(|t| !t.is_empty()) {
            tags.push(tag.to_owned());
        } else {
            words.push(word);
        }
    }

    let remind_at = match remind {
        Some((_, Remind::At(moment))) => Some(moment.at()),
        Some((word, Remind::Before(delta))) => {
            let at = due.as_ref().map(|due| due.at() - delta);
            if at.is_none() {
                words.push(word); // rappel relatif sans échéance : rien à quoi le rattacher
            }
            at
        }
        None => None,
    };
    if let Some((word, _)) = every.filter(|_| due.is_none()) {
        words.push(word); // rien à répéter sans échéance
        every = None;
    }

    Todo {
        line,
        done,
        text: words.join(" "),
        priority,
        due: due.map(|due| due.to_string()),
        remind_at: remind_at.map(|at| at.format(MINUTE).to_string()),
        every: every.map(|(_, value)| value.to_owned()),
        done_at: done_at.map(|at| at.to_string()),
        tags,
    }
}

#[derive(Clone, Copy)]
enum Every {
    Day,
    Week,
    Month,
}

impl Every {
    fn parse(value: &str) -> Option<Self> {
        match value {
            "day" => Some(Every::Day),
            "week" => Some(Every::Week),
            "month" => Some(Every::Month),
            _ => None,
        }
    }

    /// La première échéance après aujourd'hui : cochée en retard, une tâche quotidienne ne rattrape pas les jours manqués.
    fn next(self, due: NaiveDate, today: NaiveDate) -> Option<NaiveDate> {
        for count in 1.. {
            let date = match self {
                Every::Day => due.checked_add_days(Days::new(count))?,
                Every::Week => due.checked_add_days(Days::new(7 * count))?,
                Every::Month => due.checked_add_months(Months::new(count as u32))?,
            };
            if date > today {
                return Some(date);
            }
        }
        None
    }
}

/// Ce qui suit la case d'un todo coché à `now`, et celui qui le suivra s'il se répète.
/// Même règle dans app/src/lib/ticking.ts.
pub(crate) fn complete(source: &str, now: NaiveDateTime) -> (String, Option<String>) {
    let todo = parse_line(0, true, source);
    if todo.done_at.is_some() {
        return (source.to_owned(), None);
    }
    let next = following(source, &todo, now);
    let mut done = match &next {
        // La répétition passe au suivant : recocher celui-ci n'en crée pas un second.
        Some(_) => rewrite(source, |word| is_named(word, &["every:"]).then(String::new)),
        None => source.trim_end().to_owned(),
    };
    done.push_str(&format!(" done:{}", now.format(MINUTE)));
    (done, next)
}

fn following(source: &str, todo: &Todo, now: NaiveDateTime) -> Option<String> {
    let every = Every::parse(todo.every.as_deref()?)?;
    let due = parse_moment(todo.due.as_deref()?)?;
    let next = Moment(every.next(due.0, now.date())?, due.1);
    let shift = next.at() - due.at();
    Some(rewrite(source, |word| {
        if word.strip_prefix("due:").and_then(parse_moment).is_some() {
            return Some(format!("due:{next}"));
        }
        match word.strip_prefix("remind:").and_then(parse_remind) {
            Some(Remind::At(at)) => Some(format!("remind:{}", (at.at() + shift).format(MINUTE))),
            _ => None,
        }
    }))
}

/// Ce qui suit la case d'un todo décoché. `above` : le todo encore ouvert écrit juste au-dessus. S'il est né en cochant
/// celui-ci, la répétition revient ici et le second résultat est vrai : il est à retirer.
pub(crate) fn reopen(source: &str, above: Option<&str>) -> (String, bool) {
    let done_at = parse_line(0, true, source).done_at;
    let open = rewrite(source, |word| is_named(word, &["done:"]).then(String::new));
    let born = || {
        let above = above?;
        let written = parse_line(0, false, above);
        let again = format!("{open} every:{}", written.every.as_ref()?);
        let (_, next) = complete(&again, parse_moment(done_at.as_deref()?)?.at());
        (parse_line(0, false, &next?) == written).then_some(again)
    };
    match born() {
        Some(again) => (again, true),
        None => (open, false),
    }
}

/// Reporte l'échéance au jour `to`, à la même heure. Un rappel qui serait déjà passé disparaît : il sonnerait aussitôt.
pub(crate) fn postpone(source: &str, to: NaiveDate, now: NaiveDateTime) -> Result<String> {
    let todo = parse_line(0, false, source);
    let Some(due) = todo.due.as_deref().and_then(parse_moment) else {
        bail!(tr!("ce todo n'a pas d'échéance", "this todo has no due date"));
    };
    let shift = Moment(to, due.1).at() - due.at();
    // Aujourd'hui, à une heure déjà passée : il reste la journée.
    let next = Moment(to, due.1.filter(|time| to.and_time(*time) > now));
    let moved = rewrite(source, |word| {
        if word.strip_prefix("due:").and_then(parse_moment).is_some() {
            return Some(format!("due:{next}"));
        }
        match word.strip_prefix("remind:").and_then(parse_remind) {
            Some(Remind::At(at)) => Some(format!("remind:{}", (at.at() + shift).format(MINUTE))),
            _ => None,
        }
    });
    let remind_at = parse_line(0, false, &moved).remind_at;
    let passed = remind_at
        .and_then(|at| parse_moment(&at))
        .is_some_and(|at| at.at() <= now);
    Ok(if passed {
        rewrite(&moved, |word| is_named(word, &["remind:"]).then(String::new))
    } else {
        moved
    })
}

pub(crate) struct Moment(pub NaiveDate, pub Option<NaiveTime>);

impl Moment {
    /// Une échéance sans heure vaut 9 h pour le calcul des rappels.
    fn at(&self) -> NaiveDateTime {
        self.0
            .and_time(self.1.unwrap_or(NaiveTime::from_hms_opt(9, 0, 0).unwrap()))
    }
}

impl std::fmt::Display for Moment {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.1 {
            Some(_) => write!(f, "{}", self.at().format(MINUTE)),
            None => write!(f, "{}", self.0.format("%Y-%m-%d")),
        }
    }
}

enum Remind {
    At(Moment),
    Before(Duration),
}

/// Vrai pour un jeton de priorité, d'échéance ou de rappel valide.
pub(crate) fn is_token(word: &str) -> bool {
    word.strip_prefix("p:").and_then(parse_priority).is_some()
        || word.strip_prefix("due:").and_then(parse_moment).is_some()
        || word.strip_prefix("remind:").and_then(parse_remind).is_some()
        || word.strip_prefix("every:").and_then(Every::parse).is_some()
        || word.strip_prefix("done:").and_then(parse_moment).is_some()
}

fn is_named(word: &str, names: &[&str]) -> bool {
    names.iter().any(|name| word.starts_with(name)) && is_token(word)
}

/// Remplace les mots pour lesquels `change` rend quelque chose ; vide, le mot part avec l'espace qui le précède.
fn rewrite(source: &str, change: impl Fn(&str) -> Option<String>) -> String {
    let mut line = String::new();
    let mut rest = source;
    while !rest.is_empty() {
        let word = rest.trim_start();
        let gap = rest.len() - word.len();
        let end = gap + word.find(char::is_whitespace).unwrap_or(word.len());
        match change(&rest[gap..end]) {
            None => line.push_str(&rest[..end]),
            Some(new) if new.is_empty() => {}
            Some(new) => {
                line.push_str(&rest[..gap]);
                line.push_str(&new);
            }
        }
        rest = &rest[end..];
    }
    line.truncate(line.trim_end().len());
    line
}

/// Remplace dans `source` les jetons valides de ces noms par `tokens`, mis au bout. Le reste ne bouge pas.
pub(crate) fn retoken(source: &str, names: &[&str], tokens: &[Option<String>]) -> Result<String> {
    let mut line = rewrite(source, |word| is_named(word, names).then(String::new));
    for token in tokens.iter().flatten() {
        ensure!(
            is_token(token),
            tr!("valeur non reconnue : {token}", "unknown value: {token}")
        );
        line.push(' ');
        line.push_str(token);
    }
    Ok(line)
}

fn parse_priority(value: &str) -> Option<u8> {
    value.parse().ok().filter(|p| (1..=3).contains(p))
}

pub(crate) fn parse_moment(value: &str) -> Option<Moment> {
    if let Ok(at) = NaiveDateTime::parse_from_str(value, MINUTE) {
        return Some(Moment(at.date(), Some(at.time())));
    }
    let date = NaiveDate::parse_from_str(value, "%Y-%m-%d").ok()?;
    Some(Moment(date, None))
}

fn parse_remind(value: &str) -> Option<Remind> {
    let Some(delta) = value.strip_prefix('-') else {
        return parse_moment(value).map(Remind::At);
    };
    let unit = delta.chars().last()?;
    let count: u16 = delta.strip_suffix(unit)?.parse().ok()?;
    let count = i64::from(count);
    Some(Remind::Before(match unit {
        'm' => Duration::minutes(count),
        'h' => Duration::hours(count),
        'd' | 'j' => Duration::days(count),
        _ => return None,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jetons_et_rappel_relatif() {
        let todos = extract("Intro\n\n- [ ] Appeler le plombier p:1 due:2027-01-05T09:30 remind:-1h #maison\n");
        assert_eq!(
            todos,
            [Todo {
                line: 3,
                done: false,
                text: "Appeler le plombier".into(),
                priority: Some(1),
                due: Some("2027-01-05T09:30".into()),
                remind_at: Some("2027-01-05T08:30".into()),
                every: None,
                done_at: None,
                tags: vec!["maison".into()],
            }]
        );
    }

    /// Les mêmes cas que dans app/tests/ticking.test.ts.
    #[test]
    fn cocher_puis_decocher() {
        let at = |value: &str| parse_moment(value).unwrap().at();
        for (source, now, done, next) in [
            (" Pain #a", "2027-01-05T10:00", " Pain #a done:2027-01-05T10:00", None),
            // À l'heure, en avance, et avec trois semaines de retard.
            (
                " Point every:week due:2027-01-04T09:30 remind:-1h p:1",
                "2027-01-04T10:00",
                " Point due:2027-01-04T09:30 remind:-1h p:1 done:2027-01-04T10:00",
                Some(" Point every:week due:2027-01-11T09:30 remind:-1h p:1"),
            ),
            (
                " Point due:2027-01-08 every:day",
                "2027-01-04T10:00",
                " Point due:2027-01-08 done:2027-01-04T10:00",
                Some(" Point due:2027-01-09 every:day"),
            ),
            (
                " Point due:2027-01-04 every:week",
                "2027-01-25T10:00",
                " Point due:2027-01-04 done:2027-01-25T10:00",
                Some(" Point due:2027-02-01 every:week"),
            ),
            (
                " Loyer due:2027-01-31 remind:2027-01-30T18:00 every:month",
                "2027-01-31T10:00",
                " Loyer due:2027-01-31 remind:2027-01-30T18:00 done:2027-01-31T10:00",
                Some(" Loyer due:2027-02-28 remind:2027-02-27T18:00 every:month"),
            ),
        ] {
            let (ticked, following) = complete(source, at(now));
            assert_eq!((ticked.as_str(), following.as_deref()), (done, next));
            assert_eq!(complete(&ticked, at("2028-01-01")), (ticked.clone(), None));
            let (open, born) = reopen(&ticked, following.as_deref());
            assert_eq!(born, next.is_some());
            assert_eq!(parse_line(1, false, &open), parse_line(1, false, source));
        }
        // Le suivant a changé depuis, ou n'a rien à voir : il reste.
        let ticked = " Point due:2027-01-04 done:2027-01-04T10:00";
        for above in [None, Some(" Point due:2027-01-12 every:week"), Some(" Autre")] {
            assert_eq!(reopen(ticked, above), (" Point due:2027-01-04".into(), false));
        }
        assert_eq!(extract("- [ ] Sans date every:week")[0].text, "Sans date every:week");
    }

    #[test]
    fn reporter_garde_l_heure_mais_pas_un_rappel_passe() {
        let now = parse_moment("2027-01-05T10:00").unwrap().at();
        let to = |source: &str, day: &str| postpone(source, day.parse().unwrap(), now).unwrap();
        assert_eq!(
            to(" A due:2027-01-02T14:00 remind:-1h #x", "2027-01-05"),
            " A due:2027-01-05T14:00 remind:-1h #x"
        );
        assert_eq!(
            to(" A due:2027-01-02T08:00 remind:-0m", "2027-01-05"),
            " A due:2027-01-05"
        );
        assert_eq!(
            to(" A due:2027-01-02T08:00 remind:-0m", "2027-01-06"),
            " A due:2027-01-06T08:00 remind:-0m"
        );
        assert_eq!(
            to(" A due:2027-01-02 remind:2027-01-01T09:00 every:day", "2027-01-08"),
            " A due:2027-01-08 remind:2027-01-07T09:00 every:day"
        );
        assert!(postpone(" A", now.date(), now).is_err());
    }

    #[test]
    fn date_seule_rappelee_a_neuf_heures() {
        let todos = extract("- [x] Impôts due:2027-05-20 remind:-1d");
        assert_eq!(todos[0].due.as_deref(), Some("2027-05-20"));
        assert_eq!(todos[0].remind_at.as_deref(), Some("2027-05-19T09:00"));
        assert!(todos[0].done);
    }

    #[test]
    fn jeton_invalide_reste_visible_et_code_ignore() {
        let todos = extract("```\n- [ ] exemple\n```\n\n- parent\n  - [ ] vrai due:demain p:9 remind:-1h\n");
        assert_eq!(todos.len(), 1);
        assert_eq!(todos[0].line, 6);
        assert_eq!(todos[0].text, "vrai due:demain p:9 remind:-1h");
    }
}
