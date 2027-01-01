import { day, EXAMPLES, HOOK, inFile, look, onScreen, START, understand, type Piece, type Todo } from "./todo.ts";

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Écrire une ligne ---------- */

const field = $<HTMLTextAreaElement>("#phrase");
const echo = $<HTMLElement>(".echo");
const source = $<HTMLElement>("#brouillon");
const lines = $<HTMLElement>("#lignes");
const status = $<HTMLElement>("#compris");
const KEPT = 4;

/** L'exemple en train de s'écrire. Toute action du visiteur l'arrête. */
let typing = 0;
let speaking = 0;

const cut = (pieces: Piece[]) =>
  pieces.map((piece) => {
    if (!look(piece)) return piece.text;
    const token = document.createElement("span");
    token.className = look(piece);
    token.textContent = piece.text;
    return token;
  });

/** Un todo, tel que Notes l'affiche puis tel qu'il l'enregistre. */
function row(todo: Todo): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "row";
  item.classList.toggle("done", !!todo.done);
  const seen = document.createElement("label");
  seen.className = "seen";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = !!todo.done;
  const words = document.createElement("span");
  words.append(...cut(onScreen(todo)));
  box.addEventListener("change", () => {
    todo.done = box.checked ? day() : null;
    const fresh = row(todo);
    item.replaceWith(fresh);
    fresh.querySelector("input")!.focus({ preventScroll: true });
  });
  seen.append(box, words);
  const code = document.createElement("code");
  code.append(...cut(inFile(todo)));
  item.append(seen, code);
  return item;
}

function show() {
  const phrase = field.value;
  const { todo, from, to } = understand(phrase);
  const mark = document.createElement("mark");
  mark.textContent = phrase.slice(from, to);
  echo.replaceChildren(phrase.slice(0, from), ...(to ? [mark] : []), phrase.slice(to) || "\u200b");
  source.replaceChildren(...cut(inFile(todo)));
}

/** Dit à voix haute ce que Notes a compris, une fois la frappe posée. */
function speak() {
  clearTimeout(speaking);
  speaking = window.setTimeout(() => {
    const { todo, to } = understand(field.value);
    const due = onScreen(todo).find(({ kind }) => kind === "due");
    status.textContent = to && due ? `Échéance comprise : ${due.text}` : "";
  }, 600);
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function type(phrase: string) {
  const turn = ++typing;
  if (calm.matches) {
    field.value = phrase;
    return show();
  }
  for (let length = 1; length <= phrase.length; length++) {
    field.value = phrase.slice(0, length);
    show();
    await pause(phrase[length - 1] === " " ? 90 : 38);
    if (turn !== typing) return;
  }
}

field.readOnly = false;
field.addEventListener("input", () => {
  typing++;
  field.value = field.value.replace(/\n/g, " ");
  show();
  speak();
});
field.addEventListener("focus", () => {
  typing++;
  show();
});
field.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  field.form!.requestSubmit();
});
field.form!.addEventListener("submit", (event) => {
  event.preventDefault();
  typing++;
  const { todo } = understand(field.value);
  if (!todo.text) return field.focus();
  const added = row(todo);
  added.classList.add("added");
  lines.prepend(added);
  while (lines.children.length > KEPT) lines.lastElementChild!.remove();
  field.value = "";
  show();
  status.textContent = "Todo ajouté.";
  field.focus({ preventScroll: true });
});
document.querySelectorAll<HTMLButtonElement>("[data-example]").forEach((button, i) => {
  button.addEventListener("click", () => {
    void type(EXAMPLES[i]!).then(speak);
  });
});

// La page date de sa construction : « demain » se recalcule ici.
const hook = understand(HOOK).todo;
$("#exemple .listed span").replaceChildren(...cut(onScreen(hook)));
$("#exemple code").replaceChildren(...cut(inFile(hook)));
lines.replaceChildren(...START.map(row));
show();

/* ---------- Les thèmes ---------- */

const themes = $<HTMLElement>(".themes");
const shot = () => themes.querySelector(`[data-shot="${themes.dataset.theme}"]`);
function wear() {
  const { value, labels } = themes.querySelector<HTMLInputElement>("input:checked")!;
  if (value === themes.dataset.theme) return;
  themes.querySelector(".under")?.classList.remove("under");
  // L'ancienne capture reste dessous, le temps que la nouvelle la recouvre.
  shot()?.classList.add("under");
  themes.dataset.theme = value;
  $("#theme").textContent = labels![0]!.textContent;
}
themes.addEventListener("change", wear);
// Le navigateur garde le choix quand on recharge la page.
wear();
// Les autres captures ne partent qu'au premier signe d'intérêt.
const fetchAll = () => themes.querySelectorAll("img").forEach((image) => (image.loading = "eager"));
for (const sign of ["pointerover", "focusin"]) $("fieldset").addEventListener(sign, fetchAll, { once: true });
