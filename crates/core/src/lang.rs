//! La langue des messages. Le français d'office : la CLI et le serveur n'en changent pas, l'application choisit la sienne.

use std::sync::atomic::{AtomicBool, Ordering};

static ENGLISH: AtomicBool = AtomicBool::new(false);

pub fn speak_english(on: bool) {
    ENGLISH.store(on, Ordering::Relaxed);
}

pub fn english() -> bool {
    ENGLISH.load(Ordering::Relaxed)
}

/// Un message dans ses deux langues, écrites comme pour `format!`.
#[macro_export]
macro_rules! tr {
    ($fr:literal, $en:literal $(, $value:expr)* $(,)?) => {
        if $crate::lang::english() {
            format!($en $(, $value)*)
        } else {
            format!($fr $(, $value)*)
        }
    };
}
