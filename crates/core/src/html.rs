//! Le texte d'une note en HTML, pour sa page partagée.
//!
//! Le destinataire voit ce que montre l'éditeur, moins ce qui ne regarde que l'auteur. Rien de ce qu'écrit la note ne
//! devient une balise : tout passe par `escape`, et seuls les liens vers le web restent des liens.

use std::collections::BTreeSet;
use std::fmt::Write;

use chrono::{Datelike, NaiveDate};
use pulldown_cmark::{Alignment, CodeBlockKind, Event, Options, Parser, Tag, TagEnd, TextMergeStream};

use crate::todo::{is_token, parse_moment};

/// Une image du coffre, telle que la page peut la demander.
pub struct Picture {
    pub address: String,
    pub size: Option<(u32, u32)>,
}

/// `picture` reçoit un chemin du coffre (`assets/3f/3fa9….png`) et rend `None` si l'image n'est pas là.
pub fn html(body: &str, english: bool, today: NaiveDate, picture: impl Fn(&str) -> Option<Picture>) -> String {
    let events: Vec<Event> = events(body).collect();
    // Le titre de la note est le seul de premier niveau : les siens suivent, sans sauter de niveau.
    let levels = events.iter().filter_map(|event| match event {
        Event::Start(Tag::Heading { level, .. }) => Some(*level as u8),
        _ => None,
    });
    let mut writer = Writer {
        top: levels.min().unwrap_or(1),
        out: String::with_capacity(body.len() * 2),
        english,
        today,
        picture,
        links: Vec::new(),
        aligns: Vec::new(),
        column: 0,
        head: false,
        code: false,
        raw: None,
        todo: false,
        pictures: 0,
    };
    let mut rest = events.as_slice();
    while let Some((event, after)) = rest.split_first() {
        rest = writer.event(event, after);
    }
    writer.out
}

/// Les images du coffre que montre ce texte : les seuls fichiers que sa page a le droit de donner.
pub fn pictures(body: &str) -> BTreeSet<String> {
    events(body)
        .filter_map(|event| match event {
            Event::Start(Tag::Image { dest_url, .. }) => asset(&dest_url).map(str::to_owned),
            _ => None,
        })
        .collect()
}

pub fn escape(text: &str) -> String {
    let mut safe = String::with_capacity(text.len());
    for letter in text.chars() {
        match letter {
            '&' => safe.push_str("&amp;"),
            '<' => safe.push_str("&lt;"),
            '>' => safe.push_str("&gt;"),
            '"' => safe.push_str("&quot;"),
            '\'' => safe.push_str("&#39;"),
            _ => safe.push(letter),
        }
    }
    safe
}

fn events(body: &str) -> impl Iterator<Item = Event<'_>> {
    let options = Options::ENABLE_TASKLISTS | Options::ENABLE_TABLES | Options::ENABLE_STRIKETHROUGH;
    TextMergeStream::new(Parser::new_ext(body, options))
}

/// `../../assets/3f/3fa9….png` → `assets/3f/3fa9….png`. Exactement la forme qu'écrit `Vault::add_asset`, et rien d'autre :
/// ce chemin sera ouvert sur le disque.
fn asset(address: &str) -> Option<&str> {
    let path = address.strip_prefix("../../")?;
    let (folder, file) = path.strip_prefix("assets/")?.split_once('/')?;
    let (hash, extension) = file.split_once('.')?;
    let hex = |text: &str| text.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b));
    let known = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg"];
    (hash.len() == 64 && hex(hash) && folder == &hash[..2] && known.contains(&extension)).then_some(path)
}

fn is_web(address: &str) -> bool {
    let start = |prefix: &str| {
        address
            .get(..prefix.len())
            .is_some_and(|start| start.eq_ignore_ascii_case(prefix))
    };
    start("https://") || start("http://") || start("mailto:")
}

