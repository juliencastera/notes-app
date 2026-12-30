const time = new Intl.DateTimeFormat("fr", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" });
const year = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", year: "numeric" });

const weekday = new Intl.DateTimeFormat("fr", { weekday: "long", day: "numeric", month: "long" });
const fullDay = new Intl.DateTimeFormat("fr", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

export const timeOf = (iso: string): string => time.format(new Date(iso));

/** « Aujourd'hui », « Hier », sinon le jour en toutes lettres. */
export function dayName(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  const name = (date.getFullYear() === now.getFullYear() ? weekday : fullDay).format(date);
  return name[0]!.toUpperCase() + name.slice(1);
}

export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return time.format(date);
  return (date.getFullYear() === now.getFullYear() ? day : year).format(date);
}
