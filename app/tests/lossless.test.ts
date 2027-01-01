import { Editor, getSchema } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { afterEach, describe, expect, test } from "vitest";

import { splitBlocks } from "../src/lib/editor/blocks";
import { richExtensions } from "../src/lib/editor/extensions";
import { LosslessDocument } from "../src/lib/editor/lossless";

/** true : modifiable en texte riche ; false : protégé, modifiable en source. */
const corpus: Record<string, [string, boolean]> = {
  "titre et emphase": ["# Titre\n\nUn **gras** et un *italique*, ~~barré~~, `code`.", true],
  "titre souligné": ["Titre\n=====", true],
  "autres marqueurs": ["__gras__ et _italique_", true],
  "gras italique": ["***les deux***", true],
  todos: ["- [ ] payer due:2027-01-05T09:00 remind:-1h p:1 #maison\n- [x] fait", true],
  "todos séparés par des lignes vides": ["- [ ] a\n\n- [ ] b\n\n\n- [x] c", true],
  "todo suivi d'un paragraphe, puis d'un autre": ["- [ ] a\n\n  suite\n\n- [ ] b", true],
  "case cochée d'un X majuscule": ["- [X] a", true],
  "todos imbriqués": ["- [ ] a\n    - [x] b\n- [ ] c", true],
  "liste à étoiles": ["* a\n* b\n    * c", true],
  "liste numérotée": ["3. trois\n4. quatre", true],
  "todos numérotés": ["1. [ ] payer due:2027-01-05T09:00 #maison\n2. [x] **fait**\n3. [X] [lien](a.md)", true],
  "todos numérotés et lignes simples": ["3. [ ] a\n4. b\n5. [ ] c\n\n6. d", true],
  "todos numérotés imbriqués": ["1. [ ] a\n   1. [x] b\n   2. c\n2. d\n   - [ ] e\n   - f", true],
  "todo avec des numéros dessous": ["- [ ] a\n    1. [ ] b\n    2. c", true],
  "numéros avec parenthèse": ["1) [ ] a\n2) [x] b", true],
  "crochets échappés dans une liste numérotée": ["1. \\[ ] a", true],
  "liste mixte": ["- [ ] todo\n- simple", true],
  "puces puis todos": ["- un\n- deux\n\n- [ ] trois\n- [x] quatre", true],
  "todo avec des puces dessous": ["- [ ] a\n    - b\n    - c", true],
  "puce avec des todos dessous": ["- a\n    - [ ] b\n    - [x] c", true],
  "mélange imbriqué": ["- a\n    - [ ] b\n    - c", true],
  citation: ["> une citation\n> sur deux lignes", true],
  code: ["```mermaid\ngraph TD; A-->B\n```", true],
  tableau: ["| a | b |\n|:--|--:|\n| 1 | **2** |", true],
  "tableau sans barres aux bouts": ["a | b\n--- | :---:\n1 | 2", true],
  "tableau aux cellules manquantes": ["| a | b | c |\n|---|---|---|\n| 1 |\n| | 2 |", true],
  "tableau aux cellules en trop": ["| a |\n|---|\n| 1 | perdu |", false],
  "tableau à plusieurs lignes par cellule": ["| a |\n|---|\n| un<br>deux<br/>`x \\| y` |", true],
  "html dans un tableau": ["| a |\n|---|\n| <kbd>x</kbd> |", false],
  image: ["![Plan](../../assets/3f/3fa9.png)", true],
  "image dans le texte": ["avant ![x](a.png) après", true],
  "lien de note": ["Voir [Budget](../2026/01KDRHZZ0A1B2C3D4E5F6G7H8J.md).", true],
  "url nue": ["Voir https://example.com/a_b?c=1&d=2 ici", true],
  "référence de lien": ["Voir [doc][1].", true],
  "définition de lien": ["[1]: https://example.com", false],
  "note de bas de page": ["Un fait[^1] discutable.", true],
  callout: ["> [!NOTE]\n> important", true],
  maths: ["$$\na_1 * b_2 * c\n$$", true],
  html: ["<details>\n<summary>x</summary>\n\n</details>", false],
  "html dans le texte": ["du <kbd>Ctrl</kbd> ici", false],
  commentaire: ["<!-- secret -->", false],
  "caractères spéciaux": ["snake_case_name, 5 < 6 & 7 > 2, C:\\Users\\moi, 2 * 3", true],
  "saut de ligne": ["ligne 1  \nligne 2\nligne 3", true],
  séparateur: ["***", true],
};

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

function open(source: string) {
  const extensions = richExtensions();
  const current = new Editor({ extensions });
  editor = current;
  const lossless = new LosslessDocument(new MarkdownManager({ extensions }), current.schema);
  const content = lossless.parse(source);
  if (!content) throw new Error("note non découpable");
  current.commands.setContent(content);
  return { editor: current, markdown: () => lossless.serialize(current.state.doc).markdown };
}

/** Position juste après la première occurrence de `text`. */
function after(target: Editor, text: string): number {
  let found = -1;
  target.state.doc.descendants((node, position) => {
    const index = node.isText ? node.text!.indexOf(text) : -1;
    if (found < 0 && index >= 0) found = position + index + text.length;
  });
  expect(found).toBeGreaterThan(0);
  return found;
}

