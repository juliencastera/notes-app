//! À part : la langue vaut pour tout le processus, les autres essais lisent le français.

use notes_core::{Vault, lang::speak_english};

#[test]
fn a_refusal_is_told_in_the_chosen_language() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("x"), "").unwrap();
    let refusal = || Vault::init(dir.path(), None).err().unwrap().to_string();
    assert!(refusal().ends_with("existe déjà et n'est pas vide"));
    speak_english(true);
    assert!(refusal().ends_with("already exists and isn't empty"));
}