struct Writer<P> {
    out: String,
    english: bool,
    today: NaiveDate,
    picture: P,
    /// Le plus haut niveau de titre que la note emploie.
    top: u8,
    /// Liens ouverts ; `false` : vers une autre note ou un fichier, il n'en reste que le texte.
    links: Vec<bool>,
    aligns: Vec<Alignment>,
    column: usize,
    head: bool,
    code: bool,
    /// HTML écrit dans la note, réuni avant d'être montré comme du texte.
    raw: Option<String>,
    /// Dans le texte d'un todo, où les jetons comptent.
    todo: bool,
    pictures: usize,
}

impl<P: Fn(&str) -> Option<Picture>> Writer<P> {
    fn say(&self, fr: &'static str, en: &'static str) -> &'static str {
        if self.english { en } else { fr }
    }

    fn level(&self, level: u8) -> u8 {
        (level - self.top + 2).min(6)
    }

    /// Rend ce qui reste à écrire : une image emporte sa légende.
    fn event<'e, 'a>(&mut self, event: &Event<'a>, after: &'e [Event<'a>]) -> &'e [Event<'a>] {
        match event {
            Event::Start(Tag::Image { dest_url, .. }) => return self.image(dest_url, after),
            Event::Start(tag) => self.start(tag, after),
            Event::End(tag) => self.end(*tag),
            Event::Text(text) => self.text(text),
            Event::Code(code) => {
                let _ = write!(self.out, "<code>{}</code>", escape(code));
            }
            Event::Html(html) => match &mut self.raw {
                Some(raw) => raw.push_str(html),
                None => self.out.push_str(&escape(html)),
            },
            Event::InlineHtml(html) => {
                let tag = html.trim_matches(['<', '>', '/', ' ']);
                if tag.eq_ignore_ascii_case("br") {
                    self.out.push_str("<br>");
                } else if !html.starts_with("<!--") {
                    self.out.push_str(&escape(html));
                }
            }
            // L'éditeur garde les retours à la ligne.
            Event::SoftBreak | Event::HardBreak => self.out.push_str("<br>\n"),
            Event::Rule => self.out.push_str("<hr>\n"),
            Event::TaskListMarker(done) => {
                let label = if *done {
                    self.say("Fait", "Done")
                } else {
                    self.say("À faire", "To do")
                };
                let checked = if *done { " checked" } else { "" };
                let _ = write!(
                    self.out,
                    "<input type=\"checkbox\" disabled{checked} aria-label=\"{label}\"><span>"
                );
                self.todo = true;
            }
            // Jamais demandés au lecteur de Markdown.
            Event::InlineMath(text) | Event::DisplayMath(text) | Event::FootnoteReference(text) => {
                self.out.push_str(&escape(text));
            }
        }
        after
    }

    /// Le texte du todo s'arrête au premier bloc qui suit.
    fn leave_todo(&mut self) {
        if std::mem::take(&mut self.todo) {
            self.out.push_str("</span>");
        }
    }

    fn start(&mut self, tag: &Tag, after: &[Event]) {
        match tag {
            Tag::Emphasis => return self.out.push_str("<em>"),
            Tag::Strong => return self.out.push_str("<strong>"),
            Tag::Strikethrough => return self.out.push_str("<s>"),
            Tag::Link { dest_url, .. } => {
                let web = is_web(dest_url);
                if web {
                    self.open_link(dest_url);
                }
                return self.links.push(web);
            }
            _ => self.leave_todo(),
        }
        match tag {
            Tag::Paragraph => self.out.push_str("<p>"),
            Tag::Heading { level, .. } => {
                let _ = write!(self.out, "<h{}>", self.level(*level as u8));
            }
            Tag::BlockQuote(_) => self.out.push_str("<blockquote>\n"),
            Tag::CodeBlock(kind) => {
                self.code = true;
                let name = match kind {
                    CodeBlockKind::Fenced(language) => language.split_whitespace().next().unwrap_or_default(),
                    CodeBlockKind::Indented => "",
                };
                let label = if name.is_empty() {
                    "Code".to_owned()
                } else {
                    format!("Code {}", escape(name))
                };
                let _ = write!(
                    self.out,
                    "<pre tabindex=\"0\" role=\"region\" aria-label=\"{label}\"><code>"
                );
            }
            Tag::HtmlBlock => self.raw = Some(String::new()),
            Tag::List(None) => self.out.push_str("<ul>\n"),
            Tag::List(Some(1)) => self.out.push_str("<ol>\n"),
            Tag::List(Some(first)) => {
                let _ = writeln!(self.out, "<ol start=\"{first}\">");
            }
            Tag::Item => {
                let marker = match after {
                    [Event::Start(Tag::Paragraph), next, ..] | [next, ..] => next,
                    [] => return self.out.push_str("<li>"),
                };
                self.out.push_str(match marker {
                    Event::TaskListMarker(true) => "<li class=\"todo done\">",
                    Event::TaskListMarker(false) => "<li class=\"todo\">",
                    _ => "<li>",
                });
            }
            Tag::Table(aligns) => {
                self.aligns.clone_from(aligns);
                let label = self.say("Tableau", "Table");
                // Le clavier doit pouvoir faire défiler un tableau trop large.
                let _ = writeln!(
                    self.out,
                    "<div class=\"table\" tabindex=\"0\" role=\"region\" aria-label=\"{label}\"><table>"
                );
            }
            Tag::TableHead => {
                (self.head, self.column) = (true, 0);
                self.out.push_str("<thead><tr>");
            }
            Tag::TableRow => {
                self.column = 0;
                self.out.push_str("<tr>");
            }
            Tag::TableCell => {
                let cell = if self.head { "<th scope=\"col\"" } else { "<td" };
                let align = match self.aligns.get(self.column) {
                    Some(Alignment::Center) => " class=\"center\"",
                    Some(Alignment::Right) => " class=\"right\"",
                    _ => "",
                };
                let _ = write!(self.out, "{cell}{align}>");
                self.column += 1;
            }
            // Jamais demandés au lecteur de Markdown, ou déjà écrits.
            _ => {}
        }
    }

    fn end(&mut self, tag: TagEnd) {
        match tag {
            TagEnd::Emphasis => return self.out.push_str("</em>"),
            TagEnd::Strong => return self.out.push_str("</strong>"),
            TagEnd::Strikethrough => return self.out.push_str("</s>"),
            TagEnd::Link => {
                if self.links.pop() == Some(true) {
                    self.out.push_str("</a>");
                }
                return;
            }
            _ => self.leave_todo(),
        }
        match tag {
            TagEnd::Paragraph => self.out.push_str("</p>\n"),
            TagEnd::Heading(level) => {
                let _ = writeln!(self.out, "</h{}>", self.level(level as u8));
            }
            TagEnd::BlockQuote(_) => self.out.push_str("</blockquote>\n"),
            TagEnd::CodeBlock => {
                self.code = false;
                self.out.push_str("</code></pre>\n");
            }
            TagEnd::HtmlBlock => {
                let raw = without_comments(&self.raw.take().unwrap_or_default());
                if !raw.trim().is_empty() {
                    let _ = writeln!(self.out, "<pre class=\"source\">{}</pre>", escape(raw.trim_end()));
                }
            }
            TagEnd::List(false) => self.out.push_str("</ul>\n"),
            TagEnd::List(true) => self.out.push_str("</ol>\n"),
            TagEnd::Item => self.out.push_str("</li>\n"),
            TagEnd::Table => self.out.push_str("</tbody></table></div>\n"),
            TagEnd::TableHead => {
                self.head = false;
                self.out.push_str("</tr></thead><tbody>\n");
            }
            TagEnd::TableRow => self.out.push_str("</tr>\n"),
            TagEnd::TableCell => self.out.push_str(if self.head { "</th>" } else { "</td>" }),
            _ => {}
        }
    }

    fn open_link(&mut self, address: &str) {
        let _ = write!(
            self.out,
            "<a href=\"{}\" rel=\"noopener noreferrer nofollow\">",
            escape(address)
        );
    }

    fn image<'e, 'a>(&mut self, address: &str, after: &'e [Event<'a>]) -> &'e [Event<'a>] {
        let mut alt = String::new();
        let mut depth = 1;
        let mut read = 0;
        for event in after {
            read += 1;
            match event {
                Event::Start(Tag::Image { .. }) => depth += 1,
                Event::End(TagEnd::Image) => depth -= 1,
                Event::Text(text) | Event::Code(text) => alt.push_str(text),
                Event::SoftBreak | Event::HardBreak => alt.push(' '),
                _ => {}
            }
            if depth == 0 {
                break;
            }
        }
        let inline = address.starts_with("data:image/");
        let found = match asset(address) {
            Some(path) => (self.picture)(path),
            None if inline || address.starts_with("https://") => Some(Picture {
                address: address.to_owned(),
                size: None,
            }),
            None => None,
        };
        let Some(Picture { address, size }) = found else {
            let missing = self.say("Image absente", "Missing image");
            let alt = if alt.trim().is_empty() {
                missing.to_owned()
            } else {
                format!("{missing}{} {alt}", self.say(" :", ":"))
            };
            let _ = write!(self.out, "<span class=\"missing\">{}</span>", escape(&alt));
            return &after[read..];
        };
        let size = size.map_or_else(String::new, |(width, height)| {
            format!(" width=\"{width}\" height=\"{height}\"")
        });
        // La première est souvent à l'écran dès l'ouverture.
        let lazy = if self.pictures > 0 { " loading=\"lazy\"" } else { "" };
        self.pictures += 1;
        let _ = write!(
            self.out,
            "<img src=\"{}\" alt=\"{}\"{size}{lazy} decoding=\"async\">",
            escape(&address),
            escape(&alt)
        );
        &after[read..]
    }

    fn text(&mut self, text: &str) {
        if self.code || !self.links.is_empty() {
            return self.out.push_str(&escape(text));
        }
        if !self.todo {
            return self.linkify(text);
        }
        let mut plain = String::new();
        for piece in text.split_inclusive(char::is_whitespace) {
            let word = piece.trim_end();
            let tag = word.strip_prefix('#').is_some_and(|tag| !tag.is_empty());
            if !tag && !is_token(word) {
                plain.push_str(piece);
                continue;
            }
            self.linkify(&std::mem::take(&mut plain));
            if tag {
                let _ = write!(self.out, "<span class=\"tag\">{}</span> ", escape(word));
            } else if let Some(due) = word.strip_prefix("due:") {
                let due = self.due(due);
                let _ = write!(self.out, "<span class=\"chip\">{due}</span> ");
            } else if let Some(priority) = word.strip_prefix("p:") {
                let _ = write!(
                    self.out,
                    "<span class=\"chip p{priority}\" title=\"{} {priority}\">P{priority}</span> ",
                    self.say("Priorité", "Priority")
                );
            }
            // Rappel, répétition et date de fin ne regardent que l'auteur.
        }
        self.linkify(&plain);
    }

    /// Une adresse écrite telle quelle devient un lien, comme dans l'éditeur.
    fn linkify(&mut self, text: &str) {
        let mut rest = text;
        let mut before = ' ';
        while let Some(at) = ["https://", "http://", "www."]
            .iter()
            .filter_map(|start| rest.find(start))
            .min()
        {
            let (plain, found) = rest.split_at(at);
            let address = bare_address(found);
            let previous = plain.chars().next_back().unwrap_or(before);
            let host = address.trim_start_matches("https://").trim_start_matches("http://");
            let valid = !previous.is_alphanumeric()
                && host.trim_start_matches("www.").starts_with(char::is_alphanumeric)
                && (address.starts_with("http") || address.matches('.').count() > 1);
            // Au moins une lettre, pour avancer.
            let end = if valid {
                address.len()
            } else {
                found.chars().next().map_or(0, char::len_utf8)
            };
            self.out.push_str(&escape(plain));
            if valid {
                if address.starts_with("www.") {
                    self.open_link(&format!("http://{address}"));
                } else {
                    self.open_link(address);
                }
                self.out.push_str(&escape(address));
                self.out.push_str("</a>");
            } else {
                self.out.push_str(&escape(&found[..end]));
            }
            before = found[..end].chars().next_back().unwrap_or(before);
            rest = &found[end..];
        }
        self.out.push_str(&escape(rest));
    }

    fn due(&self, value: &str) -> String {
        let Some(moment) = parse_moment(value) else {
            return escape(value);
        };
        let (date, time) = (moment.0, moment.1);
        let time = time.map_or_else(String::new, |time| time.format(" %H:%M").to_string());
        let near = (date - self.today).num_days().abs() < 180;
        let day = date.weekday().num_days_from_monday() as usize;
        let (name, month) = if self.english {
            (WEEKDAYS_EN[day], MONTHS_EN[date.month0() as usize])
        } else {
            (WEEKDAYS[day], MONTHS[date.month0() as usize])
        };
        if near {
            let comma = if self.english { "," } else { "" };
            format!("{name}{comma} {} {month}{time}", date.day())
        } else {
            format!("{} {month} {}{time}", date.day(), date.year())
        }
    }
}

