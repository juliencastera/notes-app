use std::io::Read;
use std::path::PathBuf;

use anyhow::{Context, Result, bail};
use chrono::NaiveDate;
use clap::{Parser, Subcommand, ValueEnum};
use notes_core::index::{NoteRow, TodoFilter};
use notes_core::{Index, Joplin, Note, Vault, joplin, sync, vault::slugify};

/// Notes Markdown locales, synchronisées par Git.
#[derive(Parser)]
#[command(name = "notes", version)]
struct Cli {
    /// Dossier du coffre (sinon : le dossier courant ou l'un de ses parents)
    #[arg(long, env = "NOTES_VAULT", global = true)]
    vault: Option<PathBuf>,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Crée un coffre, ou clone celui d'un dépôt GitHub
    Init {
        path: PathBuf,
        /// URL du dépôt privé, sans jeton dedans
        #[arg(long)]
        remote: Option<String>,
    },
    /// Crée une note et affiche son identifiant
    New {
        title: String,
        /// Texte de la note ; « - » pour le lire sur l'entrée standard
        #[arg(short, long, default_value = "", allow_hyphen_values = true)]
        body: String,
        #[arg(short, long)]
        notebook: Option<String>,
        #[arg(short, long = "tag")]
        tags: Vec<String>,
    },
    /// Liste les notes, la plus récente d'abord
    List {
        #[arg(short, long)]
        notebook: Option<String>,
        #[arg(short, long)]
        tag: Option<String>,
    },
    /// Affiche une note (fin d'identifiant ou titre exact) et les notes qui y mènent
    Show { note: String },
    /// Recherche plein texte
    Search {
        #[arg(required = true)]
        words: Vec<String>,
    },
    /// Liste les todos, les plus urgents d'abord
    Todos {
        #[arg(short, long, value_enum, default_value = "open")]
        status: Status,
        #[arg(short, long, value_parser = clap::value_parser!(u8).range(1..=3))]
        priority: Option<u8>,
        /// Échéance au plus tard le AAAA-MM-JJ
        #[arg(short, long)]
        due_by: Option<NaiveDate>,
        #[arg(short, long)]
        tag: Option<String>,
        #[arg(short, long)]
        notebook: Option<String>,
    },
    /// Ajoute à la fin de SOURCE un lien vers CIBLE
    Link { source: String, target: String },
    /// Importe les notes, carnets, tags et images de Joplin, sans rien y modifier ; relançable sans doublon
    ImportJoplin {
        /// Dossier du profil (par défaut, celui de Joplin sur ce PC)
        profile: Option<PathBuf>,
    },
    /// Commite, récupère, fusionne et envoie
    Sync,
}

#[derive(Clone, Copy, ValueEnum)]
enum Status {
    Open,
    Done,
    All,
}

fn main() {
    if let Err(error) = run(Cli::parse()) {
        eprintln!("erreur : {error:#}");
        std::process::exit(1);
    }
}

