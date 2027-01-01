//! La page qu'ouvre le destinataire d'un partage. Sans JavaScript, et sans rien qui désigne la note ou son auteur.

use std::sync::LazyLock;

use axum::http::HeaderMap;
use axum::http::header::{ACCEPT_LANGUAGE, HOST};
use base64::Engine;
use base64::prelude::BASE64_STANDARD;
use chrono::{DateTime, Datelike, Local, Utc};
use notes_core::html::escape;
use sha2::{Digest, Sha256};

const CSS: &str = concat!(include_str!("../assets/tokens.css"), include_str!("../assets/page.css"));
/// Le symbole de `brand/`, d'une seule couleur : celle du texte. Le même que sur le site (`Mark.svelte`).
const MARK: &str = "<svg viewBox=\"0 0 224 224\" width=\"28\" height=\"28\" fill=\"currentColor\" aria-hidden=\"true\">\
                    <path fill-rule=\"evenodd\" d=\"M0 0H224V224H0ZM24 24V200H112V184L46 118 76 88 112 124V24Z\
                    M112 124 176 60 206 90 112 184Z\"/></svg>";
const PROJECT: &str = "https://github.com/juliencastera/notes-app";

/// Rien ne s'exécute, et seule cette feuille de style s'applique : même une note piégée resterait du texte.
pub static POLICY: LazyLock<String> = LazyLock::new(|| {
    format!(
        "default-src 'none'; style-src 'sha256-{}'; img-src 'self' https: data:; font-src 'self'; form-action 'self'; \
         base-uri 'none'; frame-ancestors 'none'",
        BASE64_STANDARD.encode(Sha256::digest(CSS))
    )
});

/// Celui qui lit : sa langue, et l'adresse par laquelle il est venu.
pub struct Visitor {
    pub english: bool,
    pub secure: bool,
    /// Le serveur montre aussi la page de présentation, à sa racine.
    pub presented: bool,
    origin: Option<String>,
}

impl Visitor {
    pub fn new(headers: &HeaderMap) -> Self {
        let secure = text(headers, "x-forwarded-proto").is_some_and(|scheme| scheme.starts_with("https"));
        // Ce nom finit dans la page : rien d'autre qu'un nom d'hôte.
        let host = text(headers, HOST.as_str()).filter(|host| {
            let allowed = |byte: u8| byte.is_ascii_alphanumeric() || b".-:[]".contains(&byte);
            !host.is_empty() && host.bytes().all(allowed)
        });
        Visitor {
            english: text(headers, ACCEPT_LANGUAGE.as_str()).is_some_and(prefers_english),
            secure,
            presented: false,
            origin: host.map(|host| format!("{}://{host}", if secure { "https" } else { "http" })),
        }
    }

    fn say(&self, fr: &'static str, en: &'static str) -> &'static str {
        if self.english { en } else { fr }
    }
}

fn text<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers.get(name)?.to_str().ok()
}

/// Le français s'il est demandé avant l'anglais, l'anglais pour toute autre langue.
fn prefers_english(accepted: &str) -> bool {
    let mut wanted: Vec<(f32, &str)> = accepted
        .split(',')
        .filter_map(|choice| {
            let (language, quality) = choice.split_once(';').unwrap_or((choice, ""));
            let quality = quality
                .trim()
                .strip_prefix("q=")
                .map_or(Some(1.0), |q| q.parse().ok())?;
            Some((quality, language.trim().get(..2)?))
        })
        .collect();
    wanted.sort_by(|a, b| b.0.total_cmp(&a.0));
    let known = |language: &&str| ["fr", "en"].iter().any(|known| known.eq_ignore_ascii_case(language));
    let first = wanted.iter().map(|(_, language)| *language).find(known);
    !first.is_some_and(|language| language.eq_ignore_ascii_case("fr"))
}

/// Une note prête à être lue.
pub struct Sheet {
    /// `None` : la note n'a pas de titre.
    pub title: Option<String>,
    pub summary: String,
    pub updated: DateTime<Utc>,
    /// En français, puis en anglais.
    pub html: [String; 2],
}

pub enum Notice {
    Missing,
    Expired,
    Starting,
}