describe("chaque construction", () => {
  test.each(Object.entries(corpus))("%s", (_, [source, rich]) => {
    const { editor, markdown } = open(`\n${source}\n`);
    expect(markdown()).toBe(`\n${source}\n`);
    expect(editor.state.doc.firstChild!.type.name === "rawBlock").toBe(!rich);
  });
});

const everything = `\n${Object.values(corpus)
  .map(([source]) => source)
  .join("\n\n")}\n\n\n\n## Fin   \ncollé au titre\n`;

test("une note entière revient à l'identique", () => {
  expect(open(everything).markdown()).toBe(everything);
});

test("modifier un paragraphe ne touche à aucun autre bloc", () => {
  const source = everything.replace("[1]: https://example.com", "[1]: https://example.com\n\nCible ici.\n\n* reste");
  const { editor, markdown } = open(source);
  editor.commands.insertContentAt(after(editor, "Cible"), " modifiée");
  expect(markdown()).toBe(source.replace("Cible ici.", "Cible modifiée ici."));
  editor.commands.insertContentAt({ from: after(editor, "Cible"), to: after(editor, "Cible modifiée") }, "");
  expect(markdown()).toBe(source);
});

test("modifier un bloc n'y introduit pas d'échappement inutile", () => {
  const source = "\nsnake_case, 5 < 6, [^1] et https://example.com/a_b fin\n";
  const { editor, markdown } = open(source);
  editor.commands.insertContentAt(after(editor, " fin"), " !");
  expect(markdown()).toBe(source.replace(" fin", " fin !"));
});

test("du texte qui ressemble à du Markdown reste du texte", () => {
  const { editor, markdown } = open("\nx\n");
  editor.commands.setContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "**a** <b>c</b>" }] }] });
  const text = markdown();
  expect(open(text).editor.state.doc.textContent).toBe("**a** <b>c</b>");
});

test("cocher, scinder, supprimer et ajouter des blocs", () => {
  const { editor, markdown } = open("\nun deux\n\n<!-- c -->\n\ntrois\n");
  editor.commands.setTextSelection(after(editor, "un"));
  editor.commands.splitBlock();
  expect(markdown()).toBe("\nun\n\ndeux\n\n<!-- c -->\n\ntrois\n");
  editor.commands.setTextSelection(after(editor, "trois"));
  editor.chain().splitBlock().toggleTaskList().insertContent("à faire").run();
  expect(markdown()).toBe("\nun\n\ndeux\n\n<!-- c -->\n\ntrois\n\n- [ ] à faire\n");
});

test("une liste mixte modifiée garde son autre moitié", () => {
  const { editor, markdown } = open("- un\n- [ ] deux\n- [x] trois\n- quatre\n");
  editor.commands.insertContentAt(after(editor, "deux"), " bis");
  expect(markdown()).toBe("- un\n- [ ] deux bis\n- [x] trois\n- quatre\n");
});

test("des todos espacés le restent quand on en modifie un", () => {
  const { editor, markdown } = open("- [ ] un\n\n- [ ] deux\n\n- [X] trois\n");
  expect(editor.view.dom.querySelectorAll("input[type=checkbox]")).toHaveLength(3);
  editor.commands.insertContentAt(after(editor, "deux"), " bis");
  expect(markdown()).toBe("- [ ] un\n\n- [ ] deux bis\n\n- [X] trois\n");
});

test("bloc protégé modifié sur place", () => {
  const { editor, markdown } = open("\n<!-- a -->\n\nfin\n");
  editor.view.dispatch(editor.state.tr.setNodeAttribute(0, "source", "<!-- b -->"));
  expect(markdown()).toBe("\n<!-- b -->\n\nfin\n");
});

test("note vide", () => {
  const { editor, markdown } = open("\n\n");
  expect(markdown().trim()).toBe("");
  editor.commands.insertContent("bonjour");
  expect(markdown().trim()).toBe("bonjour");
});

test("documents pris au hasard dans le corpus", () => {
  const pieces = Object.values(corpus).map(([source]) => source);
  let seed = 7;
  const random = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
  const extensions = richExtensions();
  const schema = getSchema(extensions);
  const fresh = new LosslessDocument(new MarkdownManager({ extensions }), schema);
  for (let round = 0; round < 150; round++) {
    let source = "\n".repeat(random(3));
    for (let i = 0; i < 1 + random(8); i++) source += pieces[random(pieces.length)] + "\n".repeat(1 + random(4));
    if (!splitBlocks(source)) continue;
    const doc = schema.nodeFromJSON(fresh.parse(source));
    expect(fresh.serialize(doc).markdown).toBe(source);
  }
});

describe("un texte qui commence comme un titre ou une liste", () => {
  test.each(["# dièse", "#", "- tiret", "+ 3 °C", "1. premier", "2) second", "---", "1. **gras**"])("reste du texte une fois rouvert : %s", (line) => {
    const { editor, markdown } = open("avant\n");
    const text = line.replaceAll("**", "");
    editor.commands.setContent({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const written = markdown();
    editor.destroy();
    const again = open(written).editor.state.doc;
    expect([again.childCount, again.firstChild!.type.name, again.textContent]).toEqual([1, "paragraph", text]);
  });

  test("n'est pas échappé pour rien", () => {
    const { editor, markdown } = open("avant\n");
    editor.commands.insertContentAt(after(editor, "avant"), " #tag - 2.5 et 1.");
    expect(markdown()).toBe("avant #tag - 2.5 et 1.\n");
  });
});
