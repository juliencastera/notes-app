/** La page en HTML, pour `vite.config.ts`. Ce fichier ne part jamais dans le navigateur. */
import { render } from "svelte/server";

import { DESCRIPTION, SITE, structured, TITLE } from "./content.ts";
import Page from "./Page.svelte";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const meta = (name: string, content: string) => `<meta name="${name}" content="${escape(content)}" />`;
const og = (name: string, content: string) => `<meta property="og:${name}" content="${escape(content)}" />`;
const PICTURE = "« Ouvre, écris, c'est noté » et une fenêtre de Notes avec un week-end au lac d'Annecy.";

const head = () =>
  [
    `<title>${escape(TITLE)}</title>`,
    meta("description", DESCRIPTION),
    `<link rel="canonical" href="${SITE}/" />`,
    `<link rel="icon" href="/favicon.ico" sizes="32x32" />`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png" />`,
    `<link rel="manifest" href="/site.webmanifest" />`,
    meta("theme-color", "#0d5c6b"),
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
  ].join("\n    ");

export const page = () => ({ head: head(), body: render(Page).body });
