import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";

import { tokenChips } from "./chips";
import { richExtensions } from "./extensions";
import { LosslessDocument } from "./lossless";
import { t } from "../lang";

/** Montre une note sans pouvoir y toucher. Rend de quoi la retirer. */
export function showNote(
  host: HTMLElement,
  body: string,
  resolveImage: (src: string) => string,
  openLink: (href: string) => void,
): () => void {
  const extensions = [...richExtensions({ resolveImage }), tokenChips(null)];
  const editor = new Editor({
    element: host,
    extensions,
    editable: false,
    editorProps: { attributes: { role: "document", "aria-label": t("Texte de la note, en lecture seule", "Note text, read-only") } },
  });
  const content = new LosslessDocument(new MarkdownManager({ extensions }), editor.schema).parse(body);
  if (content) editor.commands.setContent(content, { emitUpdate: false });
  else {
    const source = document.createElement("pre");
    source.className = "source";
    source.textContent = body.trim();
    host.replaceChildren(source);
  }
  for (const box of host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")) box.tabIndex = -1;

  // Hors d'un éditeur, le navigateur suivrait le lien lui-même et quitterait l'application.
  const onclick = (event: MouseEvent) => {
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (href == null) return;
    event.preventDefault();
    openLink(href);
  };
  host.addEventListener("click", onclick);
  host.addEventListener("auxclick", onclick);
  return () => {
    host.removeEventListener("click", onclick);
    host.removeEventListener("auxclick", onclick);
    editor.destroy();
    host.replaceChildren();
  };
}
