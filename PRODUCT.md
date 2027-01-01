# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Des francophones à l'aise avec un PC, qui écrivent au clavier toute la journée, chez eux et au travail, et qui viennent
souvent de Joplin. Ils savent ce qu'est un dépôt GitHub ; certains font tourner un serveur chez eux. Ils veulent
retrouver les mêmes notes et les mêmes todos sur plusieurs PC, sans confier leurs textes à un service de plus.
*(Déduit du dépôt et des demandes du propriétaire, pas d'une étude.)*

Second public : la personne qui reçoit le lien d'une note partagée. Elle ne connaît pas Notes et veut juste lire.

## Product Purpose

Une application de bureau légère pour noter vite et retrouver tout, au bureau comme à la maison. Elle réussit quand on
l'oublie : elle s'ouvre, on écrit, c'est rangé et synchronisé.

## Positioning

**Le besoin** : ce qu'il y a à faire naît dans les notes (une réunion, des travaux, un voyage) et s'y perd, ou se recopie
dans une todo-list à part. **La différence** : un todo reste une ligne de sa note, et toutes ces lignes se lisent dans une
seule liste, par date. Accroche : « Tu l'avais noté. Tu as oublié de le faire. »

Une note est un fichier Markdown, et un todo est une ligne de ce fichier. L'application montre la ligne mise en forme ; le
fichier, lui, reste lisible partout. La synchronisation passe par le dépôt GitHub privé de l'utilisateur : il n'y a ni
compte Notes, ni service Notes.

## Operating Context

- Windows, Debian 12 et Ubuntu 22.04 ou plus récent ; git doit être installé.
- Le serveur `notes-server` est facultatif, chez soi, avec Docker : rappels Telegram, arrivée immédiate des changements,
  notes partagées par un lien.
- `notes.blinks.dev` sert à la fois la page d'accueil (`site/`) et les notes partagées (`crates/server/src/page.rs`).

## Capabilities and Constraints

- Éditeur mis en forme ou Markdown, todos avec échéance, rappel, priorité et répétition, phrases comprises (« demain
  9h »), liens entre notes, carnets, tags, profils Perso et Pro, versions précédentes, corbeille, comparaison des
  conflits, sept thèmes, raccourcis réglables, import Joplin, ligne de commande, interface en français et en anglais.
- Pas d'application mobile ni Mac. Notes non chiffrées. Installeur Windows non signé, mises à jour signées.
- Une note partagée ne contient pas de JavaScript ; son lien expire et peut avoir un mot de passe.

## Brand Commitments

- Le nom « Notes », l'icône (une case coupée en deux, traversée par une coche ; voir `brand/`), le tutoiement, des phrases courtes et factuelles.
- Le propriétaire a refusé la première page : trop « générée », pas assez professionnelle. Ni gadget, ni effet gratuit.

## Evidence on Hand

- L'application elle-même et des notes d'exemple ; le code de lecture des phrases (`app/src/lib/spoken.ts`).
- Absents, à ne pas inventer : nombre d'utilisateurs, avis, clients, prix, licence du dépôt.

## Product Principles

1. Montrer l'application et ses fichiers plutôt que les décrire.
2. Dire ce qu'elle ne fait pas aussi clairement que ce qu'elle fait.
3. Le texte de l'utilisateur lui appartient : rien ne doit le cacher ni le retenir.

## Accessibility & Inclusion

WCAG 2.2 AA, clavier complet, mouvement réduit respecté, lisible sans JavaScript.
