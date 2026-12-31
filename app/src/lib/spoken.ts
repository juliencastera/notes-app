/** Les échéances écrites comme on les dit, dans la langue de l'interface : « demain 9h », « dans 2 jours », « tomorrow 3pm ». */

import { language } from "./lang";
import { localMinute } from "./tokens";

export interface Spoken {
  /** Valeur du jeton `due:`. */
  due: string;
  from: number;
  to: number;
}

/** Une façon de dire les dates. Les motifs nomment leurs morceaux pareil dans toutes les langues. */
interface Grammar {
  withDay: RegExp;
  /** Une heure seule. */
  onlyTime: RegExp;
  days: readonly string[];
  /** Le début de chaque mois. */
  months: readonly RegExp[];
  numbers: readonly string[];
  /** Combien de jours après aujourd'hui, pour `near`. */
  ahead: (near: string) => number;
  weekend: RegExp;
  units: Readonly<Record<"minute" | "hour" | "week" | "month", RegExp>>;
  /** L'heure d'un moment de la journée. */
  partHour: (part: string) => number;
  /** `null` si cette heure n'existe pas. */
  hourOf: (text: string) => [hour: number, minute: number] | null;
}

const [MORNING, NOON, AFTERNOON, EVENING] = [9, 12, 14, 18];
const START = String.raw`(?<![\p{L}\p{N}'’/:-])`;
const END = String.raw`(?![\p{L}\p{N}/:]|-\p{L})`;
const digits = (text: string) => [...text.matchAll(/\d+/g)].map(Number);

function french(): Grammar {
  const days = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const numbers = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
  const time = String.raw`(?:(?:[àa]|vers)\s+)?(?:\d{1,2}\s?h(?:\s?[0-5]\d)?|\d{1,2}:[0-5]\d|midi)`;
  const month = String.raw`(?:janv(?:ier|\.)?|f[ée]vr(?:ier|\.)?|mars|avr(?:il|\.)|mai|juin|juil(?:let|\.)|ao[uû]t|sept(?:embre|\.)|oct(?:obre|\.)|nov(?:embre|\.)|d[ée]c(?:embre|\.))`;
  const day = [
    String.raw`(?<near>apr[èe]s[-\s]demain|demain|aujourd['’]?hui|ce(?=\s+(?:matin|midi|soir)\b)|cet(?=\s+apr[èe]s))`,
    String.raw`(?<weekday>${days.join("|")})(?:\s+prochain)?`,
    String.raw`dans\s+(?<count>\d{1,3}|une?|${numbers.slice(2).join("|")})\s?(?<unit>min(?:utes?)?|h(?:eures?)?|jours?|j|semaines?|mois)`,
    String.raw`(?:le\s+)?(?<date>\d{1,2}|1er)\s+(?<month>${month})(?:\s+(?<year>20\d{2}))?`,
    String.raw`le\s+(?<numeric>\d{1,2}\/\d{1,2}(?:\/20\d{2})?)`,
    String.raw`(?<soon>ce\s+week-?end|(?:la\s+)?semaine\s+prochaine)`,
  ].join("|");
  const part = String.raw`(?<part>matin|midi|soir|apr[èe]s[-\s]midi)`;
  // « le compte rendu de lundi » parle d'un jour, il n'en fixe pas un.
  const about = String.raw`(?<!(?:^|\s)(?:de|du|depuis|chaque)\s+(?:le\s+)?)`;
  return {
    withDay: new RegExp(
      String.raw`${START}${about}(?:(?:pour|avant)\s+)?(?:(?<before>${time})\s+)?(?:${day})(?:\s+${part})?(?:,?\s+(?<after>${time}))?${END}`,
      "giu",
    ),
    // Elle demande « à » : « réunion 2h » dit une durée.
    onlyTime: new RegExp(String.raw`${START}(?<!h\d*\s+)(?<time>[àa]\s+${time.slice(time.indexOf("(?:\\d"))})${END}`, "giu"),
    days,
    months: [/^janv/, /^f[ée]v/, /^mars/, /^avr/, /^mai/, /^juin/, /^juil/, /^ao[uû]/, /^sept/, /^oct/, /^nov/, /^d[ée]c/],
    numbers,
    ahead: (near) => (near.startsWith("apr") ? 2 : near === "demain" ? 1 : 0),
    weekend: /week/,
    units: { minute: /^min/, hour: /^h/, week: /^s/, month: /^mois/ },
    partHour: (part) => ({ matin: MORNING, midi: NOON, soir: EVENING })[part] ?? AFTERNOON,
    hourOf(text) {
      if (text.endsWith("midi")) return [NOON, 0];
      const [hour = 0, minute = 0] = digits(text);
      return hour < 24 ? [hour, minute] : null;
    },
  };
}