fn run(cli: Cli) -> Result<()> {
    if let Command::Init { path, remote } = cli.command {
        let vault = Vault::init(&path, remote.as_deref())?;
        println!("Coffre prêt : {}", vault.root().display());
        return Ok(());
    }
    let vault = match cli.vault {
        Some(path) => Vault::open(&path)?,
        None => Vault::discover(&std::env::current_dir()?)?,
    };

    match cli.command {
        Command::Init { .. } => unreachable!("traité plus haut"),
        Command::New {
            title,
            mut body,
            notebook,
            tags,
        } => {
            if title.trim().is_empty() {
                bail!("le titre est vide");
            }
            if body == "-" {
                body.clear();
                std::io::stdin().read_to_string(&mut body)?;
            }
            let mut note = Note::new(title.trim(), &body.replace("\r\n", "\n"));
            note.meta.notebook = notebook.map(|name| vault.ensure_notebook(&name)).transpose()?;
            note.meta.tags = tags;
            vault.save(&note)?;
            println!("{}", note.meta.id);
        }
        Command::List { notebook, tag } => {
            let notebook = notebook.as_deref().map(slugify);
            print_notes(&index(&vault)?.notes(notebook.as_deref(), tag.as_deref())?);
        }
        Command::Show { note } => {
            let index = index(&vault)?;
            let row = index.find(&note)?;
            print!("{}", vault.load(&row.id)?.render()?);
            let backlinks = index.backlinks(&row.id)?;
            if !backlinks.is_empty() {
                println!("\nMentionnée dans :");
                print_notes(&backlinks);
            }
        }
        Command::Search { words } => print_notes(&index(&vault)?.search(&words.join(" "))?),
        Command::Todos {
            status,
            priority,
            due_by,
            tag,
            notebook,
        } => {
            let filter = TodoFilter {
                done: match status {
                    Status::Open => Some(false),
                    Status::Done => Some(true),
                    Status::All => None,
                },
                priority,
                due_by: due_by.map(|day| day.to_string()),
                tag,
                notebook: notebook.as_deref().map(slugify),
            };
            for todo in index(&vault)?.todos(&filter)? {
                println!(
                    "[{}] {:16}  {}  {}  ({} · {}, l. {})",
                    if todo.done { 'x' } else { ' ' },
                    todo.due.as_deref().unwrap_or("-"),
                    todo.priority.map_or("  ".into(), |p| format!("p{p}")),
                    todo.text,
                    todo.note_title,
                    short(&todo.note_id),
                    todo.line,
                );
            }
        }
        Command::Link { source, target } => {
            let index = index(&vault)?;
            let (source, target) = (index.find(&source)?, index.find(&target)?);
            let path = Vault::note_path(&target.id)?;
            let title = target
                .title
                .replace('\\', r"\\")
                .replace('[', r"\[")
                .replace(']', r"\]");
            // Lien relatif : il fonctionne aussi sur github.com et dans tout lecteur Markdown.
            let link = format!("[{title}]({})", path.replacen("notes/", "../", 1));
            vault.update(&source.id, |note| {
                note.body = format!("{}\n\n{link}\n", note.body.trim_end());
                Ok(())
            })?;
            println!("{} → {}", source.title, target.title);
        }
        Command::ImportJoplin { profile } => {
            let profile = profile
                .or_else(joplin::default_profile)
                .context("Joplin introuvable sur ce PC : indique le dossier de son profil")?;
            let report = Joplin::open(&profile)?.import(&vault)?;
            for problem in &report.problems {
                eprintln!("non repris : {problem}");
            }
            println!(
                "{} notes importées, {} déjà présentes, {} carnets, {} pièces jointes.",
                report.notes, report.known, report.notebooks, report.assets
            );
        }
        Command::Sync => {
            let report = sync(&vault)?;
            for title in &report.merged {
                println!("fusionnée : {title}");
            }
            for conflict in &report.conflicts {
                println!(
                    "conflit : « {} » modifiée des deux côtés ; ta version est dans la note {}",
                    conflict.title,
                    short(&conflict.copy)
                );
            }
            for path in &report.set_aside {
                println!("conflit : ta version est conservée dans {path}");
            }
            println!(
                "{}",
                match (report.local_only, report.received, report.sent) {
                    (true, _, _) => "Commité sur ce PC (aucun dépôt distant configuré).",
                    (_, false, false) => "Déjà à jour.",
                    (_, true, false) => "Modifications reçues.",
                    (_, false, true) => "Modifications envoyées.",
                    (_, true, true) => "Modifications reçues et envoyées.",
                }
            );
        }
    }
    Ok(())
}

fn index(vault: &Vault) -> Result<Index> {
    let mut index = Index::open(vault)?;
    for problem in index.refresh(vault)? {
        eprintln!("note ignorée : {problem}");
    }
    Ok(index)
}

/// La fin de l'identifiant : son début est un horodatage, presque identique entre deux notes du même jour.
fn short(id: &str) -> &str {
    &id[id.len() - 6..]
}

fn print_notes(notes: &[NoteRow]) {
    for note in notes {
        println!(
            "{}  {}  {}{}{}",
            short(&note.id),
            &note.updated[..10],
            note.title,
            note.notebook.as_ref().map_or(String::new(), |n| format!("  [{n}]")),
            if note.conflict_of.is_some() {
                "  ⚠ conflit"
            } else {
                ""
            },
        );
    }
}
