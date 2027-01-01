import { Extension, type Extensions, Node } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";

import { RAW_BLOCK } from "./lossless";
import { checkboxLabel, NumberedItem, NumberedList } from "./numbered";
import { tableExtensions } from "./table";
import { t } from "../lang";

/** Rattache chaque bloc à sa source d'origine ; n'apparaît ni dans le HTML ni dans le Markdown. */
const Origin = Extension.create({
  name: "origin",
  addGlobalAttributes() {
    return [{ types: "nodes" as const, attributes: { origin: { default: null, rendered: false } } }];
  },
});

/** Bloc que le texte riche déformerait : sa source reste modifiable sur place. */
const RawBlock = Node.create({
  name: RAW_BLOCK,
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return { source: { default: "", rendered: false } };
  },
  parseHTML: () => [],
  renderHTML: ({ node }) => ["pre", { "data-raw-block": "" }, node.attrs.source],
  addNodeView() {
    return ({ node, getPos, editor }) => {
      const dom = document.createElement("div");
      dom.className = "raw-block";
      const area = document.createElement("textarea");
      area.spellcheck = false;
      area.setAttribute("aria-label", t("Bloc Markdown", "Markdown block"));
      area.readOnly = !editor.isEditable;
      if (editor.isEditable) area.title = t("Ce passage ne peut pas être mis en forme ici : modifie directement son code", "This passage can't be formatted here: edit its code directly");
      area.value = node.attrs.source;
      const fit = () => (area.rows = area.value.split("\n").length);
      fit();
      area.addEventListener("input", () => {
        fit();
        const position = getPos();
        if (position === undefined) return;
        editor.view.dispatch(editor.state.tr.setNodeAttribute(position, "source", area.value));
      });
      dom.append(area);
      return {
        dom,
        stopEvent: (event) => event.target === area,
        ignoreMutation: () => true,
        update(next) {
          if (next.type.name !== RAW_BLOCK) return false;
          if (next.attrs.source !== area.value) {
            area.value = next.attrs.source;
            fit();
          }
          return true;
        },
      };
    };
  },
});

const Kit = StarterKit.extend({
  addExtensions() {
    const all = this.parent?.() ?? [];
    // Ce qu'on tape juste après une note citée n'en fait pas partie.
    return all.map((extension) => (extension.name === "link" ? extension.extend({ inclusive: () => false }) : extension));
  },
});

export interface RichOptions {
  /** Traduit le chemin d'une pièce jointe en URL affichable. */
  resolveImage?: (src: string) => string;
}

export function richExtensions({ resolveImage = (src) => src }: RichOptions = {}): Extensions {
  return [
    // Pas de souligné : le Markdown ne sait pas l'écrire.
    // Une adresse tapée devient un lien ; `notes.md` ou `exemple.fr`, non.
    Kit.configure({
      underline: false,
      orderedList: false,
      listItem: false,
      link: { openOnClick: false, autolink: true, shouldAutoLink: (url) => /^(https?:\/\/|www\.)/i.test(url) },
    }),
    NumberedList,
    NumberedItem,
    TaskList,
    TaskItem.configure({ nested: true, a11y: { checkboxLabel } }),
    ...tableExtensions,
    Image.extend({
      renderHTML({ HTMLAttributes }) {
        return ["img", { ...HTMLAttributes, src: resolveImage(HTMLAttributes.src ?? ""), loading: "lazy" }];
      },
    }).configure({ inline: true }),
    Placeholder.configure({ placeholder: t("Écris ici. « [ ] » puis Espace pour une chose à faire, « [[ » pour citer une autre note.", "Write here. “[ ]” then Space for something to do, “[[” to link to another note.") }),
    RawBlock,
    Origin,
  ];
}
