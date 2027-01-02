//! Scénarios à deux PC : deux clones réels d'un dépôt nu, le vrai binaire git.

use std::path::Path;
use std::process::Command;

use notes_core::{Index, Note, Vault, sync, sync_quietly};
use tempfile::TempDir;

struct Lab {
    _dir: TempDir,
    a: Vault,
    b: Vault,
}

fn git(dir: &Path, args: &[&str]) -> bool {
    Command::new("git")
        .current_dir(dir)
        .args(args)
        .output()
        .unwrap()
        .status
        .success()
}

fn lab() -> Lab {
    let dir = tempfile::tempdir().unwrap();
    let remote = dir.path().join("remote.git");
    assert!(git(dir.path(), &["init", "--quiet", "--bare", "remote.git"]));
    let url = remote.to_str().unwrap();
    // Les deux PC initialisent le même dépôt vide avant toute synchro : le cas le plus défavorable.
    let a = Vault::init(&dir.path().join("a"), Some(url)).unwrap();
    let b = Vault::init(&dir.path().join("b"), Some(url)).unwrap();
    sync(&a).unwrap();
    sync(&b).unwrap();
    sync(&a).unwrap();
    Lab { _dir: dir, a, b }
}

fn shared_note(lab: &Lab, body: &str) -> String {
    let note = Note::new("Courses", body);
    lab.a.save(&note).unwrap();
    sync(&lab.a).unwrap();
    sync(&lab.b).unwrap();
    note.meta.id
}

fn replace(vault: &Vault, id: &str, from: &str, to: &str) {
    vault
        .update(id, |note| {
            assert!(note.body.contains(from));
            note.body = note.body.replace(from, to);
            Ok(())
        })
        .unwrap();
}

fn converge(lab: &Lab) {
    sync(&lab.a).unwrap();
    sync(&lab.b).unwrap();
    sync(&lab.a).unwrap();
    let head = |v: &Vault| {
        let out = Command::new("git")
            .current_dir(v.root())
            .args(["rev-parse", "HEAD^{tree}"])
            .output()
            .unwrap();
        String::from_utf8(out.stdout).unwrap()
    };
    assert_eq!(head(&lab.a), head(&lab.b), "les deux PC doivent finir identiques");
}

fn all_notes(vault: &Vault) -> Vec<Note> {
    let mut index = Index::open(vault).unwrap();
    assert_eq!(index.refresh(vault).unwrap(), Vec::<String>::new());
    let rows = index.notes(None, None, None).unwrap();
    rows.iter().map(|row| vault.load(&row.id).unwrap()).collect()
}

#[test]
fn notes_distinctes_reunies() {
    let lab = lab();
    lab.a.save(&Note::new("A", "de a")).unwrap();
    lab.b.save(&Note::new("B", "de b")).unwrap();
    converge(&lab);
    assert_eq!(all_notes(&lab.a).len(), 2);
}

#[test]
fn passages_distincts_d_une_meme_note_fusionnes() {
    let lab = lab();
    let id = shared_note(&lab, "- [ ] pain\n\nmilieu\n\n- [ ] lait");
    replace(&lab.a, &id, "[ ] pain", "[x] pain");
    replace(&lab.b, &id, "[ ] lait", "[x] lait");
    sync(&lab.a).unwrap();
    let report = sync(&lab.b).unwrap();
    assert_eq!(report.merged, ["Courses"]);
    assert!(report.conflicts.is_empty());
    converge(&lab);
    let note = lab.a.load(&id).unwrap();
    assert!(note.body.contains("[x] pain") && note.body.contains("[x] lait"));
    assert_eq!(all_notes(&lab.a).len(), 1);
}

#[test]
fn meme_ligne_modifiee_cree_une_copie_sans_rien_perdre() {
    let lab = lab();
    let id = shared_note(&lab, "rendez-vous lundi");
    replace(&lab.a, &id, "lundi", "mardi");
    replace(&lab.b, &id, "lundi", "jeudi");
    sync(&lab.a).unwrap();
    let report = sync(&lab.b).unwrap();
    assert_eq!(report.conflicts.len(), 1);
    converge(&lab);
    for vault in [&lab.a, &lab.b] {
        assert!(vault.load(&id).unwrap().body.contains("mardi"));
        let copy = vault.load(&report.conflicts[0].copy).unwrap();
        assert!(copy.body.contains("jeudi"));
        assert_eq!(copy.meta.conflict_of.as_deref(), Some(id.as_str()));
        assert!(all_notes(vault).iter().all(|n| !n.body.contains("<<<<")));
    }
}

