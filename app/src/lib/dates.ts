import { LOCALE, t } from "./lang";

const time = new Intl.DateTimeFormat(LOCALE, { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short" });
const year = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" });

const month = new Intl.DateTimeFormat(LOCALE, { month: "long" });
const monthYear = new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric" });
const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" });
const fullDay = new Intl.DateTimeFormat(LOCALE, { weekday: "short", day: "numeric", month: "long", year: "numeric" });

const moment = new Intl.DateTimeFormat(LOCALE, { dateStyle: "long" });

/** « 8 janvier 2027 à 14:30 ». */
export const momentName = (date: Date): string => t(`${moment.format(date)} à ${time.format(date)}`, `${moment.format(date)} at ${time.format(date)}`);

export const timeOf = (iso: string): string => time.format(new Date(iso));

/** « Aujourd'hui », « Hier », sinon le jour en toutes lettres. */
export function dayName(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (date.toDateString() === now.toDateString()) return t("Aujourd'hui", "Today");
  if (date.toDateString() === yesterday.toDateString()) return t("Hier", "Yesterday");
  return capital((date.getFullYear() === now.getFullYear() ? weekday : fullDay).format(date));
}

const capital = (name: string): string => name[0]!.toUpperCase() + name.slice(1);

/** De plus en plus large en remontant le temps : « Aujourd'hui », « Hier », « Cette semaine », puis le mois. */
export function spanName(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const day = (ago: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
  // L'horloge d'un autre PC peut avancer un peu.
  if (date >= day(0)) return t("Aujourd'hui", "Today");
  if (date >= day(1)) return t("Hier", "Yesterday");
  // La semaine commence lundi.
  if (date >= day((now.getDay() + 6) % 7)) return t("Cette semaine", "This week");
  return capital((date.getFullYear() === now.getFullYear() ? month : monthYear).format(date));
}

export function shortDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (date.toDateString() === now.toDateString()) return time.format(date);
  return (date.getFullYear() === now.getFullYear() ? day : year).format(date);
}
