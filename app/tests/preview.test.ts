import { expect, test, vi } from "vitest";

import { showNote } from "../src/lib/editor/preview";

// jsdom ne dessine rien : il n'y a jamais rien sous la souris.
document.elementFromPoint = () => null;

const BODY = `# Courses

- [ ] pain due:2027-01-05T09:00 remind:-1h
- [x] lait

Voir [Budget](../2026/01KDRHZZ0A1B2C3D4E5F6G7H8J.md).

<details>
<summary>x</summary>
</details>
`;

function shown(body: string) {
  const host = document.createElement("div");
  document.body.append(host);
  const openLink = vi.fn();
  return { host, openLink, close: showNote(host, body, (src) => src, openLink) };
}

test("rien ne se modifie dans l'aperçu", () => {
  const { host, close } = shown(BODY);
  expect(host.querySelector(".tiptap")!.getAttribute("contenteditable")).toBe("false");
  expect(host.querySelector("textarea")!.readOnly).toBe(true);
  const chip = host.querySelector<HTMLElement>(".chip")!;
  const before = host.textContent;
  chip.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  const box = host.querySelector<HTMLInputElement>("input[type=checkbox]")!;
  box.click();
  expect(box.checked).toBe(false);
  expect(host.textContent).toBe(before);
  close();
  expect(host.childNodes).toHaveLength(0);
});

test("un lien passe par l'application", () => {
  const { host, openLink, close } = shown(BODY);
  const click = new MouseEvent("click", { bubbles: true, cancelable: true });
  host.querySelector("a")!.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  expect(openLink).toHaveBeenCalledWith("../2026/01KDRHZZ0A1B2C3D4E5F6G7H8J.md");
  close();
});
