---
name: Notes
description: Le site public de Notes et les pages des notes partagées
colors:
  orange: "#e2763f"
  orange-wash: "#fce9e0"
  ink: "#0c1e22"
  ink-raised: "#16303a"
  ink-line: "#35505a"
  ice: "#b0c4c9"
  paper: "#ffffff"
  mist: "#eef3f4"
  slate: "#475a5f"
  line: "#c6d1d3"
  chip-violet-ink: "oklch(0.42 0.11 300)"
  chip-violet-wash: "oklch(0.925 0.05 300)"
  chip-teal-ink: "oklch(0.42 0.11 212)"
  chip-teal-wash: "oklch(0.925 0.05 212)"
  chip-red-ink: "oklch(0.42 0.11 25)"
  chip-red-wash: "oklch(0.925 0.05 25)"
  chip-amber-ink: "oklch(0.42 0.11 55)"
  chip-amber-wash: "oklch(0.925 0.05 55)"
  chip-blue-ink: "oklch(0.42 0.11 258)"
  chip-blue-wash: "oklch(0.925 0.05 258)"
typography:
  cover:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(2.5rem, min(12.5vw, 1.6rem + 6.9vw), 6rem)"
    fontWeight: 600
    lineHeight: 0.96
    letterSpacing: "-0.035em"
  cover-beside:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "min(7.5vw, 6rem)"
    fontWeight: 600
    lineHeight: 0.96
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(2.125rem, 1.45rem + 2.9vw, 3.75rem)"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.025em"
  sub:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(1.75rem, 1.35rem + 1.7vw, 2.75rem)"
    fontWeight: 600
    lineHeight: 1.06
    letterSpacing: "-0.025em"
  phrase:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(1.5rem, 1.2rem + 1.2vw, 2rem)"
    fontWeight: 500
    lineHeight: 1.3
  head:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(1.3125rem, 1.2rem + 0.5vw, 1.625rem)"
    fontWeight: 600
    lineHeight: 1.22
  lead:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "clamp(1.1875rem, 1.12rem + 0.3vw, 1.375rem)"
    fontWeight: 400
    lineHeight: 1.45
  body:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  small:
    fontFamily: "Radio Canada Big, Radio Canada Big de secours, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 400
    lineHeight: 1.55
  code:
    fontFamily: "Commit Mono, ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.55
rounded:
  window: "0.625rem"
  chip: "0.3125rem"
  key: "0.1875rem"
spacing:
  s1: "0.25rem"
  s2: "0.5rem"
  s3: "0.75rem"
  s4: "1rem"
  s5: "1.5rem"
  s6: "2rem"
  s7: "3rem"
  s8: "4rem"
  s9: "6rem"
  s10: "clamp(4.5rem, 2.5rem + 7.5vw, 9rem)"
  gutter: "clamp(1.25rem, 4.5vw, 4rem)"
components:
  button:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    padding: "0.75rem 1.5rem"
    height: "3rem"
  button-hover:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
  button-active:
    backgroundColor: "{colors.orange-wash}"
    textColor: "{colors.ink}"
  button-night:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.ink}"
  field-password:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    padding: "0 1rem"
    height: "3rem"
  field-phrase:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.phrase}"
    padding: "0.75rem 1rem"
  field-error:
    backgroundColor: "{colors.orange-wash}"
    textColor: "{colors.ink}"
    padding: "0.5rem 1rem"
  checkbox:
    backgroundColor: "{colors.paper}"
    size: "1.25rem"
  checkbox-checked:
    backgroundColor: "{colors.ink}"
    size: "1.25rem"
  chip-date:
    backgroundColor: "{colors.chip-violet-wash}"
    textColor: "{colors.chip-violet-ink}"
    rounded: "{rounded.chip}"
    padding: "0.1em 0.4em"
  chip-tag:
    backgroundColor: "{colors.chip-teal-wash}"
    textColor: "{colors.chip-teal-ink}"
    rounded: "{rounded.chip}"
    padding: "0.1em 0.4em"
  chip-shared:
    backgroundColor: "{colors.mist}"
    textColor: "{colors.slate}"
    rounded: "{rounded.key}"
    padding: "0.1em 0.4em"
  chip-shared-p1:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.ink}"
    rounded: "{rounded.key}"
    padding: "0.1em 0.4em"
  file-line:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.mist}"
    typography: "{typography.code}"
    padding: "1.2rem 1.5rem"
