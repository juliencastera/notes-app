const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]')!;
const system = matchMedia("(prefers-color-scheme: dark)");

/** Le choix opposé au système est mémorisé ; revenir à celui du système efface le choix. */
export function toggleTheme(): void {
  const stored = localStorage.getItem("color-scheme");
  const current = stored ?? (system.matches ? "dark" : "light");
  const target = current === "dark" ? "light" : "dark";
  if (target === (system.matches ? "dark" : "light")) localStorage.removeItem("color-scheme");
  else localStorage.setItem("color-scheme", target);
  meta.content = localStorage.getItem("color-scheme") ?? "light dark";
}
