import { cleanNote } from "./itemNote";

export interface NoteLady {
  id: string;
  name: string;
}

interface LadyLike {
  id: string;
  name: string;
  nickname?: string | null;
}

const BURMESE = /[\u1000-\u109f]/;
const SEPARATORS = /[/+,\u104a\u104b\n]+/;

/**
 * The same name typed on two keyboards can put Burmese marks in a different
 * order, so names are compared by their letters, whatever the order.
 */
const nameKey = (text: string) =>
  [...text.normalize("NFC").toLowerCase().replace(/[\s\u200b-\u200d"]/g, "")].sort().join("");

const ladyIndex = (ladies: LadyLike[]) => {
  const index = new Map<string, NoteLady | null>();
  for (const lady of ladies) {
    const shown = { id: lady.id, name: lady.nickname || lady.name };
    for (const key of new Set([lady.name, lady.nickname].filter(Boolean).map((n) => nameKey(n!)))) {
      if (!key) continue;
      const known = index.get(key);
      index.set(key, known === undefined || known?.id === lady.id ? shown : null);
    }
  }
  return index;
};

/** A lady the text names; `ဖူး"` is the ditto for ဖူးဖူး. */
const ladyNamed = (text: string, index: Map<string, NoteLady | null>) => {
  const word = text.trim();
  if (!word) return undefined;
  const base = word.replace(/"+$/, "").trim();
  const ditto = word !== base && BURMESE.test(base) ? index.get(nameKey(base + base)) : undefined;
  return ditto || index.get(nameKey(word)) || index.get(nameKey(base)) || undefined;
};

/**
 * The ladies named in an item's note, and what is left of the note once their
 * names are taken out.
 */
export const ladiesInNote = (
  note: string | undefined,
  ladies: LadyLike[]
): { ladies: NoteLady[]; rest?: string } => {
  if (!note?.trim() || !ladies.length) return { ladies: [], rest: cleanNote(note) };
  const index = ladyIndex(ladies);
  const found: NoteLady[] = [];
  const kept: string[] = [];
  const take = (lady: NoteLady) => {
    if (!found.some((entry) => entry.id === lady.id)) found.push(lady);
  };
  for (const part of note.split(SEPARATORS)) {
    const whole = ladyNamed(part, index);
    if (whole) {
      take(whole);
      continue;
    }
    const words = part.trim().split(/\s+/).filter(Boolean);
    const left = words.filter((word) => {
      const lady = ladyNamed(word, index);
      if (lady) take(lady);
      return !lady;
    });
    if (left.length) kept.push(left.join(" "));
  }
  if (!found.length) return { ladies: [], rest: cleanNote(note) };
  return { ladies: found, rest: cleanNote(kept.join(", ")) };
};

/**
 * What saving a note does: the ladies it names become who ordered the item, one
 * row each when the quantity shares out evenly. When it does not, the lady
 * picked is used; with none picked the note stays as typed.
 */
export const resolveNoteLadies = (
  note: string | undefined,
  ladies: LadyLike[] | undefined,
  quantity: number,
  picked?: string
): { note?: string; orderedBy?: NoteLady[]; mustPick?: NoteLady[] } => {
  const found = ladiesInNote(note, ladies || []);
  if (!found.ladies.length) return { note: cleanNote(note) };
  if (found.ladies.length === 1) return { note: found.rest, orderedBy: found.ladies };
  if (Number.isInteger(quantity / found.ladies.length)) {
    return { note: found.rest, orderedBy: found.ladies };
  }
  const chosen = found.ladies.find((lady) => lady.id === picked);
  return chosen
    ? { note: found.rest, orderedBy: [chosen] }
    : { note: cleanNote(note), mustPick: found.ladies };
};
