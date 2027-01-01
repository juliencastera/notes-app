/** Ce que la page dit à plusieurs endroits : à l'écran, et aux moteurs de recherche. */

export const SITE = "https://notes.blinks.dev";
export const REPO = "https://github.com/juliencastera/notes-app";
export const DOWNLOAD = `${REPO}/releases/latest`;

export const TITLE = "Notes : tout ce que tu as noté à faire, dans une seule liste";
export const DESCRIPTION =
  "Notes réunit les cases à cocher de toutes tes notes dans une liste rangée par date. Pour Windows, Debian et Ubuntu, synchronisé entre tes PC par ton GitHub.";

/** Les touches d'origine, telles que les liste F1. */
export const KEYS: readonly (readonly [keys: string, effect: string])[] = [
  ["Ctrl+N", "Une nouvelle note"],
  ["[[", "Faire un lien vers une autre note, ou la créer au passage"],
  ["Ctrl+T", "Faire de la ligne un todo"],
  ["Ctrl+R", "Donner une date, un rappel ou une priorité"],
  ["Ctrl+E", "Voir la note en Markdown, et revenir"],
  ["Ctrl+Maj+F", "Chercher dans toutes les notes"],
  ["Ctrl+Maj+P", "Changer de profil : perso et pro ne se mélangent pas à l'écran"],
  ["F11", "Masquer tout, sauf la page"],
  ["F1", "Toutes les touches. Chacune se change, et te suit sur tes autres PC"],
];

/** Les jetons d'un todo, détaillés dans docs/FORMAT.md. */
export const TOKENS: readonly (readonly [token: string, meaning: string])[] = [
  ["due:", "pour quand, avec ou sans heure"],
  ["remind:", "le rappel, une heure avant ou à une date"],
  ["every:", "chaque jour, semaine ou mois"],
  ["p:1", "la priorité, de 1 à 3"],
  ["#", "un tag"],
  ["done:", "le jour où c'est fait"],
];

/** Un vrai coffre de démonstration : chemins et contenu suivent docs/FORMAT.md. */
export const TREE: readonly (readonly [path: string, meaning: string, open?: boolean])[] = [
  ["meta/vault.yml", "la version du format"],
  ["profiles/pro.yml", "un profil"],
  ["notebooks/maison.yml", "un carnet"],
  ["notes/2026/01MB1EFY20E6Z97V6V455W2E29.md", "une note", true],
  ["assets/d6/d6ce84b1d9ca947a….jpg", "une image"],
];
export const FILE = `---
id: 01MB1EFY20E6Z97V6V455W2E29
title: Étagère du salon
notebook: maison
tags:
- travaux
created: 2026-12-29T17:45:12Z
updated: 2026-12-29T17:45:12Z
---

Trois planches de chêne, 120 × 25 cm, entre les deux fenêtres.

- [x] Mesurer le mur done:2026-12-29
- [ ] Rappeler le menuisier p:1 due:2027-01-02T09:00 remind:-15m
- [ ] Acheter les équerres due:2027-01-05

| Devis | Bois | Pose | Total |
|:--|--:|--:|--:|
| Atelier du coin | 180 € | 90 € | 270 € |
| Scierie | 145 € | – | 145 € |`;

export const QUESTIONS: readonly (readonly [question: string, answer: string])[] = [
  [
    "Faut-il un compte GitHub ?",
    "Seulement pour synchroniser. Sans dépôt, Notes marche très bien et tout reste sur ton PC. Pour retrouver tes notes ailleurs, crée un dépôt privé sur GitHub et donne son adresse au premier lancement. Git doit être installé dans tous les cas.",
  ],
  [
    "Faut-il un serveur ?",
    "Non. Le serveur est un plus, à installer chez toi avec Docker. Il envoie les rappels sur Telegram même quand tes PC sont éteints, prévient tes PC dès qu'il y a du nouveau et ouvre les notes que tu partages.",
  ],
  [
    "Et sur téléphone, ou sur Mac ?",
    "Il n'y a pas d'application pour l'instant : Notes existe pour Windows, Debian 12 et Ubuntu 22.04 ou plus récent. Sur ton téléphone, avec le serveur, tu reçois les rappels dans Telegram et tu ouvres les notes partagées dans le navigateur.",
  ],
  [
    "Que se passe-t-il sans connexion ?",
    "Tu continues à écrire : tout est sur ton disque. Les changements partent au retour de la connexion.",
  ],
  [
    "Mes notes sont-elles chiffrées ?",
    "Non. Elles sont en clair sur tes PC et dans ton dépôt, qui est privé mais pas chiffré. Garde tes mots de passe dans un gestionnaire fait pour ça.",
  ],
  [
    "J'utilise Joplin, je peux tout reprendre ?",
    "Oui : tu choisis les carnets à importer, et Joplin n'est pas modifié. Sa corbeille et ses notes chiffrées ne sont pas reprises.",
  ],
  [
    "Pourquoi Windows affiche-t-il un avertissement ?",
    "Parce que l'installeur n'est pas signé auprès de Microsoft. Les mises à jour, elles, sont signées : l'application vérifie chaque nouvelle version avant de l'installer.",
  ],
  [
    "Et si j'arrête d'utiliser Notes ?",
    "Tes notes restent des fichiers Markdown, dans un dossier et un dépôt à toi. N'importe quel éditeur de texte les ouvre.",
  ],
];

/** Données structurées. Ni prix, ni note, ni avis : il n'y en a pas. */
export const structured = () => ({
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${SITE}/#site`,
      url: `${SITE}/`,
      name: "Notes",
      inLanguage: "fr",
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${SITE}/#app`,
      name: "Notes",
      description: DESCRIPTION,
      url: `${SITE}/`,
      image: `${SITE}/partage.jpg`,
      applicationCategory: "ProductivityApplication",
      operatingSystem: "Windows, Debian 12, Ubuntu 22.04",
      softwareRequirements: "Git",
      downloadUrl: DOWNLOAD,
      installUrl: DOWNLOAD,
      releaseNotes: `${REPO}/releases`,
      inLanguage: ["fr", "en"],
      featureList: [
        "Éditeur Markdown, en texte mis en forme ou en source",
        "Todos de toutes les notes réunis dans une liste, par échéance",
        "Échéance, rappel, priorité et répétition pour chaque todo",
        "Synchronisation entre PC par un dépôt GitHub privé",
        "Comparaison des conflits passage par passage",
        "Partage d'une note par un lien",
        "Import depuis Joplin",
      ],
    },
    {
      "@type": "FAQPage",
      "@id": `${SITE}/#questions`,
      mainEntity: QUESTIONS.map(([name, text]) => ({
        "@type": "Question",
        name,
        acceptedAnswer: { "@type": "Answer", text },
      })),
    },
  ],
});