#[test]
fn modification_l_emporte_sur_suppression_dans_les_deux_sens() {
    let lab = lab();
    let first = shared_note(&lab, "un");
    let second = shared_note(&lab, "deux");
    let remove = |v: &Vault, id: &str| {
        std::fs::remove_file(v.root().join(Vault::note_path(id).unwrap())).unwrap();
    };
    remove(&lab.a, &first);
    replace(&lab.b, &first, "un", "un modifié");
    remove(&lab.b, &second);
    replace(&lab.a, &second, "deux", "deux modifié");
    converge(&lab);
    assert!(lab.a.load(&first).unwrap().body.contains("un modifié"));
    assert!(lab.b.load(&second).unwrap().body.contains("deux modifié"));
}

#[test]
fn carnet_renomme_des_deux_cotes_garde_les_deux_versions() {
    let lab = lab();
    let slug = lab.a.ensure_notebook("Travail", "perso").unwrap();
    converge(&lab);
    let path = format!("notebooks/{slug}.yml");
    std::fs::write(lab.a.root().join(&path), "title: Bureau\n").unwrap();
    std::fs::write(lab.b.root().join(&path), "title: Boulot\n").unwrap();
    sync(&lab.a).unwrap();
    let report = sync(&lab.b).unwrap();
    converge(&lab);
    let read = |p: &str| std::fs::read_to_string(lab.a.root().join(p)).unwrap();
    assert_eq!(read(&path), "title: Bureau\n");
    assert_eq!(read(&report.set_aside[0]), "title: Boulot\n");
}

#[test]
fn carnet_renomme_ici_et_illustre_la_garde_tout() {
    use notes_core::vault::NotebookEdit::{Color, Icon, Order, Pinned};
    let lab = lab();
    let slug = lab.a.ensure_notebook("Travail", "perso").unwrap();
    converge(&lab);
    let edit = |edit| (slug.clone(), edit);
    lab.a.rename_notebook(&slug, "Bureau").unwrap();
    lab.a.edit_notebooks(&[edit(Order(2000)), edit(Pinned(true))]).unwrap();
    lab.b
        .edit_notebooks(&[
            edit(Icon(Some("💼".into()))),
            edit(Color(Some("blue".into()))),
            edit(Order(500)),
        ])
        .unwrap();
    sync(&lab.a).unwrap();
    let report = sync(&lab.b).unwrap();
    assert!(report.set_aside.is_empty());
    converge(&lab);
    let card = std::fs::read_to_string(lab.a.root().join(format!("notebooks/{slug}.yml"))).unwrap();
    assert_eq!(
        card,
        "color: blue\nicon: 💼\norder: 2000\npinned: true\ntitle: Bureau\n"
    );
}

#[test]
fn synchros_simultanees_ne_perdent_aucune_note() {
    let lab = lab();
    let rounds = 5;
    std::thread::scope(|scope| {
        for vault in [&lab.a, &lab.b] {
            scope.spawn(move || {
                for i in 0..rounds {
                    vault.save(&Note::new(&format!("note {i}"), "x")).unwrap();
                    sync(vault).unwrap();
                }
            });
        }
    });
    converge(&lab);
    assert_eq!(all_notes(&lab.b).len(), rounds * 2);
}

#[test]
fn fusion_interrompue_reprise_sans_perte() {
    let lab = lab();
    let id = shared_note(&lab, "version initiale");
    replace(&lab.a, &id, "initiale", "de a");
    sync(&lab.a).unwrap();
    replace(&lab.b, &id, "initiale", "de b");
    // Coupure de courant juste après le `git merge`, avant la résolution.
    let b = lab.b.root();
    assert!(git(b, &["commit", "-qam", "wip"]) && git(b, &["fetch", "-q"]));
    let merge = ["-c", "merge.default=binary", "merge", "-q", "origin/main"];
    assert!(!git(b, &merge));
    assert!(b.join(".git/MERGE_HEAD").exists());

    let report = sync(&lab.b).unwrap();
    assert_eq!(report.conflicts.len(), 1);
    converge(&lab);
    let bodies: String = all_notes(&lab.a).into_iter().map(|n| n.body).collect();
    assert!(bodies.contains("de a") && bodies.contains("de b"));
}

#[test]
fn hors_ligne_le_travail_reste_commite() {
    let lab = lab();
    lab.a.save(&Note::new("Hors ligne", "x")).unwrap();
    let absent = lab.a.root().join("absent.git");
    assert!(git(
        lab.a.root(),
        &["remote", "set-url", "origin", absent.to_str().unwrap()]
    ));
    let error = sync_quietly(&lab.a).unwrap_err().to_string();
    assert!(
        error.contains("gardées sur ce PC") && error.contains("aucun dépôt"),
        "{error}"
    );
    assert!(git(lab.a.root(), &["diff", "--quiet", "HEAD"]));
    assert_eq!(all_notes(&lab.a).len(), 1);
}

