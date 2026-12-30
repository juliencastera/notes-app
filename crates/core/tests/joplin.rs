//! Import depuis un faux profil Joplin, au schéma de la version 54 de sa base.

use std::path::Path;

use notes_core::{Joplin, Vault};
use rusqlite::Connection;

const A: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const B: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const IMAGE: &str = "cccccccccccccccccccccccccccccccc";
const LOST: &str = "dddddddddddddddddddddddddddddddd";
const CREATED: i64 = 1_600_000_000_000; // 13 septembre 2020

fn profile(dir: &Path) {
    std::fs::create_dir_all(dir.join("resources")).unwrap();
    std::fs::write(dir.join(format!("resources/{IMAGE}.png")), "image").unwrap();
    let db = Connection::open(dir.join("database.sqlite")).unwrap();
    db.execute_batch(
        "CREATE TABLE notes (id TEXT, parent_id TEXT, title TEXT, body TEXT, created_time INT, updated_time INT,
            is_conflict INT DEFAULT 0, source_url TEXT DEFAULT '', is_todo INT DEFAULT 0, todo_due INT DEFAULT 0,
            todo_completed INT DEFAULT 0, user_created_time INT DEFAULT 0, user_updated_time INT DEFAULT 0,
            encryption_applied INT DEFAULT 0, deleted_time INT DEFAULT 0);
         CREATE TABLE folders (id TEXT, title TEXT, parent_id TEXT, encryption_applied INT DEFAULT 0, deleted_time INT DEFAULT 0);
         CREATE TABLE tags (id TEXT, title TEXT, encryption_applied INT DEFAULT 0);
         CREATE TABLE note_tags (note_id TEXT, tag_id TEXT);
         CREATE TABLE resources (id TEXT, file_extension TEXT);
         INSERT INTO folders (id, title, parent_id) VALUES ('f1', 'Code', ''), ('f2', 'C', 'f1'), ('f3', 'C++', 'f1');
         INSERT INTO tags (id, title) VALUES ('t1', 'à relire');",
    )
    .unwrap();
    let insert = "INSERT INTO notes (id, parent_id, title, body, created_time, updated_time) VALUES (?, ?, ?, ?, ?, ?)";
    let body =
        format!("![x](:/{IMAGE})\r\n\r\nVoir [b](:/{B}#titre) et [perdu](:/{LOST}), ratio 1:/2, é:/é\n\n- [ ] pain");
    db.execute(insert, (A, "f2", "Première : note", body, CREATED, CREATED))
        .unwrap();
    db.execute(insert, (B, "f3", " ", "x", CREATED, CREATED)).unwrap();
    for (id, column) in [
        ("e1", "deleted_time"),
        ("e2", "is_conflict"),
        ("e3", "encryption_applied"),
    ] {
        db.execute(insert, (id, "f1", id, "secret", CREATED, CREATED)).unwrap();
        db.execute(&format!("UPDATE notes SET {column} = 1 WHERE id = ?"), [id])
            .unwrap();
    }
    db.execute(insert, ("e4", "f1", "Payer", "détail", CREATED, CREATED))
        .unwrap();
    db.execute(
        "UPDATE notes SET is_todo = 1, todo_due = ?, source_url = 'https://exemple.fr' WHERE id = 'e4'",
        [CREATED],
    )
    .unwrap();
    db.execute("INSERT INTO note_tags VALUES (?, 't1')", [A]).unwrap();
    db.execute("INSERT INTO resources VALUES (?, 'png'), (?, 'pdf')", [IMAGE, LOST])
        .unwrap();
}

