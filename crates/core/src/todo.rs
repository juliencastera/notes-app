//! Todos : cases à cocher GFM, enrichies de jetons `due:`, `remind:`, `p:` et `#tag` en texte simple.

use anyhow::{Result, ensure};
use chrono::{Duration, NaiveDate, NaiveDateTime, NaiveTime};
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
    for word in source.split_whitespace() {
        // Un jeton mal formé reste dans le texte : l'utilisateur voit que sa date n'a pas été comprise.
        if let Some(value) = word.strip_prefix("p:").and_then(parse_priority) {
            priority = Some(value);
        } else if let Some(value) = word.strip_prefix("due:").and_then(parse_moment) {
            due = Some(value);
        } else if let Some(value) = word.strip_prefix("remind:").and_then(parse_remind) {
            remind = Some((word, value));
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

    Todo {
        line,
        done,
        text: words.join(" "),
        priority,
        due: due.map(|due| due.to_string()),
        remind_at: remind_at.map(|at| at.format(MINUTE).to_string()),
        tags,
    }
}

struct Moment(NaiveDate, Option<NaiveTime>);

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
}

/// Remplace dans `source` les jetons valides de ces noms par `tokens`, mis au bout. Le reste ne bouge pas.
pub(crate) fn retoken(source: &str, names: &[&str], tokens: &[Option<String>]) -> Result<String> {
    let mut line = String::new();
    let mut rest = source;
    while !rest.is_empty() {
        let word = rest.trim_start();
        let gap = rest.len() - word.len();
        let end = gap + word.find(char::is_whitespace).unwrap_or(word.len());
        let word = &rest[gap..end];
        if !(names.iter().any(|name| word.starts_with(name)) && is_token(word)) {
            line.push_str(&rest[..end]);
        }
        rest = &rest[end..];
    }
    line.truncate(line.trim_end().len());
    for token in tokens.iter().flatten() {
        ensure!(is_token(token), "valeur non reconnue : {token}");
        line.push(' ');
        line.push_str(token);
    }
    Ok(line)
}

fn parse_priority(value: &str) -> Option<u8> {
    value.parse().ok().filter(|p| (1..=3).contains(p))
}

fn parse_moment(value: &str) -> Option<Moment> {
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
                tags: vec!["maison".into()],
            }]
        );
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
