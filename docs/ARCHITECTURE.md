# Architecture

```
   PC 1                                             PC 2
 ┌──────────────────────────────┐                 ┌──────────────────┐
 │ App Tauri v2      CLI notes  │                 │  App  /  CLI     │
 │ (Svelte, TipTap)      │      │                 │        │         │
 │       └──────┬────────┘      │                 │        │         │
 │         notes-core           │                 │   notes-core     │
 │        ┌─────┴──────┐        │                 │   ┌────┴────┐    │
 │   clone Git     index SQLite │                 │ clone     index  │
 │  (fait foi)      (jetable)   │                 │                  │
 └────────┬─────────────────▲───┘                 └───┬──────────▲───┘
          │ fetch / push    │                         │          │
          ▼                 │ « il y a du nouveau »   ▼          │
 ┌──────────────────────────┼─────────────────────────────┐      │
 │                  GitHub, dépôt privé                   │      │
 └────────┬─────────────────┼───────────────▲─────────────┘      │
          │ webhook         │               │ fetch, clé en       │
          ▼                 │               │ LECTURE SEULE       │
   proxy HTTPS ───────► ┌───┴───────────────┴─────────────┐      │
                        │  notes-server (TrueNAS)         ├──────┘
                        │  clone · index · planificateur  │
                        └───────┬─────────────────┬───────┘
                                ▼                 ▼
                          Bot Telegram    CalendarProvider (phase 4)
```

## Les trois décisions qui structurent le reste

**1. Les PC parlent directement à GitHub ; le NAS n'est jamais sur le chemin des données.** NAS éteint, on perd les
rappels et la synchro immédiate, pas la synchro.

**2. Pas de verrou sur le NAS.** GitHub n'accepte un push que s'il prolonge la branche : c'est déjà le verrou. Le PC
qui perd la course récupère, fusionne et repousse. Un verrou central ajouterait une panne possible sans rien protéger
de plus. Il ne reste que deux verrous de fichier sur chaque PC, entre l'app et la CLI.

**3. Fusion plutôt que rebase.** Un rebase rejoue chaque commit local et peut redemander le même conflit plusieurs
fois. Une fusion le résout une fois, et n'altère jamais un commit existant.

## Choix techniques

| Sujet | Choix | Pourquoi |
|---|---|---|
| Bureau | Tauri 2.x | WebView du système. La v3 est encore en alpha. |
| Interface | Svelte 5 | Peu de code embarqué. TipTap s'utilise sans adaptateur ; Solid 2 est encore très récent. |
| Cœur | Rust, partagé app / CLI / serveur | Une seule implémentation du format et de la fusion. |
| Git | binaire `git` du système | Réutilise Git Credential Manager : aucun jeton stocké par l'app. Contrepartie : git doit être installé. |
| Index | SQLite FTS5 | Insensible aux accents, reconstruit depuis les fichiers. |
| Texte riche | TipTap 3 + marked | Voir ci-dessous. |
| Source Markdown | CodeMirror 6 | |
| Serveur | Rust, axum | Un binaire et une image légers pour un petit NAS. |

## Éditeur : Markdown ⇄ texte riche

Le Markdown est le seul format stocké. Mais convertir toute la note à chaque bascule l'abîme : mesuré avec
`@tiptap/markdown` 3.35.3, hors navigateur et sans extension image, sur 20 constructions courantes, **13 reviennent
modifiées**. Certaines ne sont que reformatées (`*` en `-`, tableaux réalignés), d'autres cassées (notes de bas de
page, formules et HTML échappés).

Règle retenue : **un bloc auquel on n'a pas touché est réécrit octet pour octet.**

1. Le frontmatter n'entre jamais dans l'éditeur.
2. `marked` découpe le corps en blocs. Recollés, ils redonnent exactement la source (20 cas sur 20).
3. Chaque bloc du mode riche garde sa source d'origine. À l'enregistrement, seuls les blocs modifiés sont reconvertis.
4. Avant d'ouvrir un bloc en texte riche, on vérifie qu'un aller-retour n'en perd aucun caractère. Sinon (HTML,
   définitions de liens) il devient un bloc protégé, modifiable en source sur place.

Limite assumée : modifier un bloc en mode riche peut en normaliser l'écriture. `app/tests/lossless.test.ts` contient le
corpus d'allers-retours.

## Interface instantanée

**Un clic change l'écran tout de suite, le disque suit.** En cas d'échec, on revient en arrière et on le dit.

