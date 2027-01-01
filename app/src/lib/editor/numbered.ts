/** Des cases dans les listes numérotées : `1. [ ] texte`, comme GitHub les lit. */
import { type Editor, InputRule, type JSONContent, mergeAttributes } from "@tiptap/core";
import { ListItem, OrderedList } from "@tiptap/extension-list";
import type { Node, NodeRange } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";

import { withoutTokens } from "../tokens";
import { t } from "../lang";

const BOX = /^\s*\d+[.)]\s+\[([ xX])\](?=\s|$)/;

/** Une case à cocher, avec ou sans numéro. */
export const isTodo = (node: Node | null | undefined): boolean =>
  node?.type.name === "taskItem" || (node?.type.name === "listItem" && node.attrs.checked !== null);

export const checkboxLabel = ({ firstChild }: Node) => t(`Terminé : ${withoutTokens(firstChild?.textContent ?? "", ["tag"])}`, `Done: ${withoutTokens(firstChild?.textContent ?? "", ["tag"])}`);

/** Les listes « a. b. c. » n'ont pas de cases : le Markdown ne les y lit pas. */
const numbered = (node: Node | null | undefined) =>
  node?.type.name === "orderedList" && (!node.attrs.type || node.attrs.type === "1");

/** Sort `[ ] ` du texte de l'élément pour en faire une case. */
function withBox(item: JSONContent, checked: boolean): JSONContent {
  const [paragraph, ...rest] = item.content ?? [];
  const [first, ...others] = paragraph?.content ?? [];
  const text = first?.text?.replace(/^\[[ xX]\]\s*/, "");
  if (text === undefined || text === first?.text) return item;
  const content = text ? [{ ...first, text }, ...others] : others;
  return { ...item, attrs: { ...item.attrs, checked }, content: [{ ...paragraph, content }, ...rest] };
}

export const NumberedList = OrderedList.extend({
  parseMarkdown(token, helpers) {
    const list = this.parent!(token, helpers);
    if (Array.isArray(list) || !("content" in list) || !list.content) return list;
    const content = list.content.map((item, index) => {
      const box = BOX.exec(token.items?.[index]?.raw ?? "");
      return box ? withBox(item, box[1] !== " ") : item;
    });
    return { ...list, content };
  },
});

export const NumberedItem = ListItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      /** `null` : pas de case. */
      checked: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.hasAttribute("data-checked") ? element.getAttribute("data-checked") === "true" : null,
        renderHTML: ({ checked }: { checked: boolean | null }) => (checked === null ? {} : { "data-checked": checked }),
      },
    };
  },
  parseHTML: () => [
    {
      tag: "li",
      contentElement: (element) =>
        ((element as HTMLElement).hasAttribute("data-checked") && element.querySelector<HTMLElement>(":scope > div")) ||
        (element as HTMLElement),
    },
  ],
  renderHTML({ node, HTMLAttributes }) {
    const attributes = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes);
    if (!isTodo(node)) return ["li", attributes, 0];
    const box = { type: "checkbox", checked: node.attrs.checked ? "checked" : null };
    return ["li", attributes, ["label", ["input", box]], ["div", 0]];
  },
  renderMarkdown(node, helpers, context) {
    const text = this.parent!(node, helpers, context);
    const checked = node.attrs?.checked ?? null;
    return checked === null ? text : text.replace(/^(\S+ )(?:&nbsp;)?/, `$1[${checked ? "x" : " "}] `);
  },
  addNodeView() {
    return ({ node, getPos, editor }) => {
      // Sans case, l'affichage ordinaire.
      if (!isTodo(node)) return {} as never;
      const dom = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      const contentDOM = document.createElement("div");
      box.type = "checkbox";
      label.contentEditable = "false";
      label.append(box);
      dom.append(label, contentDOM);
      const show = (item: Node) => {
        dom.dataset.checked = String(item.attrs.checked);
        box.checked = item.attrs.checked;
        box.setAttribute("aria-label", checkboxLabel(item));
      };
      show(node);
      // Le curseur reste dans le texte.
      box.addEventListener("mousedown", (event) => event.preventDefault());
      box.addEventListener("change", () => {
        const { checked } = box;
        const position = getPos();
        if (!editor.isEditable || position === undefined) {
          box.checked = !checked;
          return;
        }
        editor.view.dispatch(editor.state.tr.setNodeAttribute(position, "checked", checked));
        editor.commands.focus(undefined, { scrollIntoView: false });
      });
      return {
        dom,
        contentDOM,
        update(next) {
          if (next.type !== node.type || !isTodo(next)) return false;
          show(next);
          return true;
        },
      };
    };
  },
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Enter: () => {
        const item = this.editor.state.selection.$from.node(-1);
        const checked = item?.type === this.type && isTodo(item) ? { checked: false } : {};
        return this.editor.commands.splitListItem(this.name, checked);
      },
    };
  },
  addInputRules() {
    return [
      // `[ ] ` au début d'un élément numéroté.
      new InputRule({
        find: /^\[([ x]?)\]\s$/,
        handler: ({ state, range, match }) => {
          const { $from } = state.selection;
          const item = $from.node(-1);
          if (item?.type !== this.type || isTodo(item) || $from.index(-1) !== 0 || !numbered($from.node(-2))) return null;
          state.tr.delete(range.from, range.to).setNodeAttribute($from.before(-1), "checked", match[1] === "x");
        },
      }),
    ];
  },
});

