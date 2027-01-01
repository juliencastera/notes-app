import { flushSync, mount, tick, unmount } from "svelte";
import { expect, test, vi } from "vitest";

vi.mock("@tauri-apps/api/app", () => ({ getVersion: async () => "1.0.0" }));
vi.mock("../src/lib/api", () => ({
  api: { remote: async () => null, setServer: async () => {} },
}));

const Settings = (await import("../src/components/Settings.svelte")).default;
const { ui } = await import("../src/lib/ui.svelte");

test("relier un serveur, puis l'oublier, laisse les réglages où ils sont", async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  const app = mount(Settings, { target: document.body });
  ui.settings = "open";
  flushSync();
  const title = document.querySelector<HTMLElement>("#settings-title")!;
  expect(document.activeElement).toBe(title);
  const returned = vi.fn();
  title.addEventListener("focus", returned);

  const fill = (id: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(id)!;
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const press = async (label: string) => {
    flushSync();
    const button = [...document.querySelectorAll("button")].find(({ textContent }) => textContent?.trim() === label)!;
    button.focus();
    button.click();
    for (let i = 0; i < 5; i++) await tick();
  };
  fill("#server-url", "https://notes.exemple.fr");
  fill("#server-token", "jeton");
  await press("Relier");
  await press("Oublier ce serveur");
  expect(returned).not.toHaveBeenCalled();
  expect(document.querySelector<HTMLInputElement>("#server-url")!.value).toBe("");
  expect(document.activeElement).not.toBe(document.body);
  await unmount(app);
});
