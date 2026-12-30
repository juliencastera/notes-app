import { expect, test } from "vitest";

import { DEFAULT_OPENING, expectedProfile } from "../src/lib/opening";
import { laterChoices, soonChoices } from "../src/lib/when";

const hours = { ...DEFAULT_OPENING, kind: "hours", profile: "pro", other: "perso" } as const;
/** Lundi 4 janvier 2027. */
const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute);

test("selon l'heure et le jour", () => {
  expect(expectedProfile(hours, at(4, 8, 59))).toBe("perso");
  expect(expectedProfile(hours, at(4, 9))).toBe("pro");
  expect(expectedProfile(hours, at(4, 17, 59))).toBe("pro");
  expect(expectedProfile(hours, at(4, 18))).toBe("perso");
  expect(expectedProfile(hours, at(9, 10))).toBe("perso");
});

test("une plage qui passe minuit appartient au jour où elle commence", () => {
  const night = { ...hours, days: [5], from: "22:00", to: "06:00" };
  expect(expectedProfile(night, at(8, 23))).toBe("pro");
  expect(expectedProfile(night, at(9, 5))).toBe("pro");
  expect(expectedProfile(night, at(9, 23))).toBe("perso");
  expect(expectedProfile(night, at(8, 5))).toBe("perso");
});

test("toujours, ou jamais", () => {
  expect(expectedProfile({ ...hours, kind: "always" }, at(9, 3))).toBe("pro");
  expect(expectedProfile({ ...hours, kind: "last" }, at(4, 10))).toBeNull();
  expect(expectedProfile({ ...DEFAULT_OPENING, kind: "always" })).toBeNull();
});

test("choix rapides d'un rappel", () => {
  const now = at(4, 17, 30);
  expect(soonChoices(now.getTime() + 1000)[0]).toEqual(["15 min", "2027-01-04T17:46"]);
  expect(laterChoices(now).map(([, due]) => due)).toEqual(["2027-01-04T18:00", "2027-01-05T09:00", "2027-01-11T09:00"]);
  expect(laterChoices(at(4, 18))).toHaveLength(2);
});
