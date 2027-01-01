/** Ce que la page dit à plusieurs endroits : à l'écran, et aux moteurs de recherche. */

export const SITE = "https://notes.blinks.dev";
export const REPO = "https://github.com/juliencastera/notes-app";
export const DOWNLOAD = `${REPO}/releases/latest`;

export const TITLE = "Notes : tes notes et todos en Markdown, dans ton GitHub";
export const DESCRIPTION =
  "Application de bureau pour Windows, Debian et Ubuntu. Tes notes et tes todos sont des fichiers Markdown, synchronisés entre tes PC par ton dépôt GitHub privé.";

/** La page est une liste de todos : chaque partie se coche quand on y arrive. */
export const PARTS = [
  ["ecrire", "Écrire une ligne"],
  ["week-end", "Préparer un week-end"],
  ["chez-soi", "Garder ses notes chez soi"],
  ["couleurs", "Choisir ses couleurs"],
  ["oublier", "Ne rien oublier"],
  ["questions", "Poser ses questions"],
  ["installer", "Installer Notes"],
] as const;

export type Part = (typeof PARTS)[number][0];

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
        "Todos avec échéance, rappel, priorité et répétition",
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
