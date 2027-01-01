//! Synchronisation avec le dépôt distant.
//!
//! Principe : rien n'est jamais perdu en silence. Git réunit seul les fichiers distincts ; une même note modifiée des
//! deux côtés passe par une fusion à trois voies ; si les modifications se chevauchent, la version distante garde sa
//! place et la version locale devient une nouvelle note marquée `conflict_of`.
//!
//! Aucun verrou distribué : GitHub n'accepte un push que s'il prolonge la branche. Le perdant d'une course refait un tour.

use std::collections::BTreeMap;
use std::fs::{self, File, TryLockError};
use std::path::Path;
use std::time::Duration;

use anyhow::{Context, Result, bail, ensure};
use serde::Serialize;
use ulid::Ulid;

use crate::edit::conflict_copy;
use crate::git::{raced, reason, stderr};
use crate::note::{self, Note};
use crate::tr;
use crate::vault::{Vault, hostname};
use crate::{choices, keymap, tags, trash};

const MAX_ROUNDS: u32 = 8;
const STALE: Duration = Duration::from_secs(5 * 60);
/// Abandonne un transfert figé (Wi-Fi perdu en route) au lieu d'attendre sans fin.
const STALLED: [&str; 4] = ["-c", "http.lowSpeedLimit=100", "-c", "http.lowSpeedTime=20"];

#[derive(Debug, Default, Serialize)]
pub struct SyncReport {
    /// Des fichiers ont changé sur ce PC : reçus, ou retirés de la corbeille par le ménage.
    pub received: bool,
    pub sent: bool,
    /// Notes modifiées des deux côtés et réunies sans perte.
    pub merged: Vec<String>,
    pub conflicts: Vec<Conflict>,
    /// Versions locales de fichiers qui ne sont pas des notes, mises de côté sous `meta/conflicts/`.
    pub set_aside: Vec<String>,
    /// Le coffre n'a pas de dépôt distant : tout est commité localement, rien n'est envoyé.
    pub local_only: bool,
}

#[derive(Debug, Serialize)]
pub struct Conflict {
    pub title: String,
    pub original: String,
    pub copy: String,
}

/// Synchro demandée par l'utilisateur : Git peut ouvrir une fenêtre de connexion à GitHub.
pub fn sync(vault: &Vault) -> Result<SyncReport> {
    run(vault, &[])
}

/// Synchro lancée par l'application elle-même : si GitHub demande de se reconnecter, elle échoue sans rien afficher.
pub fn sync_quietly(vault: &Vault) -> Result<SyncReport> {
    run(
        vault,
        &[("GCM_INTERACTIVE", "0"), ("GIT_ASKPASS", ""), ("SSH_ASKPASS", "")],
    )
}

fn run(vault: &Vault, env: &[(&str, &str)]) -> Result<SyncReport> {
    let _alone = Alone::take(&vault.local("sync.lock"))?;
    drop_stale_lock(vault)?;
    let mut report = SyncReport::default();
    exchange(vault, env, &mut report)?;
    // Le ménage de la corbeille part dans la foulée.
    if vault.tidy()? {
        exchange(vault, env, &mut report)?;
        report.received = true;
    }
    Ok(report)
}

/// Une seule synchronisation à la fois sur ce PC.
struct Alone(File);

impl Alone {
    fn take(path: &Path) -> Result<Self> {
        let file = File::create(path)?;
        match file.try_lock() {
            Ok(()) => Ok(Self(file)),
            Err(TryLockError::WouldBlock) => bail!(tr!(
                "une synchronisation est déjà en cours sur ce PC",
                "a sync is already running on this computer"
            )),
            Err(TryLockError::Error(error)) => Err(error.into()),
        }
    }
}