#[test]
fn verrou_git_abandonne_leve_mais_pas_un_verrou_recent() {
    let lab = lab();
    let branch = std::fs::read_to_string(lab.a.root().join(".git/HEAD")).unwrap();
    let branch = format!("{}.lock", branch.trim().strip_prefix("ref: ").unwrap());
    for name in ["index.lock", "HEAD.lock", &branch] {
        let file = std::fs::File::create(lab.a.root().join(".git").join(name)).unwrap();
        lab.a.save(&Note::new("A", "x")).unwrap();
        assert!(sync(&lab.a).is_err(), "{name}");
        let old = std::time::SystemTime::now() - std::time::Duration::from_secs(600);
        file.set_modified(old).unwrap();
        drop(file);
        assert!(sync(&lab.a).unwrap().sent, "{name}");
    }
}

#[test]
fn la_corbeille_se_synchronise() {
    let lab = lab();
    let slug = lab.a.ensure_notebook("Travaux", "perso").unwrap();
    let mut note = Note::new("Devis", "un\n\ndeux");
    note.meta.notebook = Some(slug.clone());
    lab.a.save(&note).unwrap();
    converge(&lab);
    let ids = [note.meta.id.clone()];
    let deleted = |vault: &Vault| vault.load(&ids[0]).unwrap().meta.deleted.is_some();

    // Supprimée d'un côté, modifiée de l'autre : dans la corbeille, avec la modification.
    lab.a.trash_notebook(&slug, &ids, false).unwrap();
    replace(&lab.b, &ids[0], "deux", "DEUX");
    converge(&lab);
    assert!(deleted(&lab.a) && deleted(&lab.b));
    assert!(lab.a.load(&ids[0]).unwrap().body.contains("DEUX"));
    assert!(lab.b.notebooks().unwrap().is_empty());

    // Restaurée d'un côté, effacée de l'autre : elle reste.
    lab.a.erase(&ids, &[]).unwrap();
    lab.b.restore_notes(&ids).unwrap();
    converge(&lab);
    assert!(!deleted(&lab.a) && !deleted(&lab.b));
    assert_eq!(lab.a.notebooks().unwrap()[0].title, "Travaux");

    // Supprimée des deux côtés : pas de conflit. Une note rangée ici pendant ce temps ramène le carnet.
    lab.a.trash_notebook(&slug, &ids, false).unwrap();
    lab.b.trash_note(&ids[0]).unwrap();
    let mut late = Note::new("Arrivée après", "");
    late.meta.notebook = Some(slug);
    lab.b.save(&late).unwrap();
    converge(&lab);
    assert!(deleted(&lab.a) && deleted(&lab.b));
    assert_eq!(all_notes(&lab.a)[0].meta.title, "Arrivée après");
    assert_eq!(lab.a.notebooks().unwrap().len(), 1);
    assert_eq!(lab.b.notebooks().unwrap().len(), 1);
}

#[test]
fn le_menage_passe_apres_les_nouvelles_des_autres() {
    let lab = lab();
    let id = shared_note(&lab, "x");
    let old = |note: &mut Note| {
        note.meta.deleted = Some("2020-01-01T00:00:00Z".parse().unwrap());
        Ok(())
    };
    lab.a.set_trash_days(0).unwrap();
    lab.a.update(&id, old).unwrap();
    sync(&lab.a).unwrap();
    // Sur B, le réglage d'office l'aurait effacée : celui d'A arrive avec elle.
    sync(&lab.b).unwrap();
    assert!(lab.b.load(&id).is_ok());

    // Réglé des deux côtés : le distant l'emporte, rien n'est mis de côté.
    lab.a.set_trash_days(90).unwrap();
    lab.b.set_trash_days(7).unwrap();
    let first = sync(&lab.a).unwrap();
    assert!(first.received && first.sent);
    assert!(lab.a.load(&id).is_err());
    assert!(sync(&lab.b).unwrap().set_aside.is_empty());
    assert_eq!(lab.b.trash_days().unwrap(), 90);
    assert!(lab.b.load(&id).is_err());
    converge(&lab);
}

#[test]
fn une_image_retiree_ici_et_citee_ailleurs_revient_partout() {
    let lab = lab();
    let picture = lab.a.add_asset(b"image", "png").unwrap();
    let id = shared_note(&lab, &format!("![x]({picture})"));
    let file = |vault: &Vault| vault.root().join(picture.trim_start_matches("../"));
    assert!(file(&lab.b).exists());

    // B la cite dans une autre note, pas encore envoyée, pendant qu'A l'efface.
    lab.b.save(&Note::new("Copie", &format!("![x]({picture})"))).unwrap();
    replace(&lab.a, &id, &format!("![x]({picture})"), "rien");
    std::fs::remove_file(file(&lab.a)).unwrap();
    sync(&lab.a).unwrap();
    sync(&lab.b).unwrap();
    assert_eq!(std::fs::read(file(&lab.b)).unwrap(), b"image");
    converge(&lab);
    assert_eq!(std::fs::read(file(&lab.a)).unwrap(), b"image");
}