pub fn note(visitor: &Visitor, sheet: &Sheet) -> String {
    let untitled = visitor.say("Note sans titre", "Untitled note");
    // Sans titre, le début du texte la désigne mieux.
    let short: String = sheet.summary.chars().take(60).collect();
    let name = match &sheet.title {
        Some(title) => title,
        None if short.is_empty() => untitled,
        None => &short,
    };
    let empty = visitor.say("Cette note est vide pour l’instant.", "This note is empty for now.");
    let summary = if sheet.summary.is_empty() {
        empty
    } else {
        &sheet.summary
    };
    let heading = sheet.title.as_ref().map_or_else(String::new, |title| {
        format!("<h1 lang=\"\" dir=\"auto\">{}</h1>\n", escape(title))
    });
    let updated = sheet.updated.with_timezone(&Local);
    let html = &sheet.html[usize::from(visitor.english)];
    let body = if html.is_empty() {
        format!("<p class=\"missing\">{empty}</p>")
    } else {
        // La langue de la note est inconnue : ne pas la faire lire avec l'accent de la page.
        format!("<article lang=\"\" dir=\"auto\">\n{html}</article>")
    };
    let content = format!(
        "{heading}<p class=\"date\"><time datetime=\"{}\">{}</time></p>\n{body}",
        sheet.updated.format("%Y-%m-%dT%H:%M:%SZ"),
        long_date(visitor, updated),
    );
    page(visitor, &Look::Reading, name, summary, &content)
}

pub fn notice(visitor: &Visitor, notice: &Notice) -> String {
    let (title, text) = match notice {
        Notice::Missing => (
            visitor.say("Ce lien ne mène à aucune note", "This link leads to no note"),
            visitor.say(
                "Le partage a été arrêté, ou l’adresse est incomplète. La personne qui a envoyé ce lien peut en donner un nouveau.",
                "Sharing has been stopped, or the address is incomplete. Whoever sent this link can give you a new one.",
            ),
        ),
        Notice::Expired => (
            visitor.say("Ce lien a expiré", "This link has expired"),
            visitor.say(
                "La note n’est plus partagée. La personne qui a envoyé ce lien peut le prolonger\u{a0}: la même adresse remarchera.",
                "The note is no longer shared. Whoever sent this link can extend it: the same address will work again.",
            ),
        ),
        Notice::Starting => (
            visitor.say("La note arrive", "The note is on its way"),
            visitor.say(
                "Le serveur vient de démarrer et la relit. Il suffit de recharger la page dans quelques secondes.",
                "The server has just started and is reading it again. Reload the page in a few seconds.",
            ),
        ),
    };
    let content = format!("<div class=\"notice\"><h1>{title}</h1>\n<p>{text}</p></div>");
    page(visitor, &Look::Cover, title, text, &content)
}

pub enum Refusal {
    Wrong,
    TooMany,
}

pub fn password(visitor: &Visitor, token: &str, refusal: Option<&Refusal>) -> String {
    let title = visitor.say("Note protégée", "Protected note");
    let text = visitor.say(
        "Il faut un mot de passe pour lire cette note. La personne qui a envoyé le lien le connaît.",
        "This note needs a password. Whoever sent the link knows it.",
    );
    let (error, invalid) = match refusal {
        None => (String::new(), ""),
        Some(refusal) => {
            let text = match refusal {
                Refusal::Wrong => visitor.say("Ce n’est pas le bon mot de passe.", "That is not the right password."),
                Refusal::TooMany => visitor.say(
                    "Trop d’essais. Il faut attendre un quart d’heure avant de recommencer.",
                    "Too many tries. Wait fifteen minutes before trying again.",
                ),
            };
            (
                format!("<p class=\"error\" id=\"erreur\" role=\"alert\">{text}</p>\n"),
                " aria-invalid=\"true\" aria-describedby=\"erreur\"",
            )
        }
    };
    let content = format!(
        "<div class=\"notice\"><h1>{title}</h1>\n<p>{text}</p>\n\
         <form method=\"post\" action=\"/p/{token}\">\n<label for=\"password\">{}</label>\n{error}\
         <input type=\"password\" id=\"password\" name=\"password\" required maxlength=\"200\" autofocus \
         autocomplete=\"current-password\" enterkeyhint=\"go\"{invalid}>\n<button type=\"submit\">{}</button>\n</form></div>",
        visitor.say("Mot de passe", "Password"),
        visitor.say("Lire la note", "Read the note"),
    );
    page(visitor, &Look::Cover, title, text, &content)
}

/// Une note se lit sur une page blanche. Tout le reste tient sur la couverture.
enum Look {
    Reading,
    Cover,
}