---

# Design System: Notes

## Overview

**Creative North Star: "La ligne et son fichier"**

Ce que l'application affiche est posé à côté de ce qu'elle écrit dans le fichier. La liste est sur papier blanc, le fichier sur encre. L'orange ouvre la page et la referme. Le reste est du texte, aligné à gauche, séparé par des filets.

Le système couvre la page d'accueil et la page 404 (`site/src`), ainsi que les pages des notes partagées (`crates/server/src/page.rs` et `crates/server/assets/page.css`). Les valeurs vivent dans `crates/server/assets/tokens.css`. L'en-tête de ce document les recopie : en cas d'écart, `tokens.css` fait foi. L'application de bureau (`app/`) a ses propres thèmes et n'est pas concernée.

Le site est toujours clair. Les pages partagées suivent le réglage clair ou sombre du système.

**Key Characteristics:**
- Un orange sourd en grandes surfaces, avec du texte à l'encre.
- Une grille de douze colonnes, tout part de la gauche.
- Des filets et des angles droits. Ni cartes, ni ombres.
- De vraies captures de l'application et de vrais contenus de fichier.
- Aucun mouvement sans un geste du visiteur.

## Colors

Une seule couleur vive, une encre bleu-vert très sombre, du blanc pour lire, et des gris froids de la même famille que l'encre.

