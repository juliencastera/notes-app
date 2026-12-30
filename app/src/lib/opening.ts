/** Le profil à montrer en arrivant dans l'application. Réglé sur chaque PC, jamais synchronisé. */

export interface Opening {
  /** `last` : celui qu'on avait quitté. */
  kind: "last" | "always" | "hours";
  /** Profil de toujours, ou des heures choisies. */
  profile: string;
  /** Profil du reste du temps. */
  other: string;
  /** 0 : dimanche, comme `Date.getDay`. */
  days: number[];
  /** `HH:MM`. Une fin avant le début passe minuit. */
  from: string;
  to: string;
}

const KEY = "opening";

export const DEFAULT_OPENING: Opening = {
  kind: "last",
  profile: "",
  other: "",
  days: [1, 2, 3, 4, 5],
  from: "09:00",
  to: "18:00",
};

export function readOpening(): Opening {
  try {
    return { ...DEFAULT_OPENING, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Opening>) };
  } catch {
    return DEFAULT_OPENING;
  }
}

export function writeOpening(opening: Opening): void {
  localStorage.setItem(KEY, JSON.stringify(opening));
}

/** `null` : rien à imposer. */
export function expectedProfile({ kind, profile, other, days, from, to }: Opening, now = new Date()): string | null {
  if (kind === "last") return null;
  if (kind === "always") return profile || null;
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const today = now.getDay();
  const yesterday = (today + 6) % 7;
  const inside =
    from <= to
      ? days.includes(today) && time >= from && time < to
      : (days.includes(today) && time >= from) || (days.includes(yesterday) && time < to);
  return (inside ? profile : other) || null;
}
