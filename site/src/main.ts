import { day, EXAMPLES, inFile, onScreen, PHRASE, START, understand, type Piece, type Todo } from "./todo.ts";

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const calm = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Écrire une ligne ---------- */

const field = $<HTMLTextAreaElement>("#phrase");
const echo = $<HTMLElement>(".echo");
const screen = $<HTMLElement>("#lignes");
const source = $<HTMLElement>("#source");
const status = $<HTMLElement>("#compris");
const KEPT = 4;

let todos: Todo[] = [...START];
/** La frappe automatique en cours. Toute action du visiteur l'arrête. */
let typing = 0;
let speaking = 0;

const cut = (pieces: Piece[]) =>
  pieces.map(({ text, kind }) => {
    if (!kind) return text;
    const token = document.createElement("span");
    token.className = `token ${kind}`;
    token.textContent = text;
    return token;
  });

function row(todo: Todo, draft: boolean): HTMLLIElement {
  const item = document.createElement("li");
  item.classList.toggle("draft", draft);
  item.classList.toggle("done", !!todo.done);
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = !!todo.done;
  box.disabled = draft;
  const label = document.createElement("span");
  label.append(...cut(onScreen(todo)));
  box.setAttribute("aria-label", label.textContent!);
  box.addEventListener("change", () => {
    todo.done = box.checked ? day() : null;
    const at = todos.indexOf(todo);
    show();
    screen.querySelectorAll<HTMLInputElement>("li:not(.draft) input")[at]?.focus();
  });
  item.append(box, label);
  return item;
}

function line(todo: Todo, draft: boolean): HTMLElement {
  const code = document.createElement("code");
  code.classList.toggle("draft", draft);
  code.append(...cut(inFile(todo)));
  return code;
}

function show() {
  const phrase = field.value;
  const { todo, from, to } = understand(phrase);
  const mark = document.createElement("mark");
  mark.textContent = phrase.slice(from, to);
  echo.replaceChildren(phrase.slice(0, from), ...(to ? [mark] : []), phrase.slice(to) || "\u200b");
  const all = todo.text ? [todo, ...todos] : todos;
  screen.replaceChildren(...all.map((each) => row(each, each === todo)));
  source.replaceChildren(...all.map((each) => line(each, each === todo)));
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
  // Pris en pleine frappe automatique : la phrase se finit d'un coup.
  if (typing && PHRASE.startsWith(field.value) && field.value !== PHRASE) field.value = PHRASE;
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
  todos = [todo, ...todos].slice(0, KEPT);
  field.value = "";
  show();
  status.textContent = "Todo ajouté.";
  for (const added of [screen.firstElementChild!, source.firstElementChild!]) added.classList.add("added");
  field.focus({ preventScroll: true });
});
document.querySelectorAll<HTMLButtonElement>("[data-example]").forEach((button, i) => {
  button.addEventListener("click", () => {
    void type(EXAMPLES[i]!);
    speak();
  });
});

show();
// La phrase s'écrit toute seule la première fois qu'on la voit, sauf si elle est déjà à l'écran.
if (!calm.matches && field.getBoundingClientRect().top > innerHeight) {
  field.value = "";
  show();
  const seen = new IntersectionObserver(
    ([entry]) => {
      if (!entry!.isIntersecting) return;
      seen.disconnect();
      if (!typing) void type(PHRASE);
    },
    { rootMargin: "0px 0px -25% 0px" },
  );
  seen.observe(field);
}

/* ---------- Le serveur, allumé ou éteint ---------- */

const server = $<HTMLElement>("#serveur");
const toggle = $<HTMLButtonElement>(".switch");
toggle.addEventListener("click", () => {
  const on = toggle.getAttribute("aria-checked") !== "true";
  toggle.setAttribute("aria-checked", String(on));
  server.classList.toggle("off", !on);
  $("#effet").textContent = on
    ? "Il tourne chez toi, avec Docker. Éteint, il n'arrête que ce qu'il ajoute."
    : "Éteint : rappels, partages et arrivée immédiate s'arrêtent. Tes PC se synchronisent toujours.";
});

/* ---------- Les thèmes ---------- */

const themes = $<HTMLElement>(".themes");
const shot = () => themes.querySelector(`[data-shot="${themes.dataset.theme}"]`);
function wear() {
  const { value } = themes.querySelector<HTMLInputElement>("input:checked")!;
  if (value === themes.dataset.theme) return;
  themes.querySelector(".under")?.classList.remove("under");
  // L'ancienne capture reste dessous, le temps que la nouvelle se déplie.
  shot()?.classList.add("under");
  themes.dataset.theme = value;
  shot()?.classList.add("unfolds");
}
themes.addEventListener("change", wear);
// Le navigateur garde le choix quand on recharge la page.
wear();
// Les autres captures ne partent qu'au premier signe d'intérêt.
const fetchAll = () => themes.querySelectorAll("img").forEach((image) => (image.loading = "eager"));
for (const sign of ["pointerover", "focusin"]) $("fieldset").addEventListener(sign, fetchAll, { once: true });

/* ---------- Boutons qui suivent le pointeur ---------- */

if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
  for (const button of document.querySelectorAll<HTMLElement>("[data-magnet]")) {
    button.addEventListener("pointermove", ({ clientX, clientY }) => {
      if (calm.matches) return;
      const { left, top, width, height } = button.getBoundingClientRect();
      const pull = (at: number, start: number, size: number) => Math.max(-9, Math.min(9, (at - start - size / 2) * 0.16));
      button.style.translate = `${pull(clientX, left, width)}px ${pull(clientY, top, height)}px`;
    });
    button.addEventListener("pointerleave", () => (button.style.translate = ""));
  }
}