const WEEKDAYS: [&str; 7] = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
const WEEKDAYS_EN: [&str; 7] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS: [&str; 12] = [
    "janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc.",
];
const MONTHS_EN: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/// L'adresse au début de ce texte, sans la ponctuation de la phrase qui la porte.
fn bare_address(text: &str) -> &str {
    let end = text
        .find(|letter: char| letter.is_whitespace() || letter.is_control() || "<>\"«»".contains(letter))
        .unwrap_or(text.len());
    let mut address = &text[..end];
    loop {
        let shorter = address.trim_end_matches(['.', ',', ':', ';', '!', '?', '\'', '*', '_', '~', '…']);
        let unpaired = shorter.ends_with(')') && shorter.matches(')').count() > shorter.matches('(').count();
        let shorter = if unpaired {
            &shorter[..shorter.len() - 1]
        } else {
            shorter
        };
        if shorter.len() == address.len() {
            return address;
        }
        address = shorter;
    }
}

/// Un commentaire ne se montre pas : il a pu être écrit pour soi.
fn without_comments(html: &str) -> String {
    let mut shown = String::new();
    let mut rest = html;
    while let Some((before, comment)) = rest.split_once("<!--") {
        shown.push_str(before);
        rest = comment.split_once("-->").map_or("", |(_, after)| after);
    }
    shown.push_str(rest);
    shown
}

