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

- **Idée** : la page se coche. Chaque partie est un todo, avec sa case dans la marge ; elle se coche à la lecture. Le
  dernier, « Installer Notes », reste à faire.
- **Couleurs** : le pétrole, la feuille et le rabat de l'icône. Le jaune est réservé à ce que Notes a compris et à l'action
  à faire : ne l'utilise pour rien d'autre.
- **Caractères** : Anybody, large et carré comme l'icône, pour l'écran ; Commit Mono pour ce qui est écrit dans le fichier.
- **Grille** : tout part de la gauche, les cases pendent dans une colonne à elles.
- **Mouvement** : le pli. Une feuille s'ouvre depuis son coin plié. Le défilement reste celui du navigateur, et rien
  n'attend JavaScript pour être lisible. Avec « réduire les animations », tout est en place dès le départ.

## Images

`pnpm images <dossier>` refait `public/img` et `src/images.json` depuis des captures PNG de l'application, prises à
1280 × 800 et 554 × 700, à l'échelle 2, avec un coffre d'exemple. Les noms attendus sont dans `scripts/images.ts`. Ne prends
jamais de capture avec de vraies notes. `pnpm icons` refait les icônes depuis celle de l'application.

| Source | Auteur | Licence |
|---|---|---|
| Captures de l'application | ce dépôt | |
| [Lake Annecy, France](https://commons.wikimedia.org/wiki/File:Lake_Annecy,_France_(Unsplash).jpg), dans la note d'exemple | Aurélien, Dare Pixel | CC0 1.0 |
| [Anybody](https://github.com/Etcetera-Type-Co/Anybody), [Commit Mono](https://github.com/eigilnikolajsen/commit-mono) | The Anybody Project Authors, Eigil Nikolajsen | OFL 1.1, dans `public/fonts` |

## Mise en ligne

`notes.blinks.dev` appartient déjà à `notes-server`, qui n'utilise pas la racine. L'image Docker contient donc aussi la page,
et le serveur la montre si `NOTES_SITE=/usr/share/notes-site`. Ses adresses passent devant : `/webhook/github`, `/events`,
`/health`, `/shares`, `/p/…`, `/icon.svg` et `/icon.png`. Ni le DNS ni le proxy ne changent. Retirer la variable et relancer
le conteneur retire la page.

Dans Cloudflare, laisse éteints « Rocket Loader » et « Web Analytics » automatique pour ce domaine : la page refuse tout
script venu d'ailleurs.

Une autre voie : un conteneur de fichiers statiques à part, avec les adresses ci-dessus envoyées à `notes-server` par le
proxy. Elle sépare les deux mises à jour, au prix d'un service de plus et de règles de proxy à tenir à jour.
