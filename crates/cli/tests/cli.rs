use std::path::Path;
use std::process::{Command, Output};

fn notes(vault: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_notes"))
        .env("NOTES_VAULT", vault)
        .args(args)
        .output()
        .unwrap()
}

fn ok(vault: &Path, args: &[&str]) -> String {
    let output = notes(vault, args);
    assert!(output.status.success(), "{}", String::from_utf8_lossy(&output.stderr));
    String::from_utf8(output.stdout).unwrap()
}

#[test]
fn parcours_complet() {
    let dir = tempfile::tempdir().unwrap();
    let vault = dir.path().join("coffre");
    ok(&vault, &["init", vault.to_str().unwrap()]);

    let body = "- [ ] Appeler le plombier p:1 due:2027-01-05 #maison\n- [x] Mesurer";
    let id = ok(
        &vault,
        &["new", "Rénovation [SdB]", "-b", body, "-n", "Été 2027", "-t", "travaux"],
    );
    let id = id.trim();
    ok(&vault, &["new", "Budget"]);

    // Sans accent, par préfixe, et sans que la syntaxe FTS5 ne soit interprétée
    assert!(ok(&vault, &["search", "renov"]).contains("Rénovation"));
    assert_eq!(ok(&vault, &["search", "\"OR", "NEAR("]), "");

    assert!(ok(&vault, &["list", "-n", "Été 2027"]).contains("[ete-2027]"));
    assert!(!ok(&vault, &["list", "-t", "travaux"]).contains("Budget"));

    let todos = ok(&vault, &["todos"]);
    assert!(todos.contains("Appeler le plombier") && !todos.contains("Mesurer"));

    // Une liste à part ne montre que ses cases avec une échéance ou un rappel.
    let boxes = "- [ ] Santal\n- [ ] Vétiver due:2027-02-01\n- [ ] Iris remind:2027-02-01T09:00";
    let list = ok(&vault, &["new", "Envies", "-b", boxes]);
    assert!(ok(&vault, &["todos"]).contains("Santal"));
    let file = vault.join(notes_core::Vault::note_path(list.trim()).unwrap());
    let source = std::fs::read_to_string(&file).unwrap();
    std::fs::write(
        &file,
        source.replace("title: Envies\n", "title: Envies\nchecklist: true\n"),
    )
    .unwrap();
    let todos = ok(&vault, &["todos"]);
    assert!(
        !todos.contains("Santal") && todos.contains("Vétiver") && todos.contains("Iris"),
        "{todos}"
    );
    assert_eq!(ok(&vault, &["todos", "--due-by", "2027-01-04"]), "");
    assert!(ok(&vault, &["todos", "-d", "2027-01-05", "-p", "1", "-t", "travaux"]).contains("p1"));
    assert!(ok(&vault, &["todos", "-s", "done"]).contains("Mesurer"));

    ok(&vault, &["link", "Budget", &id[20..]]);
    let shown = ok(&vault, &["show", id]);
    assert!(shown.contains("Mentionnée dans") && shown.contains("Budget"));

    assert!(ok(&vault, &["sync"]).contains("aucun dépôt distant"));
    assert!(!notes(&vault, &["show", "inconnue"]).status.success());

    // Une note cassée à la main est signalée sans bloquer les autres
    let year = vault.join("notes").join(notes_year(&vault));
    std::fs::write(year.join("cassee.md"), "pas de frontmatter").unwrap();
    let output = notes(&vault, &["list"]);
    assert!(output.status.success());
    assert!(String::from_utf8_lossy(&output.stderr).contains("cassee.md"));
}

#[test]
fn les_profils_se_partagent_le_coffre() {
    let dir = tempfile::tempdir().unwrap();
    let vault = dir.path().join("coffre");
    ok(dir.path(), &["init", vault.to_str().unwrap()]);
    std::fs::create_dir(vault.join("profiles")).unwrap();
    std::fs::write(vault.join("profiles/pro.yml"), "title: Boulot\ncolor: violet\n").unwrap();
    assert_eq!(ok(&vault, &["profiles"]), "Perso\nBoulot\n");

    ok(&vault, &["new", "Courses", "-b", "- [ ] pain", "-n", "Idées"]);
    ok(
        &vault,
        &["-P", "boulot", "new", "Client", "-b", "- [ ] devis", "-n", "Idées"],
    );
    assert!(ok(&vault, &["list"]).contains("Courses") && ok(&vault, &["list"]).contains("Client"));
    for args in [
        &["list"][..],
        &["list", "-n", "Idées"],
        &["todos"],
        &["todos", "-n", "idees"],
    ] {
        let shown = ok(&vault, &[&["-P", "Boulot"], args].concat());
        assert!(
            shown.contains("Client") && !shown.contains("Courses"),
            "{args:?} : {shown}"
        );
    }
    assert_eq!(ok(&vault, &["-P", "pro", "search", "pain"]), "");
    assert!(!notes(&vault, &["-P", "inconnu", "list"]).status.success());
}

fn notes_year(vault: &Path) -> String {
    std::fs::read_dir(vault.join("notes"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .find(|name| name != ".gitkeep")
        .unwrap()
}