fn page(visitor: &Visitor, look: &Look, title: &str, summary: &str, content: &str) -> String {
    let (class, color) = match look {
        Look::Reading => ("reading", "#ffffff"),
        Look::Cover => ("cover", "#ff6b1f"),
    };
    let (title, summary) = (escape(title), escape(summary));
    let image = visitor.origin.as_ref().map_or_else(String::new, |origin| {
        format!("<meta property=\"og:image\" content=\"{origin}/icon.png\">\n")
    });
    format!(
        "<!doctype html>
<html lang=\"{language}\">
<head>
<meta charset=\"utf-8\">
<meta name=\"viewport\" content=\"width=device-width, initial-scale=1, viewport-fit=cover\">
<title>{title} · Notes</title>
<meta name=\"description\" content=\"{summary}\">
<meta name=\"robots\" content=\"noindex, nofollow, noarchive\">
<meta name=\"color-scheme\" content=\"light dark\">
<meta name=\"theme-color\" content=\"{color}\" media=\"(prefers-color-scheme: light)\">
<meta name=\"theme-color\" content=\"#0c1e22\" media=\"(prefers-color-scheme: dark)\">
<meta property=\"og:type\" content=\"article\">
<meta property=\"og:site_name\" content=\"Notes\">
<meta property=\"og:title\" content=\"{title}\">
<meta property=\"og:description\" content=\"{summary}\">
{image}<meta name=\"twitter:card\" content=\"summary\">
<link rel=\"preload\" href=\"/fonts/radio-canada-big.woff2\" as=\"font\" type=\"font/woff2\" crossorigin>
<link rel=\"icon\" href=\"/icon.svg\" type=\"image/svg+xml\">
<link rel=\"apple-touch-icon\" href=\"/icon.png\">
<style>{CSS}</style>
</head>
<body class=\"{class}\">
<main>
{content}
</main>
<footer>
{MARK}
<p>{made} <a href=\"{home}\" rel=\"noopener\">{discover}</a></p>
</footer>
</body>
</html>
",
        language = visitor.say("fr", "en"),
        home = if visitor.presented { "/" } else { PROJECT },
        made = match look {
            Look::Reading => visitor.say(
                "Écrit avec Notes, qui réunit les todos de toutes tes notes dans une seule liste.",
                "Written with Notes, which gathers the todos from all your notes in one list.",
            ),
            // Ici, aucune note à l'écran.
            Look::Cover => visitor.say(
                "Notes, l’application de bureau qui réunit les todos de toutes tes notes dans une seule liste.",
                "Notes, the desktop app that gathers the todos from all your notes in one list.",
            ),
        },
        discover = visitor.say("Découvrir Notes", "Discover Notes"),
    )
}

fn long_date(visitor: &Visitor, date: DateTime<Local>) -> String {
    const FR: [&str; 12] = [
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
    const EN: [&str; 12] = [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ];
    let (day, month, year) = (date.day(), date.month0() as usize, date.year());
    if visitor.english {
        format!("Updated {} {day}, {year}", EN[month])
    } else {
        let first = if day == 1 { "er" } else { "" };
        format!("Mise à jour le {day}{first} {} {year}", FR[month])
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_langue_du_visiteur() {
        for (accepted, english) in [
            ("fr-FR,fr;q=0.9,en;q=0.8", false),
            ("en-US,en;q=0.9,fr;q=0.8", true),
            ("de-DE,de;q=0.9", true),
            ("de,fr;q=0.5,en;q=0.3", false),
            ("en;q=0.2, FR;q=0.7", false),
            ("é", true),
        ] {
            let mut headers = HeaderMap::new();
            headers.insert(
                ACCEPT_LANGUAGE,
                accepted.parse().unwrap_or_else(|_| "x".parse().unwrap()),
            );
            assert_eq!(Visitor::new(&headers).english, english, "{accepted}");
        }
        // Une messagerie qui fabrique un aperçu ne dit rien : la langue de l'app.
        assert!(!Visitor::new(&HeaderMap::new()).english);
    }

    #[test]
    fn un_nom_d_hote_piege_ne_sort_pas() {
        let origin = |host: &'static str| {
            let mut headers = HeaderMap::new();
            headers.insert(HOST, host.parse().unwrap());
            headers.insert("x-forwarded-proto", "https".parse().unwrap());
            Visitor::new(&headers).origin
        };
        assert_eq!(origin("notes.ex.fr").as_deref(), Some("https://notes.ex.fr"));
        assert_eq!(origin("x\"><script>"), None);
    }

    #[test]
    fn le_titre_et_le_resume_sont_du_texte() {
        let visitor = Visitor::new(&HeaderMap::new());
        let sheet = Sheet {
            title: Some("</title><script>alert(1)</script>\"".into()),
            summary: "\"><img src=x onerror=alert(1)>".into(),
            updated: Utc::now(),
            html: ["<p>a</p>".into(), "<p>a</p>".into()],
        };
        let html = note(&visitor, &sheet);
        assert!(!html.contains("<script") && !html.contains("<img src=x"), "{html}");
        let sheet = Sheet {
            title: None,
            summary: String::new(),
            html: Default::default(),
            ..sheet
        };
        let html = note(&visitor, &sheet);
        assert!(
            html.contains("Note sans titre") && html.contains("vide pour l’instant"),
            "{html}"
        );
    }
}