### Primary
- **Orange de couverture** (#e2763f) : fond de la couverture, du bloc d'installation, de la page 404, des pages partagées sans note à lire et du pied d'une note partagée. Sert aussi au soulignement des liens, à la sélection et, sur l'encre, aux jetons d'un todo et au fichier ouvert.
- **Orange lavé** (#fce9e0) : ligne survolée dans la démo, bouton enfoncé, message d'erreur, priorité P2 d'une note partagée.

### Neutral
- **Encre** (#0c1e22) : texte, boutons, filets forts, et fond de ce qui vit dans les fichiers ou le dépôt. C'est aussi le fond du pied de page du site, et celui des pages partagées la nuit.
- **Encre relevée** (#16303a) : fichier ouvert et ligne survolée sur l'encre. La nuit, fond du code et du pied d'une note partagée.
- **Filet d'encre** (#35505a) : séparations sur l'encre.
- **Glace** (#b0c4c9) : texte secondaire sur l'encre.
- **Papier** (#ffffff) : fond de lecture et fond des champs.
- **Brume** (#eef3f4) : texte courant sur l'encre. Fond du code et des pastilles d'une note partagée.
- **Ardoise** (#475a5f) : texte secondaire sur le blanc, todo fait.
- **Filet** (#c6d1d3) : séparations sur le blanc.

### Pastilles
Les pastilles du site reprennent les teintes du thème clair de l'application : une teinte, deux tons, un pour le texte et un pour le fond. Violet pour une date, un rappel ou une répétition. Bleu-vert pour un tag. Rouge, ambre et bleu pour les priorités 1, 2 et 3.

### Named Rules
**Règle de l'encre sur l'orange.** Un texte posé sur l'orange est à l'encre, jamais en blanc : l'encre y atteint un contraste de 5,6:1, le blanc seulement 3,0:1. Un bouton à l'encre peut porter du texte blanc, même sur un bloc orange.

**Règle du dépôt.** Un grand bloc d'encre dans le contenu montre ce qui vit dans un fichier ou dans le dépôt. L'encre sert aussi aux boutons, aux cases cochées et au pied de page.

**Règle de la nuit.** Seules les pages partagées ont un mode sombre. L'encre y remplace le blanc et l'orange des fonds. L'orange passe au titre des pages de couverture et au bouton.

**Exception des thèmes.** La section des thèmes du site prend les couleurs de l'application, lues dans `app/src/lib/themes.ts`. Aucune autre section ne change de palette.

## Typography

**Display Font:** Radio Canada Big (à défaut : Arial ajusté, puis system-ui)
**Body Font:** Radio Canada Big
**Label/Mono Font:** Commit Mono (à défaut : ui-monospace, Cascadia Mono, Consolas)

**Character:** Une seule linéale pour tout dire, serrée et grasse dans les grands titres, régulière dans le texte. La chasse fixe signale un contenu de fichier, une commande ou une touche.

### Hierarchy
- **Cover** (600, 40 à 96 px, 0.96) : titre de couverture, titre d'installation, page 404, pages partagées sans note. La variante `cover-beside` sert quand le titre partage sa ligne avec un texte.
- **Title** (600, 34 à 60 px, 1.06) : titres de section et titre d'une note partagée.
- **Sub** (600, 28 à 44 px, 1.06) : titres de section placés à côté d'une image ou d'une liste.
- **Phrase** (500, 24 à 32 px, 1.3) : la phrase tapée dans la démo.
- **Head** (600, 21 à 26 px, 1.22) : sous-titres, et titres de niveau 2 dans une note partagée.
- **Lead** (400, 19 à 22 px, 1.45 sur le site, 1.55 sur les pages partagées) : texte d'introduction. En 600 : questions, nom de la marque et titres de niveau 3 d'une note.
- **Body** (400, 17 px, 1.55) : texte courant, 40rem de large au plus.
- **Small** (400, 15 px) : dates, légendes, mentions, tableaux d'une note partagée.
- **Code** (400, 14 px, 1.55) : Commit Mono.

### Named Rules
**Règle de la chasse fixe.** Commit Mono est réservé à un vrai contenu de fichier, un chemin, une commande ou une touche. Jamais pour décorer un titre ou un libellé.

**Règle des coupes.** Les titres s'équilibrent (`text-wrap: balance`). Un titre de plusieurs phrases se coupe de préférence entre elles.

## Layout

Le contenu tient dans 90rem, avec une marge latérale de 20 à 64 px. Les sections du site utilisent douze colonnes et une gouttière de 1.5rem. Les partages sont inégaux : 7 et 5, 7 et 4, 4 et 8. Un texte court s'aligne souvent sur le bas de son voisin. Les sections sont séparées par 72 à 144 px.

Une note partagée n'a pas douze colonnes. Le titre occupe toute la ligne, puis la date va dans une marge de 14rem et le texte à côté, sur 40rem. Son bord gauche est celui du site. Sous 60rem, tout s'empile.

Le site change à deux largeurs :
- **Jusqu'à 999 px** : les colonnes s'empilent. La fenêtre de couverture garde une largeur de 68.75rem et sort de l'écran par la droite, pour rester lisible.
- **Jusqu'à 699 px** : une seule colonne, des captures cadrées pour le téléphone, des boutons sur toute la largeur. La démo, le fichier ouvert et deux captures vont d'un bord à l'autre. Le bouton de téléchargement passe avant l'exemple.

Sur les pages partagées, le bouton du mot de passe prend toute la largeur jusqu'à 30rem.

La fenêtre de l'application chevauche la couverture orange et la page blanche.

## Elevation & Depth

Le système est plat : aucune ombre portée par la page. Les ombres visibles sont celles de l'application, dans ses captures. La profondeur vient des aplats de couleur, des filets, et de la fenêtre qui chevauche la couverture.

### Named Rules
**Règle du filet.** Deux contenus se séparent par un filet de 1px. Un cadre, un champ ou le haut d'un groupe prend un filet de 2px à l'encre. Deux cadres gardent 1px : les captures, et le fichier ouvert sur l'encre.

## Shapes

Les angles sont droits : boutons, champs, cases, cadres, photos. Trois arrondis existent :
- **Fenêtre** (0.625rem) : les captures de l'application et de la note partagée, avec un filet d'encre de 1px.
- **Pastille** (0.3125rem) : les dates, tags et priorités du site.
- **Petit arrondi** (0.1875rem) : le code dans le texte et les pastilles d'une note partagée.

Le bouton radio des thèmes est rond, comme un bouton radio. Les touches du tableau des raccourcis n'ont ni fond, ni cadre, ni arrondi. Sur téléphone, les captures qui vont d'un bord à l'autre perdent leur arrondi.

La marque est une case coupée en deux, la liste à gauche et le fichier à droite, traversée par une seule coche. Sur l'orange et sur les notes partagées, elle est d'une seule couleur, celle du texte voisin. Sur l'encre du site, le papier est blanc et la branche longue de la coche est orange. Les fichiers et leurs règles sont dans `brand/`.

## Components

### Buttons
Un aplat d'encre, net et sans effet.
- **Shape:** angles droits, 3rem de haut au moins, filet de 2px à l'encre.
- **Primary:** texte blanc en 600 sur encre, marge intérieure de 0.75rem et 1.5rem.
- **Hover / Focus:** au survol, les couleurs s'inversent en 0.16s. Enfoncé, le fond devient orange lavé. Au clavier, un contour de 2px à 0.25rem du bord.
- **Nuit, pages partagées :** fond orange, texte à l'encre.
- Il n'y a pas de bouton secondaire. Une action moins importante est un lien souligné.

### Links
Soulignement orange de 2px, qui prend la couleur du texte au survol. Sur l'orange, le soulignement est à l'encre et double d'épaisseur au survol.

### Chips
- **Sur le site :** texte foncé sur fond pâle de la même teinte, comme dans l'application.
- **Sur une note partagée :** ardoise sur brume. P1 est sur orange et P2 sur orange lavé, à l'encre et en 600.
- **Dans une ligne de fichier :** ni fond ni arrondi, le jeton est écrit en orange sur l'encre.

### Cards / Containers
Pas de cartes. Trois cadres montrent une correspondance ou un fichier : l'exemple de la couverture, la démo et le fichier ouvert. Ils ont des angles droits, un filet, et des lignes séparées par un filet de 1px.

### Inputs / Fields
- **Mot de passe :** fond blanc, filet de 2px, angles droits, 3rem de haut, collé au bouton. Curseur orange. Au focus, le filet double d'épaisseur.
- **Phrase de la démo :** même cadre, texte en taille Phrase. La date comprise est soulignée d'orange (0.25rem).
- **Erreur :** une bande orange lavé entre le libellé et le champ, texte à l'encre en 500.
- **Case :** carré de 1.25rem, filet de 2px. Cochée, elle se remplit à l'encre avec une coche dessinée. Le texte est barré, en ardoise.

### Navigation
Le nom à gauche, les liens à droite, en 500, sur l'orange. Les liens ne se soulignent qu'au survol. Sous 700 px, il ne reste que « Questions » et « Installer ». Le menu n'est pas collé au haut de l'écran.

### La ligne en double
Le composant qui porte l'idée. À gauche, le todo tel que la liste le montre. À droite, la même ligne telle qu'elle est dans le fichier, en Commit Mono sur encre. Au survol ou au focus, les deux côtés s'éclairent. Sur téléphone, la ligne du fichier passe juste dessous.

### La fenêtre de l'application
Une vraie capture, avec son arrondi, un filet d'encre et aucune ombre. Dans la section des thèmes, elle garde sa taille et sort de la page par la droite.

### Tableaux
Des filets horizontaux seulement : 2px à l'encre sous les en-têtes ou en haut du groupe, 1px entre les lignes. Texte à gauche par défaut.

### Mouvement
Les changements de couleur durent 0.16s. Changer de thème découvre la nouvelle capture en 0.5s. Un todo ajouté arrive sur fond orange, qui s'efface en 0.9s. Un exemple choisi s'écrit lettre à lettre. Un lien vers une section fait défiler la page en douceur. Tout cela suit un geste du visiteur. Avec « réduire les animations », les changements sont immédiats.

## Do's and Don'ts

### Do:
- **Do** : mettre le texte à l'encre (#0c1e22) sur l'orange (#e2763f).
- **Do** : changer une couleur, une taille ou un espacement dans `tokens.css`, puis reporter la valeur ici.
- **Do** : montrer une vraie capture ou un vrai contenu de fichier, avec des notes d'exemple.
- **Do** : aligner à gauche et séparer par un filet.
- **Do** : garder des cibles de 3rem pour les boutons, les champs et la navigation principale.
- **Do** : vérifier une page partagée de jour et de nuit, et le site sans JavaScript.
- **Do** : rendre le focus visible avec un contour de 2px.

### Don't:
- **Don't** : écrire en blanc directement sur l'orange.
- **Don't** : utiliser Commit Mono pour un titre, un libellé ou un effet.
- **Don't** : ranger le contenu dans des cartes arrondies ou ajouter des ombres.
- **Don't** : arrondir un bouton, un champ ou un cadre.
- **Don't** : lancer un mouvement au chargement ou au défilement.
- **Don't** : employer les couleurs des thèmes de l'application hors de la section qui les montre. Les pastilles du site sont le seul autre emprunt.
