const time = new Intl.DateTimeFormat("fr", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" });
const year = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short", year: "numeric" });

const month = new Intl.DateTimeFormat("fr", { month: "long" });
const monthYear = new Intl.DateTimeFormat("fr", { month: "long", year: "numeric" });
const weekday = new Intl.DateTimeFormat("fr", { weekday: "long", day: "numeric", month: "long" });
const fullDay = new Intl.DateTimeFormat("fr", { weekday: "short", day: "numeric", month: "long", year: "numeric" });

export const timeOf = (iso: string): string => time.format(new Date(iso));

/** « Aujourd'hui », « Hier », sinon le jour en toutes lettres. */
export function dayName(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return "Hier";
  return capital((date.getFullYear() === now.getFullYear() ? weekday : fullDay).format(date));
}

const capital = (name: string): string => name[0]!.toUpperCase() + name.slice(1);

/** De plus en plus large en remontant le temps : « Aujourd'hui », « Hier », « Cette semaine », puis le mois. */
export function spanName(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
  // L'horloge d'un autre PC peut avancer un peu.
  if (date >= day(0)) return "Aujourd'hui";
  if (date >= day(1)) return "Hier";
  // La semaine commence lundi.
  if (date >= day((now.getDay() + 6) % 7)) return "Cette semaine";
  return capital((date.getFullYear() === now.getFullYear() ? month : monthYear).format(date));
}

export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return time.format(date);
  return (date.getFullYear() === now.getFullYear() ? day : year).format(date);
}