#[cfg(test)]
mod tests {
    use super::*;

    const PICTURE: &str = "../../assets/3f/3fa9000000000000000000000000000000000000000000000000000000000000.png";

    fn shown(body: &str) -> String {
        let today = NaiveDate::from_ymd_opt(2027, 1, 1).unwrap();
        html(body, false, today, |path| {
            (path == &PICTURE[6..]).then(|| Picture {
                address: "jeton/3fa9.png".into(),
                size: Some((40, 30)),
            })
        })
        .replace('\n', "")
    }

    #[test]
    fn chaque_forme_du_markdown() {
        for (body, expected) in [
            ("# Un\n\n###### Six", "<h2>Un</h2><h6>Six</h6>"),
            ("### Trois\n\n#### Quatre", "<h2>Trois</h2><h3>Quatre</h3>"),
            (
                "a **b** *c* ~~d~~ `e`",
                "<p>a <strong>b</strong> <em>c</em> <s>d</s> <code>e</code></p>",
            ),
            ("un\ndeux  \ntrois", "<p>un<br>deux<br>trois</p>"),
            (
                "- a\n  - b\n\n3. c",
                "<ul><li>a<ul><li>b</li></ul></li></ul><ol start=\"3\"><li>c</li></ol>",
            ),
            ("> cité\n\n---", "<blockquote><p>cité</p></blockquote><hr>"),
            (
                "```rust\nlet a = \"<b>\";\n```",
                "<pre tabindex=\"0\" role=\"region\" aria-label=\"Code rust\"><code>let a = &quot;&lt;b&gt;&quot;;</code></pre>",
            ),
            ("", ""),
        ] {
            assert_eq!(shown(body), expected, "{body}");
        }
        let table = shown("| a | b |\n|:-:|--:|\n| x<br>y | z |");
        assert!(table.contains("<th scope=\"col\" class=\"center\">a</th>"), "{table}");
        assert!(
            table.contains("<td class=\"center\">x<br>y</td><td class=\"right\">z</td>"),
            "{table}"
        );
        assert!(table.ends_with("</tr></tbody></table></div>"), "{table}");
    }

