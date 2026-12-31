/** Teintes proposées, définies dans `app.css`, dans l'ordre du cercle des couleurs. */
export const COLORS = [
  ["teal", "Canard"],
  ["blue", "Bleu"],
  ["violet", "Violet"],
  ["pink", "Rose"],
  ["red", "Rouge"],
  ["orange", "Orange"],
  ["yellow", "Jaune"],
  ["lime", "Anis"],
  ["green", "Vert"],
] as const;

export type Color = (typeof COLORS)[number][0];

/** Celles des priorités, de la plus haute à la plus basse. */
export const PRIORITY_COLORS: Readonly<Record<string, Color>> = { 1: "red", 2: "orange", 3: "blue" };

/** La couleur d'office d'un nom : la même sur tous les PC, sans rien enregistrer. */
export function autoColor(name: string): Color {
  let hash = 2166136261;
  for (const letter of name.normalize("NFC").toLowerCase()) hash = Math.imul(hash ^ letter.codePointAt(0)!, 33) >>> 0;
  return COLORS[((hash ^ (hash >>> 15)) >>> 0) % COLORS.length]![0];
}

/** Celle d'un carnet ; aucune s'il n'a pas de fiche. */
export function colorOf({ slug, color }: { slug?: string; color?: string | null }): string | undefined {
  return color ?? (slug ? autoColor(slug) : undefined);
}

class TagColors {
  /** Celles choisies à la main ; les autres tags suivent `autoColor`. */
  chosen = $state.raw<Readonly<Record<string, string>>>({});

  /** Celles du disque. Pareilles, elles ne redessinent rien : on est peut-être en train d'écrire. */
  receive(colors: Record<string, string>): void {
    const text = (from: Readonly<Record<string, string>>) => JSON.stringify(Object.entries(from).toSorted());
    if (text(colors) !== text(this.chosen)) this.chosen = colors;
  }

  of(tag: string): string {
    return this.picked(tag) ?? autoColor(tag);
  }

  /** Un nom de couleur inconnu vient d'une version plus récente : on montre celle d'office. */
  picked(tag: string): string | null {
    const color = Object.hasOwn(this.chosen, tag) ? this.chosen[tag] : undefined;
    return COLORS.some(([name]) => name === color) ? color! : null;
  }
}

export const tagColors = new TagColors();
