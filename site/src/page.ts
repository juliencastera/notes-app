/** La page en HTML, pour `vite.config.ts`. Ce fichier ne part jamais dans le navigateur. */
import { render } from "svelte/server";

import { DESCRIPTION, SITE, structured, TITLE } from "./content.ts";
import Lost from "./Lost.svelte";
import Page from "./Page.svelte";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const meta = (name: string, content: string) => `<meta name="${name}" content="${escape(content)}" />`;
const og = (name: string, content: string) => `<meta property="og:${name}" content="${escape(content)}" />`;
const PICTURE = "« Ne recopie plus tes notes dans une todo-list. » et la fenêtre de Notes, ouverte sur un week-end au lac d'Annecy.";

const common = [
  `<link rel="icon" href="/favicon.ico" sizes="32x32" />`,
  `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
  `<link rel="apple-touch-icon" href="/apple-touch-icon.png" />`,
  `<link rel="manifest" href="/site.webmanifest" />`,
  meta("theme-color", "#ff6b1f"),
];

/** L'apostrophe qui s'imprime. Le code, lui, garde la sienne. */
const curl = (text: string) => text.replace(/(?<=\p{L})'(?=\p{L})/gu, "’");

const head = () =>
  curl(
  [
    `<title>${escape(TITLE)}</title>`,
    meta("description", DESCRIPTION),
    `<link rel="canonical" href="${SITE}/" />`,
    ...common,
    og("type", "website"),
    og("site_name", "Notes"),
    og("locale", "fr_FR"),
    og("url", `${SITE}/`),
    og("title", TITLE),
    og("description", DESCRIPTION),
    og("image", `${SITE}/partage.jpg`),
    og("image:width", "1200"),
    og("image:height", "630"),
    og("image:alt", PICTURE),
    meta("twitter:card", "summary_large_image"),
    meta("twitter:title", TITLE),
    meta("twitter:description", DESCRIPTION),
    meta("twitter:image", `${SITE}/partage.jpg`),
    meta("twitter:image:alt", PICTURE),
    `<script type="application/ld+json">${JSON.stringify(structured()).replace(/</g, "\\u003c")}</script>`,
  ].join("\n    "),
  );

const LOST = ["<title>Page introuvable · Notes</title>", meta("robots", "noindex"), ...common].join("\n    ");

/** Ce qui se copie ou s'écrit dans un fichier : la typographie n'y touche pas. */
const EXACT = /(<(?:code|kbd|textarea)\b[^]*?<\/(?:code|kbd|textarea)>)/;

/** La ponctuation française ne commence pas une ligne, et « celui-ci » ne se coupe pas. */
const spaced = (html: string) =>
  curl(html)
    .replace(/ (?=[:;?!»](?:[\s<]|$))/g, "\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/-(?=(?:ci|t-il|il)\b)/g, "-\u2060");

const typeset = (html: string) =>
  html
    .split(EXACT)
    .map((part, i) => (i % 2 ? part : spaced(part)))
    .join("");

export const page = () => ({ head: head(), body: typeset(render(Page).body) });
export const lost = () => ({ head: LOST, body: typeset(render(Lost).body) });