impl Drop for Alone {
    /// Fermer le fichier ne suffit pas : sous Linux, un `git` que lance un autre fil en garde un instant la copie.
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

fn exchange(vault: &Vault, env: &[(&str, &str)], report: &mut SyncReport) -> Result<()> {
    let git = vault.git();
    let message = format!("notes: {}", hostname());

    {
        let _write = vault.write_lock()?;
        // Reste d'une synchro interrompue en pleine fusion : on la termine avant tout.
        if vault.root().join(".git/MERGE_HEAD").exists() {
            finish_merge(vault, report)?;
        }
        vault.commit_all(&message)?;
    }

    if !git.ok(["remote", "get-url", "origin"])? {
        report.local_only = true;
        return Ok(());
    }
    let branch = git.text(["symbolic-ref", "--short", "HEAD"])?;
    let upstream = format!("refs/remotes/origin/{branch}");

    for round in 0..MAX_ROUNDS {
        let mut args = STALLED.to_vec();
        args.extend(["fetch", "--quiet", "--prune", "origin"]);
        let fetch = git.output_with(args, env)?;
        ensure!(
            fetch.status.success(),
            tr!(
                "{}. Tes modifications sont gardées sur ce PC et partiront plus tard",
                "{}. Your changes are kept on this computer and will be sent later",
                reason(&stderr(&fetch))
            )
        );

        if git.ok(["rev-parse", "--verify", "--quiet", &upstream])? {
            if count(vault, &format!("HEAD..{upstream}"))? > 0 {
                let _write = vault.write_lock()?;
                vault.commit_all(&message)?; // ce qui a été écrit pendant le fetch
                merge(vault, &upstream, report)?;
                report.received = true;
            }
            if count(vault, &format!("{upstream}..HEAD"))? == 0 {
                return Ok(());
            }
        }

        let refspec = format!("HEAD:refs/heads/{branch}");
        let mut args = STALLED.to_vec();
        args.extend(["push", "--quiet", "origin", &refspec]);
        let push = git.output_with(args, env)?;
        if push.status.success() {
            report.sent = true;
            return Ok(());
        }
        // Toute autre erreur est définitive.
        let error = stderr(&push);
        if !raced(&error) {
            bail!(tr!("envoi refusé : {}", "sending refused: {}", reason(&error)));
        }
        // Attente croissante et décalée d'un PC à l'autre pour ne pas se heurter en boucle.
        let jitter = Ulid::generate().random() as u64 % 150;
        std::thread::sleep(Duration::from_millis(u64::from(round) * 100 + jitter));
    }
    bail!(tr!(
        "trop de synchronisations simultanées, réessaie dans un instant",
        "too many syncs at once, try again in a moment"
    ))
}

/// Une coupure de courant pendant une commande git laisse un verrou qui bloquerait toutes les synchros suivantes.
fn drop_stale_lock(vault: &Vault) -> Result<()> {
    let lock = vault.root().join(".git/index.lock");
    let age = fs::metadata(&lock)
        .and_then(|meta| meta.modified())
        .ok()
        .and_then(|time| time.elapsed().ok());
    if age.is_some_and(|age| age > STALE) {
        fs::remove_file(lock)?;
    }
    Ok(())
}

fn count(vault: &Vault, range: &str) -> Result<u64> {
    Ok(vault.git().text(["rev-list", "--count", range])?.parse()?)
}

fn merge(vault: &Vault, upstream: &str, report: &mut SyncReport) -> Result<()> {
    let output = vault.git().output([
        // Git ne fusionne pas lui-même deux versions d'un fichier : il nous les laisse, sans marqueurs <<<<.
        "-c",
        "merge.default=binary",
        // Sans quoi une note supprimée et une autre créée au contenu proche passeraient pour un renommage.
        "-c",
        "merge.renames=false",
        "merge",
        "--quiet",
        "--allow-unrelated-histories", // deux PC ont pu initialiser le même dépôt vide
        "-m",
        "notes: fusion",
        upstream,
    ])?;
    if output.status.success() {
        return Ok(());
    }
    if !vault.root().join(".git/MERGE_HEAD").exists() {
        bail!(tr!("fusion impossible : {}", "couldn't merge: {}", stderr(&output)));
    }
    finish_merge(vault, report)
}

/// Résout les fichiers en conflit puis conclut la fusion. Rejouable après une interruption.
fn finish_merge(vault: &Vault, report: &mut SyncReport) -> Result<()> {
    let git = vault.git();
    let listing = String::from_utf8(git.run(["ls-files", "--unmerged", "-z"])?)?;
    // Une entrée : « mode sha étape\tchemin ». Étapes : 1 = ancêtre, 2 = local, 3 = distant.
    let mut unmerged: BTreeMap<&str, [bool; 4]> = BTreeMap::new();
    for entry in listing.split_terminator('\0') {
        let (info, path) = entry
            .split_once('\t')
            .with_context(|| tr!("sortie git inattendue", "unexpected output from git"))?;
        let stage: usize = info.rsplit(' ').next().unwrap_or("").parse()?;
        unmerged.entry(path).or_default()[stage] = true;
    }

    for (path, [_, base, ours, theirs]) in unmerged {
        if ours && theirs {
            resolve(vault, path, base, report)?;
        } else if !vault.root().join(path).exists() {
            // Supprimée d'un côté, modifiée de l'autre : la modification l'emporte.
            let stage = if ours { 2 } else { 3 };
            vault.write_atomic(path, &blob(vault, stage, path)?)?;
        }
        git.run(["add", "--", path])?;
    }
    git.run(["add", "--all"])?;
    git.run(["commit", "--quiet", "--allow-empty", "-m", "notes: fusion"])?;
    Ok(())
}

fn resolve(vault: &Vault, path: &str, has_base: bool, report: &mut SyncReport) -> Result<()> {
    // Le fichier de travail plutôt que l'étape 2 : il contient aussi ce qui a pu être écrit depuis.
    let ours = fs::read(vault.root().join(path))?;
    let theirs = blob(vault, 3, path)?;
    if ours == theirs {
        return Ok(());
    }

    let parse = |bytes: &[u8]| Note::parse(std::str::from_utf8(bytes).ok()?).ok();
    let notes = path
        .starts_with("notes/")
        .then(|| parse(&ours).zip(parse(&theirs)))
        .flatten();
    let Some((ours_note, theirs_note)) = notes else {
        if path.starts_with("notebooks/")
            && has_base
            && let Some(merged) = merge_notebook(&blob(vault, 1, path)?, &ours, &theirs)
        {
            return vault.write_atomic(path, merged.as_bytes());
        }
        if path == trash::SETTING {
            return vault.write_atomic(path, &theirs);
        }
        if [tags::SETTING, keymap::SETTING].contains(&path) {
            let base = if has_base { Some(blob(vault, 1, path)?) } else { None };
            if let Some(merged) = choices::merge(base.as_deref(), &ours, &theirs) {
                return vault.write_atomic(path, merged.as_bytes());
            }
        }
        // Carnet, configuration ou note illisible : le distant garde sa place, le local est mis de côté.
        let name = path.rsplit('/').next().unwrap_or(path);
        let aside = format!("meta/conflicts/{}-{name}", Ulid::generate());
        vault.write_atomic(&aside, &ours)?;
        vault.write_atomic(path, &theirs)?;
        report.set_aside.push(aside);
        return Ok(());
    };

    let base = if has_base { parse(&blob(vault, 1, path)?) } else { None };
    let merged = note::merge(base.as_ref(), &ours_note, &theirs_note, |b, o, t| {
        merge_text(vault, b, o, t)
    })?;
    if let Some(merged) = merged {
        vault.write_note(&merged)?;
        report.merged.push(merged.meta.title);
        return Ok(());
    }

    let copy = conflict_copy(&ours_note);
    // La copie d'abord : une coupure entre les deux écritures laisse un doublon, jamais un trou.
    vault.write_note(&copy)?;
    vault.write_atomic(path, &theirs)?;
    report.conflicts.push(Conflict {
        title: ours_note.meta.title,
        original: ours_note.meta.id,
        copy: copy.meta.id,
    });
    Ok(())
}

/// Fusion champ par champ d'une fiche de carnet ; `None` si les deux côtés l'ont renommée ou si elle est illisible.
/// Pour le reste (rang, icône, couleur, épingle), le distant l'emporte : ça ne vaut pas une mise de côté.
fn merge_notebook(base: &[u8], ours: &[u8], theirs: &[u8]) -> Option<String> {
    type Card = BTreeMap<String, serde_yaml_ng::Value>;
    let parse = |bytes| serde_yaml_ng::from_slice::<Card>(bytes).ok();
    let (base, ours, theirs) = (parse(base)?, parse(ours)?, parse(theirs)?);
    let mut merged = theirs.clone();
    for key in base.keys().chain(ours.keys()) {
        let (base, ours, theirs) = (base.get(key), ours.get(key), theirs.get(key));
        if ours == base || ours == theirs {
            continue;
        }
        if theirs != base {
            if key == "title" {
                return None;
            }
            if key == "deleted" {
                // Supprimé des deux côtés : la première date, pour que toutes ses notes en reviennent avec lui.
                match (
                    ours.and_then(|date| date.as_str()),
                    theirs.and_then(|date| date.as_str()),
                ) {
                    (Some(ours), Some(theirs)) => merged.insert(key.clone(), ours.min(theirs).into()),
                    _ => merged.remove(key),
                };
            }
            continue;
        }
        match ours {
            Some(value) => merged.insert(key.clone(), value.clone()),
            None => merged.remove(key),
        };
    }
    serde_yaml_ng::to_string(&merged).ok()
}

fn blob(vault: &Vault, stage: u8, path: &str) -> Result<Vec<u8>> {
    vault.git().run(["show", &format!(":{stage}:{path}")])
}

/// Fusion ligne à ligne ; `None` si les deux côtés ont touché le même passage.
pub(crate) fn merge_text(vault: &Vault, base: &str, ours: &str, theirs: &str) -> Result<Option<String>> {
    let dir = tempfile::tempdir_in(vault.local(""))?;
    let write = |name: &str, content: &str| -> Result<String> {
        let path = dir.path().join(name);
        fs::write(&path, content)?;
        Ok(path.to_string_lossy().into_owned())
    };
    let (ours, base, theirs) = (write("ours", ours)?, write("base", base)?, write("theirs", theirs)?);
    let output = vault.git().output(["merge-file", "-p", &ours, &base, &theirs])?;
    match output.status.code() {
        Some(0) => Ok(Some(String::from_utf8(output.stdout)?)),
        Some(1..=127) => Ok(None), // nombre de passages en conflit
        _ => bail!("git merge-file : {}", stderr(&output)),
    }
}

#[cfg(test)]
mod tests {
    use std::process::Command;
    use std::sync::atomic::{AtomicBool, Ordering};

    use super::Alone;

    #[test]
    fn la_place_est_libre_des_la_fin_meme_si_git_se_lance_ailleurs() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sync.lock");
        let done = AtomicBool::new(false);
        let refused = std::thread::scope(|scope| {
            for _ in 0..3 {
                scope.spawn(|| {
                    while !done.load(Ordering::Relaxed) {
                        Command::new("git").arg("--version").output().unwrap();
                    }
                });
            }
            let refused = (0..5_000).filter(|_| Alone::take(&path).is_err()).count();
            done.store(true, Ordering::Relaxed);
            refused
        });
        assert_eq!(refused, 0);
    }
}