- `store.svelte.ts` tient la liste, les todos et les notes ouvertes. Une nouvelle note reçoit son identifiant dans
  l'interface, sans attendre Rust. Survoler une note la charge d'avance.
- `session.svelte.ts` tient une note ouverte : le texte de départ et celui qu'on écrit. À l'enregistrement, Rust compare
  les deux avec le fichier : si la CLI ou une synchro l'a changé entre-temps, il fusionne, ou crée une copie de conflit.
- Un skeleton n'apparaît que si la donnée n'est pas déjà là. Pour une note, le titre s'affiche aussitôt et seul le texte
  attend.
- La liste ne dessine que les lignes visibles.

## Synchro automatique

- `autosync.ts` décide du moment : 10 s après la dernière modification et au plus une minute si on écrit sans s'arrêter,
  chaque minute au premier plan, toutes les 5 min sinon. Hors ligne, les essais s'espacent jusqu'à 5 min.
- Elle ne montre jamais de fenêtre de connexion : si GitHub la demande, l'indicateur passe à « Non synchronisé » et c'est
  Ctrl+S qui l'ouvre.
- Un changement reçu pendant qu'on lit ou qu'on écrit ne déplace ni le curseur ni la page (`carry` dans `diff.ts`).
- À la fermeture, la fenêtre disparaît aussitôt et l'envoi se termine derrière elle, 15 s au plus. S'il échoue, tout est
  commité sur le PC et partira au prochain lancement.
- Un `index.lock` laissé par une coupure de courant est levé au bout de 5 min.

## Import Joplin

Lu directement dans la base SQLite de Joplin, en lecture seule. L'identifiant de chaque note se déduit de celui de
Joplin : relancer l'import, même depuis un autre PC, n'écrase rien et ne crée aucun doublon. Une note importée puis
supprimée ici revient en revanche si on relance l'import. Les sous-carnets deviennent « Parent / Enfant ». Ne sont pas
repris : la corbeille, les copies de conflit de Joplin et les notes encore chiffrées, ces dernières étant signalées.

## Serveur et rappels (phase 3)

- **Réveil** : webhook GitHub signé (HMAC), et interrogation toutes les 5 min si un webhook se perd. Les PC gardent une
  connexion SSE pour apprendre qu'il y a du nouveau, et se synchronisent aussi au démarrage et après chaque pause de
  frappe.
- **Rappels** : `remind_at` est déjà calculé par le cœur. Le serveur note chaque envoi dans son propre journal SQLite
  (note + texte + heure), donc un redémarrage ne renvoie rien et un rappel manqué pendant un arrêt part au retour.
- **Droits** : clé de déploiement en lecture seule. Cocher un todo depuis Telegram demanderait l'écriture : à décider
  à ce moment-là.
- **Déploiement** : image construite sur le PC et poussée dans un registre privé, secrets uniquement sur le NAS. Pas de
  bleu/vert ni de Postgres : deux planificateurs actifs doubleraient les rappels, et une coupure de quelques secondes
  ne se voit pas.

Les notes sont en clair sur GitHub et sur le NAS : un dépôt privé n'est pas chiffré.

### Google Agenda

```rust
trait CalendarProvider {
    async fn upsert(&self, reminder: &Reminder) -> Result<ExternalId>;
    async fn remove(&self, id: &ExternalId) -> Result<()>;
}
```

Sens unique d'abord (note → agenda), ce qui couvre l'essentiel. Le retour agenda → note est le vrai coût : jetons
OAuth à renouveler, notifications Google à réabonner, et une nouvelle source de conflits.

## Plan

| Phase | Contenu | Terminé quand |
|---|---|---|
| **1. MVP** | *Fait, à éprouver au quotidien.* App Tauri : liste, éditeur double mode, recherche, vue todos, thèmes, raccourcis, pièces jointes | Tu y écris tes notes tous les jours, et le corpus d'allers-retours passe |
| **2. CLI et conflits** | *Fait, à éprouver au quotidien.* Synchro automatique, écran de comparaison des conflits, import Joplin | Deux PC utilisés une semaine sans intervention |
| **3. NAS et Telegram** | `notes-server`, script de déploiement, webhook, rappels | Un rappel arrive à l'heure, et une seule fois, même après un redémarrage |
| **4. Finition** | *Installeurs faits (release-please).* Reste : mise à jour depuis l'app, essai Google Agenda en sens unique | Décision prise sur l'agenda |
