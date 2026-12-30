# Format du dépôt de notes

```
.gitattributes                    fins de ligne LF partout, pièces jointes intactes
meta/vault.yml                    marqueur du coffre et version du format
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
| `conflict_of` | non | sur une copie de conflit : `id` de l'original |
| `source_url` | non | page d'origine d'une note importée de Joplin |

Les clés inconnues sont conservées. Une valeur numérique doit être citée (`title: "2027"`).

- **Lien vers une note** : `[Titre](../<année>/<ULID>.md)`. Cliquable aussi sur github.com.
- **Pièce jointe** : `![alt](../../assets/3f/3fa9….png)`. Deux PC qui ajoutent la même image produisent le même
  fichier. GitHub refuse les fichiers de plus de 100 Mo ; l'application avertit dès 10 Mo.

## Profils

`perso` est le profil d'office : ses notes et ses carnets n'ont pas de clé `profile`, et sa fiche n'existe que si on l'a
renommé ou recoloré. Un carnet appartient à un seul profil, écrit dans son fichier ; deux profils peuvent avoir chacun un
carnet du même nom. Couleurs : `teal`, `violet`, `green`, `blue`, `pink`.

## Carnets

| Clé | Obligatoire | Rôle |
|---|---|---|
| `title` | oui | |
| `profile` | non | absent : `perso` |
| `icon` | non | nom d'une icône de l'application (`house`, `briefcase`…) ou un emoji |
| `color` | non | teinte de l'icône, parmi celles des profils |
| `pinned` | non | `true` : en tête de la liste |
| `order` | non | rang dans le profil, `0` d'office ; à rang égal, ordre alphabétique |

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
| Modifiée d'un côté, supprimée de l'autre | la modification l'emporte |
| Même carnet, champs différents | fusionnés ; même champ autre que le nom : le distant l'emporte |
| Même carnet renommé des deux côtés | distant conservé, version locale dans `meta/conflicts/` |

Deux lignes voisines comptent comme le même passage : cocher deux todos consécutifs sur deux PC avant toute synchro
produit une copie de conflit.
