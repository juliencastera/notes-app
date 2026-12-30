/** Comparaison de deux versions d'une note, passage par passage. */

export type Piece = { same: string } | { theirs: string; ours: string };
export type Choice = "theirs" | "ours" | "both";

/** Au-delà, comparer finement coûterait trop : tout le milieu devient un seul passage. */
const MOST_CELLS = 4_000_000;

/** Suites communes et suites différentes, dans l'ordre. */
function runs(a: string[], b: string[]): Piece[] {
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);

  const pieces: Piece[] = [];
  const same = (text: string) => {
    const last = pieces.at(-1);
    if (last && "same" in last) last.same += text;
    else if (text) pieces.push({ same: text });
  };
  const differ = (theirs: string, ours: string) => {
    const last = pieces.at(-1);
    if (last && "theirs" in last) {
      last.theirs += theirs;
      last.ours += ours;
    } else if (theirs || ours) pieces.push({ theirs, ours });
  };

  same(a.slice(0, start).join(""));
  const width = y.length + 1;
  if (x.length * y.length > MOST_CELLS) differ(x.join(""), y.join(""));
  else {
    // Plus longue suite commune entre x[i..] et y[j..].
    const common = new Uint32Array((x.length + 1) * width);
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        common[i * width + j] =
          x[i] === y[j]
            ? common[(i + 1) * width + j + 1]! + 1
            : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) {
        same(x[i]!);
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) {
        differ(x[i++]!, "");
      } else differ("", y[j++]!);
    }
  }
  same(a.slice(a.length - end).join(""));
  return pieces;
}

/** Ligne à ligne, l'unité dans laquelle on choisit. */
export function compare(theirs: string, ours: string): Piece[] {
  const lines = (text: string) => text.split(/(?<=\n)/).filter(Boolean);
  return runs(lines(theirs), lines(ours));
}

/** Mot à mot, pour montrer dans un passage ce qui a changé. */
export function compareWords(theirs: string, ours: string): Piece[] {
  const words = (text: string) => text.match(/[\p{L}\p{N}]+|\s+|[^\p{L}\p{N}\s]/gu) ?? [];
  return runs(words(theirs), words(ours));
}

export function assemble(pieces: Piece[], choices: readonly (Choice | undefined)[]): string {
  let index = 0;
  let text = "";
  const add = (part: string) => {
    if (part && text && !text.endsWith("\n")) text += "\n";
    text += part;
  };
  for (const piece of pieces) {
    if ("same" in piece) add(piece.same);
    else {
      const choice = choices[index++];
      if (choice !== "ours") add(piece.theirs);
      if (choice !== "theirs") add(piece.ours);
    }
  }
  return text;
}

/** Où se retrouve une position de `before` une fois le texte devenu `after`. */
export function carry(offset: number, before: string, after: string): number {
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start++;
  if (offset <= start) return offset;
  let end = 0;
  while (end < most - start && before.at(-1 - end) === after.at(-1 - end)) end++;
  if (offset >= before.length - end) return offset + after.length - before.length;
  return Math.min(offset, after.length - end);
}
