import { Instrument, Musician } from "./types";

// Always shown first in the dropdown, in this order, regardless of
// popularity — the instruments almost every jam has someone for.
export const PINNED_INSTRUMENTS = ["guitar", "bass", "drums", "vocals", "keys"];

export function instrumentPopularity(musicians: Musician[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const m of musicians) {
    for (const inst of m.instruments) {
      counts.set(inst, (counts.get(inst) ?? 0) + 1);
    }
  }
  return counts;
}

// Pinned favorites first (in PINNED_INSTRUMENTS order), then the rest of
// the catalog ranked by how many musicians already play each one
// (ties broken alphabetically).
export function orderInstruments(instruments: Instrument[], musicians: Musician[]): Instrument[] {
  const popularity = instrumentPopularity(musicians);
  const pinned = PINNED_INSTRUMENTS.map((name) => instruments.find((i) => i.name === name)).filter(
    (i): i is Instrument => !!i
  );
  const pinnedNames = new Set(pinned.map((i) => i.name));
  const rest = [...instruments]
    .filter((i) => !pinnedNames.has(i.name))
    .sort((a, b) => {
      const diff = (popularity.get(b.name) ?? 0) - (popularity.get(a.name) ?? 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  return [...pinned, ...rest];
}

export function filterInstruments(ordered: Instrument[], query: string): Instrument[] {
  const q = query.trim().toLowerCase();
  if (!q) return ordered;
  return ordered.filter((i) => i.name.includes(q));
}
