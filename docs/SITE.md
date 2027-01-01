# Page de présentation

`site/` construit la page de <https://notes.blinks.dev>. Vite et Svelte rendent le HTML à la construction ; le navigateur ne
reçoit que `src/main.ts`, sans Svelte. La mini-démo lit les phrases avec le code de l'application (`app/src/lib/spoken.ts` et
`tokens.ts`), et la partie sur les thèmes prend leurs vraies couleurs (`themes.ts`).

```powershell
cd site
pnpm install
pnpm dev       # http://localhost:5184
pnpm check
pnpm build     # dist/, avec les copies compressées
pnpm preview   # http://localhost:5185
```

## Direction

- **Idée** : ce qu'il y a à faire reste dans les notes et se lit dans une seule liste. La page montre l'application et, à
  côté, ce qu'elle écrit dans le fichier.
- **Textes** : chaque titre part d'une situation ou de ce qu'on y gagne, jamais du mécanisme. Rien qui ne se vérifie dans
  le code. L'accroche ne dit pas seule ce que fait l'application : la phrase sous elle et le titre de la page
  (`content.ts`) s'en chargent. Elle est aussi dans `page.ts`, le README et `public/partage.jpg`.
- **Couleurs** : l'orange pour la couverture et l'installation, toujours avec un texte à l'encre ; le blanc pour lire ;
  l'encre pour ce qui vit dans le dépôt.
- **Caractères** : Radio Canada Big pour tout le texte. Commit Mono seulement pour un vrai contenu de fichier, une commande
  ou une touche.
- **Grille** : douze colonnes, tout part de la gauche, des filets plutôt que des cartes. Seules les fenêtres de
  l'application et ses pastilles ont des coins arrondis.
- **Mouvement** : rien ne bouge sans qu'on le demande. Un exemple choisi dans la démo s'écrit lettre à lettre ; avec
  « réduire les animations », il apparaît d'un coup. Sans JavaScript, tout se lit.

Les couleurs, les tailles, les espaces et les filets sont dans `crates/server/assets/tokens.css`, que la page partage avec
les notes ouvertes par un lien (`page.css`). Change une valeur là, pas dans une règle. Les polices sont à côté, dans
`crates/server/assets/fonts`.

`404.html` est construite avec la page : le serveur la montre, avec le code 404, pour toute adresse inconnue.

## Images

`pnpm images <dossier>` refait `public/img` et `src/images.json` depuis des captures PNG de l'application, prises à
l'échelle 2 avec un coffre d'exemple. Les noms attendus et les cadrages sont dans `scripts/images.ts` ; un nombre à la fin
d'un nom est la largeur de la fenêtre (`hero-375` : 375 px). `hero` est prise à 1360 × 860, `partage` est une note ouverte
par un lien, à 390 px. Ne prends jamais de capture avec de vraies notes. `pnpm icons` refait toutes les
icônes, application comprise, depuis `brand/icon.svg`.

| Source | Auteur | Licence |
|---|---|---|
| Captures de l'application | ce dépôt | |
| [Lake Annecy, France](https://commons.wikimedia.org/wiki/File:Lake_Annecy,_France_(Unsplash).jpg), dans la note d'exemple | Aurélien, Dare Pixel | CC0 1.0 |
| [Radio Canada Big](https://fonts.google.com/specimen/Radio+Canada+Big), [Commit Mono](https://github.com/eigilnikolajsen/commit-mono) | voir les fichiers `-OFL.txt` | OFL 1.1, dans `crates/server/assets/fonts` |

## Mise en ligne

`notes.blinks.dev` appartient déjà à `notes-server`, qui n'utilise pas la racine. L'image Docker contient donc aussi la page,
et le serveur la montre si `NOTES_SITE=/usr/share/notes-site`. Ses adresses passent devant : `/webhook/github`, `/events`,
`/health`, `/shares`, `/p/…`, `/icon.svg` et `/icon.png`. Ni le DNS ni le proxy ne changent. Retirer la variable et relancer
le conteneur retire la page.

Dans Cloudflare, laisse éteints « Rocket Loader » et « Web Analytics » automatique pour ce domaine : la page refuse tout
script venu d'ailleurs.

Une autre voie : un conteneur de fichiers statiques à part, avec les adresses ci-dessus envoyées à `notes-server` par le
proxy. Elle sépare les deux mises à jour, au prix d'un service de plus et de règles de proxy à tenir à jour.