function english(): Grammar {
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  // « at 3 » ne dit pas s'il s'agit du matin : l'heure veut « am », « pm » ou ses minutes.
  const clock = String.raw`(?:\d{1,2}(?::[0-5]\d)?\s?[ap](?:m|\.m\.)|\d{1,2}:[0-5]\d|noon)`;
  const time = String.raw`(?:(?:at|around|by)\s+)?${clock}`;
  const month = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
  const date = String.raw`(?:st|nd|rd|th)?`;
  const day = [
    String.raw`(?<near>(?:the\s+)?day\s+after\s+tomorrow|tomorrow|today|tonight|this(?=\s+(?:morning|afternoon|evening)\b))`,
    String.raw`(?:(?:next|this)\s+)?(?<weekday>${days.join("|")})`,
    String.raw`in\s+(?<count>\d{1,3}|an?|${numbers.slice(1).join("|")})\s?(?<unit>min(?:ute)?s?|h(?:(?:ou)?rs?)?|days?|weeks?|months?)`,
    String.raw`(?:the\s+)?(?<date>\d{1,2})${date}\s+(?:of\s+)?(?<month>${month})(?:,?\s+(?<year>20\d{2}))?`,
    String.raw`(?<month2>${month})\s+(?<date2>\d{1,2})${date}(?:,?\s+(?<year2>20\d{2}))?`,
    String.raw`(?<soon>this\s+weekend|next\s+week)`,
  ].join("|");
  const part = String.raw`(?:in\s+the\s+)?(?<part>morning|afternoon|evening|night)`;
  // « Monday's report », « the minutes of Monday » : ces jours-là ne fixent rien.
  const about = String.raw`(?<!(?:^|\s)(?:of|from|since|every|each|last)\s+(?:the\s+)?)`;
  const end = String.raw`(?!['’]\p{L})${END}`;
  return {
    withDay: new RegExp(
      String.raw`${START}${about}(?:(?:on|for|by|before)\s+)?(?:(?<before>${time})\s+(?:on\s+)?)?(?:${day})(?:\s+${part})?(?:,?\s+(?<after>${time}))?${end}`,
      "giu",
    ),
    onlyTime: new RegExp(String.raw`${START}(?<time>at\s+${clock})${end}`, "giu"),
    days,
    months: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].map((name) => new RegExp(`^${name}`)),
    numbers,
    ahead: (near) => (near.includes("after") ? 2 : near === "tomorrow" ? 1 : 0),
    weekend: /weekend/,
    units: { minute: /^min/, hour: /^h/, week: /^w/, month: /^mon/ },
    partHour: (part) => ({ morning: MORNING, afternoon: AFTERNOON })[part] ?? EVENING,
    hourOf(text) {
      if (text.endsWith("noon")) return [NOON, 0];
      const [hour = 0, minute = 0] = digits(text);
      const half = /([ap])\.?m\.?$/.exec(text)?.[1];
      if (!half) return hour < 24 ? [hour, minute] : null;
      return hour >= 1 && hour <= 12 ? [(hour % 12) + (half === "p" ? 12 : 0), minute] : null;
    },
  };
}

const grammar = language === "en" ? english() : french();

