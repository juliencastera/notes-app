<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";

  /** La feuille où un éditeur, ou un aperçu, vient écrire le texte d'une note. */
  let props: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div class="editor" {...props}></div>

<style>
  .editor {
    flex: 1 0 auto;
    display: flex;
    user-select: text;
  }

  /* Le texte lui-même, produit par les éditeurs. */
  .editor :global {
    & > .tiptap,
    & > .cm-editor {
      flex: 1;
      min-width: 0;
      max-width: 46rem;
      /* Centré dans une grande fenêtre ; la page en donne la mesure. */
      margin-left: var(--gutter, 0px);
      padding: 1.25rem 1.25rem 4rem;
      font-size: 0.9688rem;
      line-height: 1.65;
      outline: none;
    }

    & .found {
      border-radius: 2px;
      color: var(--text);
      background: var(--mark);

      &.current {
        outline: 2px solid var(--ring);
      }
    }

    /* Une note que le texte riche ne sait pas montrer, en lecture seule. */
    & > .source {
      flex: 1;
      min-width: 0;
      max-width: 46rem;
      margin: 0;
      padding: 1.25rem 1.25rem 4rem;
      font-family: var(--mono, ui-monospace, monospace);
      font-size: 0.875rem;
      line-height: 1.6;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    & .tiptap[contenteditable="false"] input[type="checkbox"] {
      pointer-events: none;
    }

    & .tiptap {
      overflow-wrap: anywhere;

      & > * + * {
        margin-top: 0.75em;
      }
      & h1,
      & h2,
      & h3,
      & h4,
      & h5,
      & h6 {
        margin-top: 1.4em;
        color: var(--heading);
        line-height: 1.3;
        font-weight: 650;
        text-wrap: balance;
      }
      & > :first-child {
        margin-top: 0;
      }
      & h1 {
        font-size: 1.45rem;
      }
      & h2 {
        font-size: 1.225rem;
      }
      & h3 {
        font-size: 1.05rem;
      }
      & :is(h4, h5, h6) {
        font-size: 1em;
      }
      & ul,
      & ol {
        padding-left: 1.5rem;
      }
      & li::marker {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
      }
      & strong {
        color: var(--strong);
      }
      & a {
        color: var(--link);
        text-decoration-thickness: 1px;
        text-underline-offset: 0.2em;
        cursor: pointer;
      }
      & a[href^="../"] {
        padding: 0.05em 0.3em;
        border-radius: 4px;
        background: color-mix(in oklab, var(--accent) 11%, transparent);
        text-decoration: none;
      }
      & a[href^="../"]:hover {
        background: color-mix(in oklab, var(--accent) 20%, transparent);
      }
      & code {
        padding: 0.1em 0.3em;
        border-radius: 4px;
        color: var(--code);
        background: var(--hover);
        font: 0.875em var(--mono);
      }
      & :is(h1, h2, h3, h4, h5, h6, a) :is(strong, code) {
        color: inherit;
      }
      & pre {
        overflow-x: auto;
        padding: 0.75rem 0.9rem;
        border-radius: 8px;
        background: var(--panel);
        border: 1px solid var(--line);
        font: 350 0.8438rem/1.55 var(--mono);
      }
      & pre code {
        padding: 0;
        background: none;
        font: inherit;
      }
      & blockquote {
        margin-inline: 0;
        padding-left: 1rem;
        border-left: 1px solid var(--muted);
        color: var(--quote);
      }
      & hr {
        border: 0;
        border-top: 1px solid var(--line);
        margin-block: 1.5em;
      }
      & img {
        max-width: 100%;
        border-radius: 6px;
      }
      /* La marge laisse la place aux poignées : rien ne bouge quand elles apparaissent. */
      & .tableWrapper {
        overflow-x: auto;
        margin-block: 1.25em 1.6em;
      }
      & table {
        border-collapse: collapse;
        /* Un tableau trop large défile : on n'y coupe pas les mots pour qu'il tienne. */
        overflow-wrap: break-word;
        font-variant-numeric: tabular-nums;
      }
      & :is(td, th) {
        padding: 0.35rem 0.7rem;
        border: 1px solid var(--line);
        min-width: 6rem;
        text-align: left;
        vertical-align: top;
      }
      & [align="center"] {
        text-align: center;
      }
      & [align="right"] {
        text-align: right;
      }
      & .selectedCell {
        background: color-mix(in oklab, var(--accent) 16%, transparent);
      }
      & th {
        background: var(--panel);
        font-weight: 600;
      }
      & p.is-editor-empty:first-child::before {
        content: attr(data-placeholder);
        float: left;
        height: 0;
        color: var(--muted);
        pointer-events: none;
      }
      &:focus .ProseMirror-selectednode {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
      }
    }

    & ul[data-type="taskList"] {
      list-style: none;
      padding-left: 0;

      & ul[data-type="taskList"] {
        padding-left: 0.25rem;
      }
      & li {
        display: flex;
        gap: 0.6rem;
      }
      & li > label {
        flex: none;
        padding-top: 0.27em;
        line-height: 1;
      }
      & li > div {
        flex: 1;
        min-width: 0;
      }
      & li[data-checked="true"] > div > p {
        color: var(--muted);
        text-decoration: line-through;
      }
    }

    & li:not([data-type])[data-checked] {
      position: relative;
      padding-left: 1.85rem;

      & > label {
        position: absolute;
        left: 0.25rem;
        padding-top: 0.27em;
        line-height: 1;
      }
      &[data-checked="true"] > div > p {
        color: var(--muted);
        text-decoration: line-through;
      }
    }

    & input[type="checkbox"] {
      width: 1rem;
      height: 1rem;
      margin: 0;
    }

    & .token-source {
      display: none;
    }
    & .token-tag {
      padding: 0.1em 0.35em;
      font-size: 0.9em;
      border-radius: 5px;
      background: var(--wash);
      color: var(--ink);
    }
    & .chip {
      display: inline-block;
      margin-left: 0.35rem;
      padding: 0 0.45rem;
      border: 0;
      border-radius: 5px;
      font: 500 0.8125rem/1.5 var(--sans);
      color: var(--ink);
      background: var(--wash);
      user-select: none;

      &:is(button):hover {
        background: color-mix(in oklab, var(--wash) 82%, var(--profile));
      }
      /* Le navigateur ne colore pas un bouton pris dans une sélection. */
      &.chosen {
        background: var(--selection);
      }
    }
    & .chip-done {
      color: var(--muted);
      background: none;
      font-weight: 400;

      &.chosen {
        color: var(--text);
      }
    }

    & .raw-block {
      padding: 0.6rem 0.8rem;
      border: 1px dashed var(--control);
      border-radius: 8px;

      & textarea {
        display: block;
        width: 100%;
        padding: 0;
        border: 0;
        outline: none;
        resize: none;
        field-sizing: content;
        background: none;
        font: 350 0.8438rem/1.55 var(--mono);
      }
      &:focus-within {
        border-color: var(--accent);
      }
    }

    & .cm-editor .cm-scroller {
      font: 350 0.875rem/1.65 var(--mono);
      overflow: visible;
    }
    & .cm-content {
      padding: 0;
      caret-color: var(--accent);
    }
    & .cm-line {
      padding: 0;
    }
    & .cm-cursor {
      border-left-color: var(--accent);
      border-left-width: 2px;
    }
    & .cm-placeholder {
      color: var(--muted);
    }
    & .cm-editor .cm-selectionLayer .cm-selectionBackground {
      background: var(--selection) !important;
    }
  }
</style>
