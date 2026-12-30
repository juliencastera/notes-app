/** Les échéances écrites comme on les dit : « demain 9h », « lundi soir », « dans 2 jours », « 5 janvier à midi ». */

import { localMinute } from "./tokens";

export interface Spoken {
  /** Valeur du jeton `due:`. */
  due: string;
  from: number;
  to: number;
}

const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = [/^janv/, /^f[ée]v/, /^mars/, /^avr/, /^mai/, /^juin/, /^juil/, /^ao[uû]/, /^sept/, /^oct/, /^nov/, /^d[ée]c/];
const NUMBERS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
const HOURS: Record<string, number> = { matin: 9, midi: 12, soir: 18 };
const AFTERNOON = 14;

const TIME = String.raw`(?:(?:[àa]|vers)\s+)?(?:\d{1,2}\s?h(?:\s?[0-5]\d)?|\d{1,2}:[0-5]\d|midi)`;
const MONTH = String.raw`(?:janv(?:ier|\.)?|f[ée]vr(?:ier|\.)?|mars|avr(?:il|\.)|mai|juin|juil(?:let|\.)|ao[uû]t|sept(?:embre|\.)|oct(?:obre|\.)|nov(?:embre|\.)|d[ée]c(?:embre|\.))`;
const DAY = [
  String.raw`(?<near>apr[èe]s[-\s]demain|demain|aujourd['’]?hui|ce(?=\s+(?:matin|midi|soir)\b)|cet(?=\s+apr[èe]s))`,
  String.raw`(?<weekday>${DAYS.join("|")})(?:\s+prochain)?`,
  String.raw`dans\s+(?<count>\d{1,3}|une?|${NUMBERS.slice(2).join("|")})\s?(?<unit>min(?:utes?)?|h(?:eures?)?|jours?|j|semaines?|mois)`,
  String.raw`(?:le\s+)?(?<date>\d{1,2}|1er)\s+(?<month>${MONTH})(?:\s+(?<year>20\d{2}))?`,
  String.raw`le\s+(?<numeric>\d{1,2}\/\d{1,2}(?:\/20\d{2})?)`,
  String.raw`(?<soon>ce\s+week-?end|(?:la\s+)?semaine\s+prochaine)`,
].join("|");
const PART = String.raw`(?<part>matin|midi|soir|apr[èe]s[-\s]midi)`;

const START = String.raw`(?<![\p{L}\p{N}'’/:-])`;
const END = String.raw`(?![\p{L}\p{N}/:]|-\p{L})`;
/** « le compte rendu de lundi » parle d'un jour, il n'en fixe pas un. */
const ABOUT = String.raw`(?<!(?:^|\s)(?:de|du|depuis|chaque)\s+(?:le\s+)?)`;

const WITH_DAY = new RegExp(
  String.raw`${START}${ABOUT}(?:(?:pour|avant)\s+)?(?:(?<before>${TIME})\s+)?(?:${DAY})(?:\s+${PART})?(?:,?\s+(?<after>${TIME}))?${END}`,
  "giu",
);
/** Une heure seule demande « à » : « réunion 2h » dit une durée. */
const ONLY_TIME = new RegExp(String.raw`${START}(?<!h\d*\s+)(?<time>[àa]\s+${TIME.slice(TIME.indexOf("(?:\\d"))})${END}`, "giu");

function hourOf(text: string): [hour: number, minute: number] | null {
  if (/midi$/i.test(text)) return [12, 0];
  const [hour = 0, minute = 0] = [...text.matchAll(/\d+/g)].map(Number);
  return hour < 24 ? [hour, minute] : null;
}

function withDay(groups: Record<string, string | undefined>, now: Date): string | null {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const to = (name: number) => day((name - now.getDay() + 7) % 7 || 7);
  const { near, weekday, count, unit, date, month, year, numeric, soon } = groups;

  let at: Date;
  if (near) at = day(/^apr/i.test(near) ? 2 : /^demain/i.test(near) ? 1 : 0);
  else if (weekday) at = to(DAYS.indexOf(weekday.toLowerCase()));
  else if (soon) at = /week/i.test(soon) ? (now.getDay() === 6 ? day(0) : to(6)) : to(1);
  else if (count && unit) {
    const many = Number(count) || Math.max(NUMBERS.indexOf(count.toLowerCase()), 1);
    if (/^(min|h)/i.test(unit)) {
      const minutes = many * (/^h/i.test(unit) ? 60 : 1);
      return localMinute(new Date(Math.ceil(now.getTime() / 60_000 + minutes) * 60_000));
    }
    if (/^mois/i.test(unit)) {
      // Le 31 dans un mois : le dernier jour du mois d'après, pas le début du suivant.
      const last = new Date(now.getFullYear(), now.getMonth() + many + 1, 0).getDate();
      at = new Date(now.getFullYear(), now.getMonth() + many, Math.min(now.getDate(), last));
    } else at = day(many * (/^s/i.test(unit) ? 7 : 1));
  } else {
    const [d, m, y] = numeric
      ? numeric.split("/").map(Number)
      : [parseInt(date!, 10), MONTHS.findIndex((name) => name.test(month!.toLowerCase())) + 1, Number(year) || undefined];
    at = new Date(y ?? now.getFullYear(), m! - 1, d);
    if (!y && at < day(0)) at = new Date(now.getFullYear() + 1, m! - 1, d);
    if (at.getDate() !== d || at.getMonth() !== m! - 1) return null;
  }

  const said = groups.after ?? groups.before;
  const part = groups.part?.toLowerCase();
  const hour = said ? hourOf(said) : part ? ([HOURS[part] ?? AFTERNOON, 0] as const) : undefined;
  if (hour === null) return null;
  const whole = localMinute(at).slice(0, 10);
  if (!hour) return whole;
  // « ce soir » écrit à 21 h : c'est encore ce soir, mais 18 h est passé.
  const full = localMinute(new Date(at.getFullYear(), at.getMonth(), at.getDate(), ...hour));
  return !said && full <= localMinute(now) ? whole : full;
}

function withTime(time: string, now: Date): string | null {
  const hour = hourOf(time);
  if (!hour) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), ...hour);
  if (today <= now) today.setDate(today.getDate() + 1);
  return localMinute(today);
}

/** La dernière échéance dite dans le texte, `null` si aucune. `refused` : celle dont on ne veut pas. */
export function readSpoken(text: string, refused = "", now = new Date()): Spoken | null {
  if (/(?:^|\s)due:/.test(text)) return null;
  const read = (pattern: RegExp, value: (groups: Record<string, string | undefined>) => string | null) =>
    [...text.matchAll(pattern)]
      .map((match) => ({ due: value(match.groups!), from: match.index, to: match.index + match[0].length }))
      .findLast((found): found is Spoken => {
        const said = text.slice(found.from, found.to).toLowerCase();
        return found.due !== null && !refused.toLowerCase().startsWith(said) && withoutSpoken(text, found) !== "";
      });
  return read(WITH_DAY, (groups) => withDay(groups, now)) ?? read(ONLY_TIME, ({ time }) => withTime(time!, now)) ?? null;
}

/** Le reste du todo, une fois l'échéance devenue une pastille. */
export function withoutSpoken(text: string, { from, to }: Pick<Spoken, "from" | "to">): string {
  const before = text.slice(0, from).replace(/[\s,]+$/, "");
  const after = text.slice(to).replace(/^[\s,]+/, "");
  return [before, after].filter(Boolean).join(" ");
}