    #[test]
    fn un_todo_montre_son_echeance_et_tait_ses_rappels() {
        let html =
            shown("- [ ] Payer due:2027-01-05T09:30 remind:-1h every:week p:1 #maison\n- [x] Fini done:2026-12-31\n");
        for part in [
            "<li class=\"todo\"><input type=\"checkbox\" disabled aria-label=\"À faire\"><span>Payer ",
            "<span class=\"chip\">mar. 5 janv. 09:30</span>",
            "<span class=\"chip p1\" title=\"Priorité 1\">P1</span>",
            "<span class=\"tag\">#maison</span>",
            "<li class=\"todo done\"><input type=\"checkbox\" disabled checked aria-label=\"Fait\"><span>Fini ",
        ] {
            assert!(html.contains(part), "{part}\n{html}");
        }
        for part in ["remind", "every", "due:", "done:", "2026-12-31"] {
            assert!(!html.contains(part), "{part}\n{html}");
        }
        // Le texte d'un todo se ferme avant ce qu'il contient, et un todo peut être numéroté.
        assert_eq!(
            shown("1. [ ] a\n   - b"),
            "<ol><li class=\"todo\"><input type=\"checkbox\" disabled aria-label=\"À faire\"><span>a</span><ul><li>b</li></ul></li></ol>"
        );
        assert!(shown("- [ ] a\n\n- [x] b").contains("aria-label=\"Fait\"><span>b</span></p></li>"));
        assert!(shown("- [ ] loin due:2029-07-14").contains("14 juil. 2029"));
        assert!(shown("due:2027-01-05 hors d'un todo").contains("due:2027-01-05"));
    }