/** « Tout sélectionner » prend aussi la ligne vide en bas de la note : elle n'a pas à devenir un élément de liste. */
export function tighten(editor: Editor): void {
  const { doc, selection, tr } = editor.state;
  if (selection.empty) return;
  const ends: number[] = [];
  doc.nodesBetween(selection.from, selection.to, (node, at) => {
    if (node.isTextblock && node.content.size) ends.push(at + 1, at + 1 + node.content.size);
  });
  const [from, to] = [Math.max(selection.from, Math.min(...ends)), Math.min(selection.to, Math.max(...ends))];
  if (from < to && (from !== selection.from || to !== selection.to)) editor.view.dispatch(tr.setSelection(TextSelection.create(doc, from, to)));
}

/** La liste la plus proche qui contient toute la sélection. */
function listAround(editor: Editor): NodeRange | null {
  const { $from, $to } = editor.state.selection;
  return $from.blockRange($to, ({ type }) => ["orderedList", "bulletList", "taskList"].includes(type.name));
}

/** Refait une liste sans déplacer le texte, donc sans bouger la sélection. */
function rebuild(editor: Editor, range: NodeRange, list: string, item: string, attributes: (from: Node) => object): void {
  const { schema, selection, tr } = editor.state;
  const items: Node[] = [];
  range.parent.forEach((from) => void items.push(schema.nodes[item]!.create(attributes(from), from.content)));
  const { origin } = range.parent.attrs;
  const at = range.$from.before(range.depth);
  tr.replaceWith(at, at + range.parent.nodeSize, schema.nodes[list]!.create({ origin }, items));
  tr.setSelection(TextSelection.create(tr.doc, selection.anchor, selection.head));
  editor.view.dispatch(tr.scrollIntoView());
}

/** Les éléments choisis d'une liste numérotée. */
function eachItem(range: NodeRange, change: (item: Node, position: number) => void): void {
  range.parent.forEach((item, offset, index) => {
    if (index >= range.startIndex && index < range.endIndex) change(item, range.$from.start(range.depth) + offset);
  });
}

/** Met une case aux éléments numérotés choisis, ou l'enlève s'ils en ont tous. `false` : ailleurs que dans une telle liste. */
export function toggleBoxes(editor: Editor): boolean {
  const range = listAround(editor);
  if (!range || !numbered(range.parent)) return false;
  let every = true;
  eachItem(range, (item) => (every &&= isTodo(item)));
  const { tr } = editor.state;
  eachItem(range, (item, position) => {
    if (every || !isTodo(item)) tr.setNodeAttribute(position, "checked", every ? null : false);
  });
  editor.view.dispatch(tr);
  return true;
}

/** Numérote des todos, ou enlève leurs numéros, sans perdre les cases. */
export function toggleNumbers(editor: Editor): boolean {
  const range = listAround(editor);
  if (!range || !(editor.state.selection instanceof TextSelection)) return false;
  const keep = ({ attrs }: Node) => ({ checked: attrs.checked });
  if (range.parent.type.name === "taskList") rebuild(editor, range, "orderedList", "listItem", keep);
  else if (numbered(range.parent) && range.parent.children.every(isTodo)) rebuild(editor, range, "taskList", "taskItem", keep);
  else return false;
  return true;
}

/** Une liste à puces n'a pas de cases : elles partent avec les numéros. */
export function dropBoxes(editor: Editor, tr: Transaction): true {
  const range = listAround(editor);
  if (range && numbered(range.parent)) {
    range.parent.forEach((item, offset) => {
      if (isTodo(item)) tr.setNodeAttribute(range.$from.start(range.depth) + offset, "checked", null);
    });
  }
  return true;
}