#[test]
fn import_complet_et_relancable() {
    let dir = tempfile::tempdir().unwrap();
    let source = dir.path().join("joplin");
    profile(&source);
    let vault = Vault::init(&dir.path().join("coffre"), None).unwrap();
    let joplin = Joplin::open(&source).unwrap();

    let survey = joplin.survey(&vault).unwrap();
    assert_eq!((survey.notes, survey.known, survey.notebooks), (3, 0, 3));
    let report = joplin.import(&vault, "perso", None).unwrap();
    assert_eq!(
        (report.notes, report.known, report.notebooks, report.assets),
        (3, 0, 3, 1)
    );
    // La note chiffrée et la pièce jointe absente sont signalées ; corbeille et conflits de Joplin sont ignorés.
    assert_eq!(report.problems.len(), 2, "{:?}", report.problems);

    let mut index = notes_core::Index::open(&vault).unwrap();
    assert!(index.refresh(&vault).unwrap().is_empty());
    let first = vault.load(&index.find("Première : note").unwrap().id).unwrap();
    let second = index.find("Sans titre").unwrap();
    assert_eq!(first.meta.created.timestamp_millis(), CREATED);
    assert_eq!(first.meta.tags, ["à-relire"]);
    let titles: Vec<String> = vault.notebooks().unwrap().into_iter().map(|n| n.title).collect();
    assert_eq!(titles, ["Code", "Code / C", "Code / C++"]);
    assert_ne!(first.meta.notebook, second.notebook);

    let link = format!("[b](../2020/{}.md) et [perdu](:/{LOST}), ratio 1:/2, é:/é", second.id);
    assert!(first.body.contains(&link), "{}", first.body);
    assert!(first.body.starts_with("\n![x](../../assets/") && first.body.ends_with("- [ ] pain\n"));
    assert!(first.links().contains(&second.id));

    let todo = vault.load(&index.find("Payer").unwrap().id).unwrap();
    assert!(todo.body.starts_with("\n- [ ] Payer due:2020-09-1") && todo.body.ends_with(" remind:-0m\n\ndétail\n"));
    assert_eq!(todo.meta.extra["source_url"], "https://exemple.fr");

    // Une note modifiée depuis n'est ni doublée ni écrasée.
    vault
        .update(&first.meta.id, |note| {
            note.body = "à moi\n".into();
            Ok(())
        })
        .unwrap();
    let again = Joplin::open(&source).unwrap().import(&vault, "perso", None).unwrap();
    assert_eq!((again.notes, again.known), (0, 3));
    assert_eq!(vault.load(&first.meta.id).unwrap().body, "à moi\n");
    assert_eq!(vault.notebooks().unwrap().len(), 3);
}

#[test]
fn chaque_carnet_dans_son_profil() {
    let dir = tempfile::tempdir().unwrap();
    let source = dir.path().join("joplin");
    profile(&source);
    let joplin = Joplin::open(&source).unwrap();
    let vault = Vault::init(&dir.path().join("coffre"), None).unwrap();
    let pro = vault.save_profile(None, "Pro", "violet").unwrap().slug;

    let folders = joplin.survey(&vault).unwrap().folders;
    let listed: Vec<_> = folders.iter().map(|f| (f.title.as_str(), f.notes)).collect();
    assert_eq!(listed, [("Code", 1), ("Code / C", 1), ("Code / C++", 1)]);

    let report = joplin.import(&vault, "perso", Some(&["f2".into()])).unwrap();
    assert_eq!((report.notes, report.notebooks), (1, 1));
    let report = joplin.import(&vault, &pro, Some(&["f1".into(), "f3".into()])).unwrap();
    assert_eq!((report.notes, report.notebooks), (2, 2));

    let mut index = notes_core::Index::open(&vault).unwrap();
    index.refresh(&vault).unwrap();
    let count = |profile| index.notes(Some(profile), None, None).unwrap().len();
    assert_eq!((count("perso"), count("pro")), (1, 2));
    // Le lien d'une note vers un autre profil survit à un import en deux fois.
    let first = index.find("Première : note").unwrap();
    assert_eq!(
        index.backlinks(&index.find("Sans titre").unwrap().id).unwrap()[0].id,
        first.id
    );
    let owners: Vec<_> = vault
        .notebooks()
        .unwrap()
        .into_iter()
        .map(|n| (n.title, n.profile))
        .collect();
    let owners: Vec<_> = owners
        .iter()
        .map(|(title, profile)| (title.as_str(), profile.as_str()))
        .collect();
    assert_eq!(owners, [("Code", "pro"), ("Code / C", "perso"), ("Code / C++", "pro")]);
}

#[test]
fn refuse_un_dossier_qui_n_est_pas_un_profil() {
    let dir = tempfile::tempdir().unwrap();
    assert!(Joplin::open(dir.path()).is_err());
}
