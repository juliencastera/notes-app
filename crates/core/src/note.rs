//! Format d'une note : frontmatter YAML + corps Markdown. Voir docs/FORMAT.md.

use std::collections::{BTreeMap, BTreeSet};

use crate::tr;
use anyhow::{Context, Result, bail};
use chrono::{DateTime, SubsecRound, Utc};
use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};
use serde::{Deserialize, Serialize};
use serde_yaml_ng::Value;
use ulid::Ulid;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Meta {
    pub id: String,
    pub title: String,
    /// Absent : profil `perso`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub profile: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notebook: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub tags: Vec<String>,
    /// En tête de son carnet et de toutes les notes.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    /// Liste à part : ses cases sans échéance ni rappel ne se mêlent pas aux todos.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub checklist: bool,
    pub created: DateTime<Utc>,
    pub updated: DateTime<Utc>,
    /// Présent uniquement sur une copie de conflit : identifiant de la note d'origine.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub conflict_of: Option<String>,
    /// Dans la corbeille depuis cette date.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub deleted: Option<DateTime<Utc>>,
    /// Clés inconnues, réécrites telles quelles : une vieille version de l'app n'efface pas les champs d'une récente.
    #[serde(flatten)]
    pub extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Note {
    pub meta: Meta,
    /// Octets exacts qui suivent la ligne `---` fermante.
    pub body: String,
}

pub fn now() -> DateTime<Utc> {
    Utc::now().trunc_subsecs(0)
}

impl Note {
    pub fn new(title: &str, body: &str) -> Self {
        let now = now();
        Note {
            meta: Meta {
                id: Ulid::generate().to_string(),
                title: title.to_owned(),
                profile: None,
                notebook: None,
                tags: Vec::new(),
                pinned: false,
                checklist: false,
                created: now,
                updated: now,
                conflict_of: None,
                deleted: None,
                extra: BTreeMap::new(),
            },
            body: format!("\n{}\n", body.trim_end()),
        }
    }

    pub fn parse(source: &str) -> Result<Self> {
        let source = source.strip_prefix('\u{feff}').unwrap_or(source).replace("\r\n", "\n");
        let rest = source.strip_prefix("---\n").with_context(|| {
            tr!(
                "il manque l'en-tête de la note, qui commence par ---",
                "the note's header is missing, it starts with ---"
            )
        })?;
        let (yaml, body) = rest
            .split_once("\n---\n")
            .or_else(|| rest.strip_suffix("\n---").map(|yaml| (yaml, "")))
            .with_context(|| {
                tr!(
                    "l'en-tête de la note n'est pas fermé par ---",
                    "the note's header isn't closed with ---"
                )
            })?;
        let meta: Meta = serde_yaml_ng::from_str(yaml)
            .with_context(|| tr!("en-tête de la note illisible", "unreadable note header"))?;
        // L'identifiant sert à construire un chemin : rien d'autre qu'un ULID canonique n'est accepté.
        match Ulid::from_string(&meta.id) {
            Ok(id) if id.to_string() == meta.id => {}
            _ => bail!(tr!("identifiant invalide : {:?}", "invalid identifier: {:?}", meta.id)),
        }
        Ok(Note {
            meta,
            body: body.to_owned(),
        })
    }

    pub fn render(&self) -> Result<String> {
        let yaml = serde_yaml_ng::to_string(&self.meta)?;
        Ok(format!("---\n{yaml}---\n{}", self.body))
    }

    /// Le même titre et le même texte : ranger une note ne la fait pas remonter dans les listes.
    pub(crate) fn reads_like(&self, other: &Note) -> bool {
        self.body == other.body && self.meta.title == other.meta.title
    }

    /// Première phrase utile, sans balisage, pour les listes.
    pub fn excerpt(&self) -> String {
        self.plain(400).0.chars().take(140).collect()
    }

    /// Le corps comme on le lit, sans balisage. Puis ce qui ne se lit pas mais se cherche : adresses des liens,
    /// HTML et jetons des todos. S'arrête peu après `limit` octets de texte.
    pub fn plain(&self, limit: usize) -> (String, String) {
        let mut text = String::new();
        let mut hidden = String::new();
        for event in Parser::new_ext(
            &self.body,
            Options::ENABLE_TASKLISTS | Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH,
        ) {
            match event {
                Event::Text(part) | Event::Code(part) => text.push_str(&part),
                // Fin d'un bloc seulement : après un lien ou du gras, la phrase continue.
                Event::End(tag) if !is_inline(tag) => text.push(' '),
                Event::SoftBreak | Event::HardBreak => text.push(' '),
                Event::Html(part) | Event::InlineHtml(part) => {
                    hidden.push(' ');
                    hidden.push_str(&part);
                }
                // Les liens vers une note ne portent qu'un identifiant.
                Event::Start(Tag::Link { dest_url, .. }) if dest_url.contains(':') => {
                    hidden.push(' ');
                    hidden.push_str(&dest_url);
                }
                // Une sous-liste commence avant la fin de l'élément qui la contient.
                Event::Start(tag) if !is_inline(tag.to_end()) => text.push(' '),
                _ => {}
            }
            if text.len() > limit {
                break;
            }
        }
        let (tokens, words): (Vec<_>, Vec<_>) = text.split_whitespace().partition(|word| crate::todo::is_token(word));
        hidden.push(' ');
        hidden.push_str(&tokens.join(" "));
        (words.join(" "), hidden.trim().to_owned())
    }

    /// Identifiants des notes vers lesquelles pointe le corps (liens `../AAAA/<ULID>.md`).
    pub fn links(&self) -> BTreeSet<String> {
        Parser::new(&self.body)
            .filter_map(|event| match event {
                Event::Start(Tag::Link { dest_url, .. }) => {
                    let file = dest_url.rsplit('/').next()?.strip_suffix(".md")?;
                    Ulid::from_string(file).ok().map(|id| id.to_string())
                }
                _ => None,
            })
            .collect()
    }
}

/// Fusion à trois voies champ par champ. `None` = vrai conflit : les deux côtés ont changé la même chose.
///
/// `merge_body` reçoit (base, local, distant) et rend `None` si les corps se chevauchent.
pub fn merge(
    base: Option<&Note>,
    ours: &Note,
    theirs: &Note,
    merge_body: impl FnOnce(&str, &str, &str) -> Result<Option<String>>,
) -> Result<Option<Note>> {
    let (b, o, t) = (base.map(|n| &n.meta), &ours.meta, &theirs.meta);

    let (Some(title), Some(profile), Some(notebook), Some(conflict_of)) = (
        pick(b.map(|m| &m.title), &o.title, &t.title),
        pick(b.map(|m| &m.profile), &o.profile, &t.profile),
        pick(b.map(|m| &m.notebook), &o.notebook, &t.notebook),
        pick(b.map(|m| &m.conflict_of), &o.conflict_of, &t.conflict_of),
    ) else {
        return Ok(None);
    };

    let mut extra = BTreeMap::new();
    let keys: BTreeSet<&String> = o.extra.keys().chain(t.extra.keys()).collect();
    for key in keys {
        let base_value = b.map(|m| m.extra.get(key));
        match pick(base_value.as_ref(), &o.extra.get(key), &t.extra.get(key)) {
            Some(Some(value)) => drop(extra.insert(key.clone(), value.clone())),
            Some(None) => {}
            None => return Ok(None),
        }
    }

    let body = if ours.body == theirs.body {
        ours.body.clone()
    } else {
        let base_body = base.map_or("", |n| n.body.as_str());
        match merge_body(base_body, &ours.body, &theirs.body)? {
            Some(body) => body,
            None => return Ok(None),
        }
    };

    Ok(Some(Note {
        meta: Meta {
            id: t.id.clone(),
            title,
            profile,
            notebook,
            tags: merge_tags(b.map_or(&[], |m| &m.tags), &o.tags, &t.tags),
            // Sans ancêtre commun, une seule épingle suffit.
            pinned: pick(b.map(|m| &m.pinned), &o.pinned, &t.pinned).unwrap_or(true),
            // Dans le doute, ses todos se voient.
            checklist: pick(b.map(|m| &m.checklist), &o.checklist, &t.checklist).unwrap_or(false),
            created: o.created.min(t.created),
            updated: o.updated.max(t.updated),
            conflict_of,
            deleted: merge_deleted(b.map(|m| m.deleted), o.deleted, t.deleted),
            extra,
        },
        body,
    }))
}

fn pick<T: PartialEq + Clone>(base: Option<&T>, ours: &T, theirs: &T) -> Option<T> {
    if ours == theirs || base == Some(ours) {
        Some(theirs.clone())
    } else if base == Some(theirs) {
        Some(ours.clone())
    } else {
        None
    }
}

/// Jamais de conflit : supprimée des deux côtés, la dernière date compte ; supprimée ici et restaurée là, elle reste.
fn merge_deleted(
    base: Option<Option<DateTime<Utc>>>,
    ours: Option<DateTime<Utc>>,
    theirs: Option<DateTime<Utc>>,
) -> Option<DateTime<Utc>> {
    pick(base.as_ref(), &ours, &theirs).unwrap_or_else(|| ours.zip(theirs).map(|(ours, theirs)| ours.max(theirs)))
}

/// Un tag ajouté d'un côté reste, un tag retiré d'un côté part : jamais de conflit sur les tags.
fn merge_tags(base: &[String], ours: &[String], theirs: &[String]) -> Vec<String> {
    let mut merged: Vec<String> = theirs
        .iter()
        .filter(|tag| ours.contains(tag) || !base.contains(tag))
        .cloned()
        .collect();
    for tag in ours {
        if !base.contains(tag) && !merged.contains(tag) {
            merged.push(tag.clone());
        }
    }
    merged
}

fn is_inline(tag: TagEnd) -> bool {
    matches!(
        tag,
        TagEnd::Emphasis | TagEnd::Strong | TagEnd::Strikethrough | TagEnd::Link | TagEnd::Image
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn l_exemple_documente_est_valide_et_stable() {
        let source = include_str!("../../../docs/exemple-note.md").replace("\r\n", "\n");
        let note = Note::parse(&source).unwrap();
        assert_eq!(note.meta.notebook.as_deref(), Some("maison"));
        assert_eq!(note.links().len(), 1);
        assert_eq!(note.render().unwrap(), source);
    }

    #[test]
    fn l_extrait_se_lit_comme_une_phrase() {
        let body = "Voir **[le devis](x.md)**.\n\n- [ ] Appeler p:1 due:2027-01-05T09:30 remind:-1h #maison\n";
        assert_eq!(Note::new("Essai", body).excerpt(), "Voir le devis. Appeler #maison");
    }

    #[test]
    fn une_sous_liste_ne_colle_pas_a_la_ligne_du_dessus() {
        let body = "- [ ] payer #maison\n  - [ ] sous-todo\n    1. détail\n- a**b**c\n";
        assert_eq!(Note::new("Essai", body).excerpt(), "payer #maison sous-todo détail abc");
        assert_eq!(Note::new("Essai", "prix ~~20 €~~ 15 €").excerpt(), "prix 20 € 15 €");
    }

    #[test]
    fn ce_qui_ne_se_lit_pas_reste_cherchable() {
        let body = "Le [plan](https://exemple.fr/x) et [Devis](../2026/01J8ZK3V5X7Y9A1B2C3D4E5F6G.md) **urgent**\n\n\
                    - [ ] Payer due:2027-01-05 p:1 #maison\n\n<details>caché</details>\n";
        let (text, hidden) = Note::new("Essai", body).plain(usize::MAX);
        assert_eq!(text, "Le plan et Devis urgent Payer #maison");
        assert_eq!(
            hidden,
            "https://exemple.fr/x <details>caché</details>\n due:2027-01-05 p:1"
        );
    }

    #[test]
    fn les_cles_inconnues_survivent() {
        let mut note = Note::new("t", "corps");
        note.meta.extra.insert("couleur".into(), "bleu".into());
        let reread = Note::parse(&note.render().unwrap()).unwrap();
        assert_eq!(reread, note);
    }

    #[test]
    fn un_identifiant_ne_peut_pas_sortir_du_depot() {
        let source = Note::new("t", "").render().unwrap();
        let id = Note::parse(&source).unwrap().meta.id;
        assert!(Note::parse(&source.replace(&id, "../../evasion")).is_err());
    }

    #[test]
    fn fusion_des_metadonnees() {
        let mut base = Note::new("titre", "corps");
        base.meta.tags = vec!["a".into(), "b".into()];
        let (mut ours, mut theirs) = (base.clone(), base.clone());
        ours.meta.title = "nouveau titre".into();
        ours.meta.tags = vec!["a".into(), "c".into()];
        theirs.meta.notebook = Some("travail".into());
        theirs.meta.tags = vec!["a".into(), "b".into(), "d".into()];
        let never = |_: &str, _: &str, _: &str| -> Result<Option<String>> { unreachable!() };
        let merged = merge(Some(&base), &ours, &theirs, never).unwrap().unwrap();
        assert_eq!(merged.meta.title, "nouveau titre");
        assert_eq!(merged.meta.notebook.as_deref(), Some("travail"));
        assert_eq!(merged.meta.tags, ["a", "d", "c"]);

        // L'épingle ne met jamais deux PC en conflit.
        ours.meta.pinned = true;
        let pinned = |base, ours, theirs| merge(base, ours, theirs, never).unwrap().unwrap().meta.pinned;
        assert!(pinned(Some(&base), &ours, &theirs) && pinned(Some(&base), &theirs, &ours));
        assert!(!pinned(Some(&ours), &ours, &base) && !pinned(Some(&ours), &base, &ours));
        let plain = Note {
            meta: Meta {
                pinned: false,
                ..ours.meta.clone()
            },
            ..ours.clone()
        };
        assert!(pinned(None, &plain, &ours) && !pinned(None, &plain, &plain));

        ours.meta.checklist = true;
        let listed = |base, ours, theirs| merge(base, ours, theirs, never).unwrap().unwrap().meta.checklist;
        assert!(listed(Some(&base), &ours, &theirs) && !listed(Some(&ours), &base, &ours));
        assert!(listed(None, &ours, &ours) && !listed(None, &plain, &ours));

        theirs.meta.title = "autre titre".into();
        assert!(merge(Some(&base), &ours, &theirs, never).unwrap().is_none());
    }
}
