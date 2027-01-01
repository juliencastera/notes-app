import { Editor } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { expect, test } from "vitest";

import { richExtensions } from "../src/lib/editor/extensions";
import { LosslessDocument } from "../src/lib/editor/lossless";

// Trois mesures : une machine occupée ailleurs en rate une, pas trois.
test("une très longue note s'ouvre et s'enregistre sans attente sensible", { retry: 2 }, () => {
  const extensions = richExtensions();
  const editor = new Editor({ extensions });
  const lossless = new LosslessDocument(new MarkdownManager({ extensions }), editor.schema);
  const section = "## Titre\n\nUn **gras** et snake_case dans une phrase assez longue.\n\n- [ ] a\n- [x] b\n\n";
  const source = `\n${section.repeat(300)}`;
  const start = performance.now();
  const doc = editor.schema.nodeFromJSON(lossless.parse(source));
  const parsed = performance.now();
  expect(lossless.serialize(doc).markdown).toBe(source);
  const serialized = performance.now();
  console.log(`900 blocs : ouverture ${(parsed - start).toFixed(0)} ms, enregistrement ${(serialized - parsed).toFixed(0)} ms`);
  expect(parsed - start).toBeLessThan(2000);
  expect(serialized - parsed).toBeLessThan(200);
  editor.destroy();
});
