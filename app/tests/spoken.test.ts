import { describe, expect, test } from "vitest";

import { readSpoken, withoutSpoken } from "../src/lib/spoken";

/** Mercredi 6 janvier 2027, 10 h 20. */
const NOW = new Date(2027, 0, 6, 10, 20);
const read = (text: string, now = NOW, refused = "") => {
  const found = readSpoken(text, refused, now);
  return found && `${withoutSpoken(text, found)} | ${found.due}`;
};

describe("échéances dites", () => {
  test.each([
    ["Appeler Paul demain 9h", "Appeler Paul | 2027-01-07T09:00"],
    ["Appeler Paul demain", "Appeler Paul | 2027-01-07"],
    ["Demain à 9h30, appeler Paul", "appeler Paul | 2027-01-07T09:30"],
    ["Appeler Paul demain 14:05 pour le devis", "Appeler Paul pour le devis | 2027-01-07T14:05"],
    ["Dîner à 20h demain", "Dîner | 2027-01-07T20:00"],
    ["Sortir le linge après-demain matin", "Sortir le linge | 2027-01-08T09:00"],
    ["Rendre le livre aujourd’hui", "Rendre le livre | 2027-01-06"],
    ["Pain ce soir", "Pain | 2027-01-06T18:00"],
    ["Pain ce matin", "Pain | 2027-01-06"],
    ["Colis cet après-midi", "Colis | 2027-01-06T14:00"],
    ["Rapport pour vendredi", "Rapport | 2027-01-08"],
    ["Marché mercredi", "Marché | 2027-01-13"],
    ["Bilan lundi prochain à midi", "Bilan | 2027-01-11T12:00"],
    ["Relancer dans 15 min", "Relancer | 2027-01-06T10:35"],
    ["Relancer dans 2h", "Relancer | 2027-01-06T12:20"],
    ["Relancer dans une semaine", "Relancer | 2027-01-13"],
    ["Relancer dans trois jours à 8h", "Relancer | 2027-01-09T08:00"],
    ["Impôts le 1er février", "Impôts | 2027-02-01"],
    ["Fête 5 janvier", "Fête | 2028-01-05"],
    ["Fête 14 juil. 2029 20h", "Fête | 2029-07-14T20:00"],
    ["Contrôle le 12/03", "Contrôle | 2027-03-12"],
    ["Contrôle le 12/03/2030 à 8h", "Contrôle | 2030-03-12T08:00"],
    ["Ranger ce week-end", "Ranger | 2027-01-09"],
    ["Ranger la semaine prochaine", "Ranger | 2027-01-11"],
    ["Sortir à 18h", "Sortir | 2027-01-06T18:00"],
    ["Sortir à 9h", "Sortir | 2027-01-07T09:00"],
    ["Réunion demain de 9h à 10h", "Réunion de 9h à 10h | 2027-01-07"],
  ])("%s", (text, expected) => expect(read(text)).toBe(expected));

  test.each([
    "Réunion 2h",
    "Réunion de 9h à 10h",
    "Relire le compte rendu de lundi",
    "Payer la facture du 5 janvier",
    "Arroser chaque mardi",
    "Lendemain de fête",
    "Vendre 1/2 lot",
    "Payer le 31/02",
    "Payer le 30 février",
    "Partir demain 27h",
    "Demain 9h",
    "Payer demain due:2027-01-09",
    "Appeler Dimanche-Dupont",
    "",
  ])("rien dans « %s »", (text) => expect(readSpoken(text, "", NOW)).toBeNull());

  test("à la fin d'un mois", () => {
    expect(read("Loyer dans un mois", new Date(2027, 0, 31))).toBe("Loyer | 2027-02-28");
    expect(read("Pain ce soir", new Date(2027, 0, 6, 21))).toBe("Pain | 2027-01-06");
  });

  test("une échéance refusée ne revient que précisée", () => {
    expect(read("Lire demain", NOW, "demain")).toBeNull();
    expect(read("Lire Demain", NOW, "demain 9h")).toBeNull();
    expect(read("Lire demain 8h", NOW, "demain 9h")).toBe("Lire | 2027-01-07T08:00");
    expect(read("Lire lundi, demain", NOW, "demain")).toBe("Lire demain | 2027-01-11");
  });
});