function withDay(groups: Record<string, string | undefined>, now: Date): string | null {
  const day = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const to = (name: number) => day((name - now.getDay() + 7) % 7 || 7);
  const { days, months, numbers, units } = grammar;
  const { near, weekday, count, unit, numeric, soon } = groups;
  const date = groups.date ?? groups.date2;
  const month = groups.month ?? groups.month2;
  const year = groups.year ?? groups.year2;

  let at: Date;
  if (near) at = day(grammar.ahead(near));
  else if (weekday) at = to(days.indexOf(weekday));
  else if (soon) at = grammar.weekend.test(soon) ? (now.getDay() === 6 ? day(0) : to(6)) : to(1);
  else if (count && unit) {
    const many = Number(count) || Math.max(numbers.indexOf(count), 1);
    if (units.minute.test(unit) || units.hour.test(unit)) {
      const minutes = many * (units.hour.test(unit) ? 60 : 1);
      return localMinute(new Date(Math.ceil(now.getTime() / 60_000 + minutes) * 60_000));
    }
    if (units.month.test(unit)) {
      // Le 31 dans un mois : le dernier jour du mois d'après, pas le début du suivant.
      const last = new Date(now.getFullYear(), now.getMonth() + many + 1, 0).getDate();
      at = new Date(now.getFullYear(), now.getMonth() + many, Math.min(now.getDate(), last));
    } else at = day(many * (units.week.test(unit) ? 7 : 1));
  } else {
    const [d, m, y] = numeric
      ? numeric.split("/").map(Number)
      : [parseInt(date!, 10), months.findIndex((name) => name.test(month!)) + 1, Number(year) || undefined];
    at = new Date(y ?? now.getFullYear(), m! - 1, d);
    if (!y && at < day(0)) at = new Date(now.getFullYear() + 1, m! - 1, d);
    if (at.getDate() !== d || at.getMonth() !== m! - 1) return null;
  }

  const said = groups.after ?? groups.before;
  const part = groups.part ?? (near === "tonight" ? "evening" : undefined);
  const hour = said ? grammar.hourOf(said) : part ? ([grammar.partHour(part), 0] as const) : undefined;
  if (hour === null) return null;
  const whole = localMinute(at).slice(0, 10);
  if (!hour) return whole;
  // « ce soir » écrit à 21 h : c'est encore ce soir, mais 18 h est passé.
  const full = localMinute(new Date(at.getFullYear(), at.getMonth(), at.getDate(), ...hour));
  return !said && full <= localMinute(now) ? whole : full;
}

function withTime(time: string, now: Date): string | null {
  const hour = grammar.hourOf(time);
  if (!hour) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), ...hour);
  if (today <= now) today.setDate(today.getDate() + 1);
  return localMinute(today);
}

const lower = (groups: Record<string, string | undefined>) =>
  Object.fromEntries(Object.entries(groups).map(([name, text]) => [name, text?.toLowerCase()]));

/** La dernière échéance dite dans le texte, `null` si aucune. `refused` : celle dont on ne veut pas. */
export function readSpoken(text: string, refused = "", now = new Date()): Spoken | null {
  if (/(?:^|\s)due:/.test(text)) return null;
  const read = (pattern: RegExp, value: (groups: Record<string, string | undefined>) => string | null) =>
    [...text.matchAll(pattern)]
      .map((match) => ({ due: value(lower(match.groups!)), from: match.index, to: match.index + match[0].length }))
      .findLast((found): found is Spoken => {
        const said = text.slice(found.from, found.to).toLowerCase();
        return found.due !== null && !refused.toLowerCase().startsWith(said) && withoutSpoken(text, found) !== "";
      });
  return read(grammar.withDay, (groups) => withDay(groups, now)) ?? read(grammar.onlyTime, ({ time }) => withTime(time!, now)) ?? null;
}

/** Le reste du todo, une fois l'échéance devenue une pastille. */
export function withoutSpoken(text: string, { from, to }: Pick<Spoken, "from" | "to">): string {
  const before = text.slice(0, from).replace(/[\s,]+$/, "");
  const after = text.slice(to).replace(/^[\s,]+/, "");
  return [before, after].filter(Boolean).join(" ");
}
