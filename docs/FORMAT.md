# Format du dépôt de notes

```
.gitattributes                    fins de ligne LF partout, pièces jointes intactes
meta/vault.yml                    marqueur du coffre et version du format
meta/trash.yml                    durée de garde de la corbeille
meta/tags.yml                     couleurs choisies pour les tags
meta/keymap.yml                    raccourcis changés, pour tous les PC
meta/conflicts/                   versions locales mises de côté (carnets, configuration)
profiles/<slug>.yml               un profil : `title` et `color`
notebooks/<slug>.yml              un carnet = un fichier ; le renommer ne change que `title`
notes/<année>/<ULID>.md           une note = un fichier
assets/<2 premiers car.>/<sha256>.<ext>   pièces jointes, nommées par leur contenu
```

**Le chemin d'une note ne change jamais.** Il ne dépend que de son identifiant : ni le titre ni le carnet n'y figurent.
Renommer ou déplacer une note ne casse donc aucun lien et ne peut pas entrer en conflit avec une modification faite
ailleurs. La contrepartie : les noms de fichiers ne sont pas parlants quand on parcourt le dépôt sur github.com.

## Note

Exemple complet, vérifié par les tests : [exemple-note.md](exemple-note.md).

| Clé | Obligatoire | Rôle |
|---|---|---|
| `id` | oui | ULID, identique au nom du fichier |
| `title` | oui | |
| `created`, `updated` | oui | UTC, RFC 3339 |
| `notebook` | non | slug d'un fichier de `notebooks/` |
| `profile` | non | slug d'un fichier de `profiles/` ; absent : `perso` |
| `tags` | non | liste |
| `pinned` | non | `true` : en tête de son carnet et de toutes les notes |
| `checklist` | non | `true` : liste à part, ses cases sans échéance ni rappel ne se mêlent pas aux todos |
| `conflict_of` | non | sur une copie de conflit : `id` de l'original |
| `deleted` | non | UTC, RFC 3339 : dans la corbeille depuis cette date |
| `source_url` | non | page d'origine d'une note importée de Joplin |

Les clés inconnues sont conservées. Une valeur numérique doit être citée (`title: "2027"`).

- **Lien vers une note** : `[Titre](../<année>/<ULID>.md)`. Cliquable aussi sur github.com.
- **Pièce jointe** : `![alt](../../assets/3f/3fa9….png)`. Deux PC qui ajoutent la même image produisent le même
  fichier. GitHub refuse les fichiers de plus de 100 Mo ; l'application avertit dès 10 Mo.

## Profils

`perso` est le profil d'office : ses notes et ses carnets n'ont pas de clé `profile`, et sa fiche n'existe que si on l'a
renommé ou recoloré. Un carnet appartient à un seul profil, écrit dans son fichier ; deux profils peuvent avoir chacun un
carnet du même nom. Couleurs : `teal`, `blue`, `violet`, `pink`, `red`,
`orange`, `yellow`, `lime`, `green`.

## Carnets

| Clé | Obligatoire | Rôle |
|---|---|---|
| `title` | oui | |
| `profile` | non | absent : `perso` |
| `icon` | non | nom d'une icône de l'application (`house`, `briefcase`…) ou un emoji |
| `color` | non | teinte de l'icône, parmi celles des profils ; absent : tirée du nom de fichier |
| `pinned` | non | `true` : en tête de la liste |
| `order` | non | rang dans le profil, `0` d'office ; à rang égal, ordre alphabétique |
| `deleted` | non | UTC, RFC 3339 : dans la corbeille depuis cette date |

## Tags

Un tag n'existe que par les notes qui le portent. Sa couleur est tirée de son nom, la même sur tous les PC, sans rien
enregistrer. `meta/tags.yml` ne garde que celles choisies à la main : une ligne `tag: couleur` par tag, avec les couleurs
des profils. Deux PC qui changent des tags différents se fusionnent ; pour le même tag, la version distante l'emporte.

## Raccourcis

`meta/keymap.yml` ne garde que les raccourcis changés pour tous les PC : une ligne `identifiant: combinaison`, par exemple
`note.new: Mod+Shift+J`. `Mod` vaut Ctrl, ou ⌘ sur Mac ; `none` désactive. Les identifiants et les touches d'origine sont
dans `app/src/lib/shortcuts.ts`. Une ligne inconnue ou illisible est ignorée, et conservée. La fusion se fait ligne par
ligne, comme pour les tags.

Ceux propres à un PC et son mode, synchronisé ou local, restent dans sa fenêtre (`localStorage`), jamais dans le dépôt. Un
raccourci suit d'abord ce PC, puis `meta/keymap.yml`, puis sa touche d'origine.

## Corbeille

Supprimer une note ou un carnet ajoute `deleted` à son fichier, qui ne bouge pas : la suppression et la restauration se
synchronisent comme toute autre modification. Une note marquée n'est plus trouvée par la recherche, ses todos ne sont
plus listés et ses rappels ne partent plus.

Les notes supprimées avec leur carnet gardent leur clé `notebook`. Restaurer l'une d'elles ramène le carnet.

`meta/trash.yml` contient `days`, le nombre de jours de garde, pour tous les PC : `30` si le fichier manque, `0` pour ne
jamais faire le ménage. Le ménage efface les fichiers trop anciens juste après une synchro réussie, puis envoie le
résultat ; l'historique Git les garde. Les pièces jointes ne sont pas effacées.

## Todos

Une case à cocher Markdown, suivie de jetons facultatifs en texte simple, dans n'importe quel ordre :

```markdown
- [ ] Appeler le plombier p:1 due:2027-01-05T09:30 remind:-1h #maison
```

| Jeton | Valeurs |
|---|---|
| `p:` | `1` (haute) à `3` (basse) |
| `due:` | `AAAA-MM-JJ` ou `AAAA-MM-JJTHH:MM`, heure locale |
| `remind:` | `-30m`, `-2h`, `-1d` avant l'échéance, `-0m` à l'heure dite, ou une date absolue |
| `every:` | `day`, `week` ou `month` ; demande une échéance |
| `done:` | quand il a été coché, comme `due:` ; écrit tout seul, retiré si on décoche |
| `#tag` | |

Cocher un todo répété écrit le suivant sur la ligne au-dessus, à la première échéance après aujourd'hui, et retire
`every:` de celui qui est coché. Le décocher aussitôt retire le suivant. Un todo coché sans `done:` l'a été par une
ancienne version, ou à la main hors de l'app.

Une échéance sans heure compte comme 9 h pour les rappels. Un jeton mal écrit reste affiché dans le texte.

## Conflits

| Situation | Résultat |
|---|---|
| Notes différentes | réunies par Git |
| Même note, passages ou champs différents | fusionnés ; tags ajoutés et retirés des deux côtés |
| Même note, même passage | la version distante garde sa place, la locale devient une nouvelle note `conflict_of` |
| Modifiée d'un côté, mise à la corbeille de l'autre | dans la corbeille, avec la modification |
| Restaurée ou modifiée d'un côté, effacée pour de bon de l'autre | elle reste |
| Note rangée dans un carnet pendant qu'il est supprimé ailleurs | le carnet revient |
| Durée de garde réglée des deux côtés | la distante l'emporte |
| Même carnet, champs différents | fusionnés ; même champ autre que le nom : le distant l'emporte |
| Même carnet renommé des deux côtés | distant conservé, version locale dans `meta/conflicts/` |

Deux lignes voisines comptent comme le même passage : cocher deux todos consécutifs sur deux PC avant toute synchro
produit une copie de conflit.