    #[test]
    fn rien_de_ce_qu_ecrit_la_note_ne_devient_une_balise() {
        for body in [
            "<script>alert(1)</script>",
            "a <img src=x onerror=alert(1)> b",
            "<svg onload=alert(1)>",
            "[x](javascript:alert(1))",
            "[x](JaVaScRiPt:alert(1))",
            "[x](<java\tscript:alert(1)>)",
            "[x](data:text/html,<script>alert(1)</script>)",
            "[x](vbscript:x)",
            "![x](javascript:alert(1))",
            "![\"onerror=alert(1) x=\"](https://ex.fr/a.png)",
            "![x](https://ex.fr/\"onerror=\"alert(1))",
            "[x](https://ex.fr/\"onmouseover=\"alert(1))",
            "https://ex.fr/\"onmouseover=\"alert(1)",
            "```\"><script>alert(1)</script>\nx\n```",
            "- [ ] <b onclick=x>y</b> #\"><script>x</script>",
            "| <script>x</script> |\n|---|\n| \"><img src=x onerror=y> |",
            "# <iframe src=//x>",
            "&lt;script&gt;alert(1)&lt;/script&gt;",
        ] {
            let html = shown(body);
            let mut rest = html.as_str();
            while let Some((_, tag)) = rest.split_once('<') {
                let (tag, after) = tag.split_once('>').unwrap();
                let name = tag.trim_start_matches('/').split(' ').next().unwrap();
                assert!(!["script", "svg", "iframe", "b"].contains(&name), "{body}\n{html}");
                // Un attribut ne peut venir que de nous : entre guillemets, plus rien d'exécutable.
                let bare: String = tag.split('"').step_by(2).collect();
                assert!(!bare.contains("on"), "{body}\n{html}");
                assert!(
                    !tag.to_lowercase().contains("=\"javascript") && !tag.contains("=\"data:text"),
                    "{body}\n{html}"
                );
                rest = after;
            }
        }
    }

