import { localMinute } from "./tokens";
import { t } from "./lang";

/** À la minute suivante : « dans 15 min » ne doit pas sonner au bout de 14. */
export function soonChoices(now = Date.now()): (readonly [label: string, due: string])[] {
  return [15, 30, 60, 120].map((minutes) => {
    const date = new Date(Math.ceil(now / 60_000 + minutes) * 60_000);
    return [minutes < 60 ? `${minutes} min` : `${minutes / 60} h`, localMinute(date)] as const;
  });
}

export function laterChoices(now = new Date()): (readonly [label: string, due: string])[] {
  const at = (days: number, hour: number) =>
    localMinute(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour));
  const monday = (8 - now.getDay()) % 7 || 7;
  return [
    ...(now.getHours() < 18 ? [[t("Ce soir", "This evening"), at(0, 18)] as const] : []),
    [t("Demain matin", "Tomorrow morning"), at(1, 9)],
    [t("Lundi matin", "Monday morning"), at(monday, 9)],
  ];
}
