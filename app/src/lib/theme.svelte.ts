/** Le thème affiché. Réglé sur chaque PC, jamais synchronisé. `index.html` relit les mêmes clés avant le premier affichage. */
import { api } from "./api";
import { DEFAULTS, type Scheme, type ThemeId, THEMES } from "./themes";

const system = matchMedia("(prefers-color-scheme: dark)");
const root = document.documentElement;
const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

function readChoice(): "system" | Scheme {
  const stored = localStorage.getItem("color-scheme");
  return stored === "light" || stored === "dark" ? stored : "system";
}

/** Un thème disparu ou du mauvais côté ne vaut rien. */
function readFavourite(scheme: Scheme): ThemeId {
  const stored = localStorage.getItem(`theme-${scheme}`);
  return THEMES.find((theme) => theme.id === stored && theme.scheme === scheme)?.id ?? DEFAULTS[scheme];
}

/** Une couleur CSS quelconque en rouge, vert, bleu ; `null` si la page ne sait pas peindre. */
function channels(color: string): number[] | null {
  const canvas = document.createElement("canvas").getContext("2d");
  if (!canvas) return null;
  canvas.fillStyle = color;
  canvas.fillRect(0, 0, 1, 1);
  return [...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

class ThemeChoice {
  choice = $state(readChoice());
  /** Le thème de chaque côté. */
  favourites = $state({ light: readFavourite("light"), dark: readFavourite("dark") });
  #system = $state<Scheme>(system.matches ? "dark" : "light");
  readonly scheme = $derived<Scheme>(this.choice === "system" ? this.#system : this.choice);
  readonly current = $derived(this.favourites[this.scheme]);
  /** Le raccourci a quitté le mode Système : le refaire y revient. */
  #paused = false;

  constructor() {
    system.addEventListener("change", () => this.#listen());
    this.#paint();
  }

  follow(system: boolean): void {
    this.#choose(system ? "system" : this.scheme);
  }

  pick(id: ThemeId): void {
    const { scheme } = THEMES.find((theme) => theme.id === id)!;
    this.favourites[scheme] = id;
    localStorage.setItem(`theme-${scheme}`, id);
    this.#choose(this.choice === "system" ? "system" : scheme);
  }

  toggle(): void {
    const paused = this.choice === "system";
    this.#choose(this.#paused ? "system" : this.scheme === "dark" ? "light" : "dark");
    this.#paused = paused;
  }

  #choose(choice: "system" | Scheme): void {
    this.#paused = false;
    this.choice = choice;
    if (choice === "system") localStorage.removeItem("color-scheme");
    else localStorage.setItem("color-scheme", choice);
    this.#paint();
    // Le système a pu changer pendant qu'on ne l'écoutait plus ; la page met un instant à le retrouver.
    if (choice === "system") setTimeout(() => this.#listen(), 500);
  }

  /** Un thème imposé à la fenêtre l'est aussi à la page, qui ne sait alors plus rien du système. */
  #listen(): void {
    if (this.choice !== "system") return;
    this.#system = system.matches ? "dark" : "light";
    this.#paint();
  }

  #paint(): void {
    root.dataset.scheme = this.scheme;
    root.dataset.theme = this.current;
    if (meta) meta.content = this.scheme;
    const color = channels(getComputedStyle(root).backgroundColor);
    if (color) void api.dressWindow(color, this.choice === "system" ? null : this.choice);
  }
}

export const theme = new ThemeChoice();