    #[test]
    fn les_liens_ne_menent_qu_au_web() {
        let note = shown("Voir [Devis](../2026/01J8ZK3V5X7Y9A1B2C3D4E5F6G.md) et [pdf](../../assets/aa/b.pdf)");
        assert_eq!(note, "<p>Voir Devis et pdf</p>");
        for (text, address) in [
            ("https://ex.fr/a_b_c?x=1&y=2.", "https://ex.fr/a_b_c?x=1&amp;y=2"),
            ("(https://ex.fr/a_(b))", "https://ex.fr/a_(b)"),
            ("www.ex.fr, oui", "http://www.ex.fr"),
            ("[x](mailto:a@ex.fr)", "mailto:a@ex.fr"),
            ("<https://ex.fr>", "https://ex.fr"),
        ] {
            let html = shown(text);
            assert!(html.contains(&format!("<a href=\"{address}\" rel=")), "{text}\n{html}");
            assert_eq!(html.matches("<a ").count(), 1, "{html}");
        }
        for text in ["xhttps://ex.fr", "https://", "www.", "http://.", "`https://ex.fr`"] {
            assert!(!shown(text).contains("<a "), "{text}");
        }
    }

    #[test]
    fn seules_les_images_du_coffre_sont_donnees() {
        let html = shown(&format!("![Plan \"A\"]({PICTURE}) ![]({PICTURE})"));
        assert!(
            html.contains("<img src=\"jeton/3fa9.png\" alt=\"Plan &quot;A&quot;\" width=\"40\" height=\"30\" decoding"),
            "{html}"
        );
        assert!(html.contains("height=\"30\" loading=\"lazy\""), "{html}");
        assert_eq!(pictures(&format!("![a]({PICTURE}) ![b]({PICTURE})")).len(), 1);
        for address in [
            "../../assets/../meta/vault.yml",
            "../../assets/3f/../../notes/2026/x.png",
            "../../assets/aa/3fa9000000000000000000000000000000000000000000000000000000000000.png",
            "../../assets/3f/3fa9000000000000000000000000000000000000000000000000000000000000.html",
            "../../notes/2026/01J8ZK3V5X7Y9A1B2C3D4E5F6G.md",
            "/etc/passwd",
        ] {
            assert!(pictures(&format!("![x]({address})")).is_empty(), "{address}");
            assert!(
                shown(&format!("![x]({address})")).contains("Image absente : x"),
                "{address}"
            );
        }
    }

    #[test]
    fn un_commentaire_reste_pour_soi() {
        assert_eq!(shown("a <!-- code 1234 --> b"), "<p>a  b</p>");
        assert_eq!(shown("<!-- code\n1234 -->\n\nsuite"), "<p>suite</p>");
        assert_eq!(
            shown("<div><!-- 1234 --></div>"),
            "<pre class=\"source\">&lt;div&gt;&lt;/div&gt;</pre>"
        );
    }
}
