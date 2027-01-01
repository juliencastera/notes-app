# Le logo de Notes

Une case coupée en deux : à gauche la liste, à droite le fichier. Une seule coche traverse les deux.

| Fichier | Quand |
| --- | --- |
| `symbol.svg` | le symbole, sur fond clair |
| `logo.svg`, `logo-night.svg` | avec le nom, sur fond clair ou à l'encre |
| `symbol-mono.svg`, `logo-mono.svg` | une seule couleur : impression, ou fond orange du site |
| `icon.svg` | icônes et favicon : la coche y est plus épaisse, calée sur une grille de 16 px |

- **Couleurs** : encre `#0c1e22`, blanc, et l'orange du site `#e2763f`, sur la branche longue de la coche seulement.
- **Marge** : laisse autour du logo au moins la largeur de son contour, deux fois.
- **Taille** : sous 24 px, prends `icon.svg`.
- **À ne pas faire** : arrondir les angles, remplir les deux moitiés de la même couleur, mettre de l'orange ailleurs.

Le nom est tracé : il ne dépend d'aucune police. Après un changement d'`icon.svg`, `pnpm icons` dans `site` refait les
icônes de l'application, du site et des notes partagées.