#[test]
fn les_couleurs_de_tags_choisies_des_deux_cotes_se_rejoignent() {
    let lab = lab();
    lab.a.set_tag_color("accès", Some("red")).unwrap();
    lab.b.set_tag_color("infra", Some("blue")).unwrap();
    sync(&lab.a).unwrap();
    assert!(sync(&lab.b).unwrap().set_aside.is_empty());
    sync(&lab.a).unwrap();
    lab.a.set_tag_color("accès", None).unwrap();
    lab.b.set_tag_color("infra", Some("pink")).unwrap();
    sync(&lab.a).unwrap();
    assert!(sync(&lab.b).unwrap().set_aside.is_empty());
    let colors = lab.b.tag_colors().unwrap();
    assert_eq!(
        colors.into_iter().collect::<Vec<_>>(),
        [("infra".into(), "pink".into())]
    );
    converge(&lab);
}

#[test]
fn les_raccourcis_changes_des_deux_cotes_se_rejoignent() {
    let lab = lab();
    let set = |vault: &Vault, id: &str, key: Option<&str>| {
        let changes = [(id.to_string(), key.map(str::to_string))].into();
        vault.set_keymap(&changes).unwrap();
    };
    // Premier réglage sur deux PC à la fois : aucun ancêtre commun.
    set(&lab.a, "note.new", Some("Mod+J"));
    set(&lab.b, "sync", Some("none"));
    sync(&lab.a).unwrap();
    assert!(sync(&lab.b).unwrap().set_aside.is_empty());
    sync(&lab.a).unwrap();
    set(&lab.a, "note.new", None);
    set(&lab.b, "sync", Some("F5"));
    set(&lab.b, "theme", Some("F8"));
    sync(&lab.a).unwrap();
    assert!(sync(&lab.b).unwrap().set_aside.is_empty());
    assert_eq!(
        lab.b.keymap().unwrap().into_iter().collect::<Vec<_>>(),
        [("sync".into(), "F5".into()), ("theme".into(), "F8".into())]
    );
    converge(&lab);
}

#[test]
fn les_versions_d_avant_se_relisent_et_se_reprennent() {
    let lab = lab();
    let id = shared_note(&lab, "un\ndeux\ntrois");
    let dated = |vault: &Vault, day: u32, change: &dyn Fn(&mut Note)| {
        let edit = |note: &mut Note| {
            change(note);
            Ok(())
        };
        vault.update(&id, edit).unwrap();
        let date = format!("2026-12-{day:02}T10:00:00Z");
        assert!(git(vault.root(), &["add", "--all"]));
        let author = format!("--date={date}");
        assert!(git(vault.root(), &["commit", "-q", &author, "-m", "notes: BUREAU"]));
    };
    dated(&lab.a, 10, &|note| note.body = note.body.replace("deux", "2"));
    // Ranger la note n'est pas une version de plus.
    dated(&lab.a, 11, &|note| note.meta.tags = vec!["urgent".into()]);
    dated(&lab.a, 12, &|note| note.meta.title = "Autre".into());
    lab.a
        .update(&id, |note| {
            note.body = "perdu".into();
            Ok(())
        })
        .unwrap();

    let versions = lab.a.versions(&id).unwrap();
    let days: Vec<_> = versions
        .iter()
        .map(|version| version.at.format("%d").to_string())
        .collect();
    assert_eq!(days[..2], ["12", "10"], "{versions:?}");
    assert_eq!((versions[0].origin.as_str(), versions[0].here), ("BUREAU", false));
    let old = lab.a.version(&id, &versions[1].commit).unwrap();
    assert!(old.body.contains("un\n2\ntrois") && old.meta.title != "Autre");
    assert!(
        lab.a
            .version(&id, &versions.last().unwrap().commit)
            .unwrap()
            .body
            .contains("deux")
    );
    assert!(lab.a.version(&id, "--output=x").is_err() && lab.a.version(&id, "").is_err());

    // Garder ce qui est écrit avant de revenir : le texte « perdu » reste une version.
    lab.a.keep_version().unwrap();
    lab.a.keep_version().unwrap();
    let back = |note: &mut Note| {
        note.body = old.body.clone();
        Ok(())
    };
    lab.a.update(&id, back).unwrap();
    let now = lab.a.versions(&id).unwrap();
    assert_eq!(lab.a.version(&id, &now[0].commit).unwrap().body.trim(), "perdu");
    assert!(now[0].here);
    converge(&lab);
    assert_eq!(lab.b.versions(&id).unwrap().len(), now.len());

    let fresh = Note::new("Neuve", "texte");
    lab.a.save(&fresh).unwrap();
    assert!(lab.a.versions(&fresh.meta.id).unwrap().is_empty());
}
