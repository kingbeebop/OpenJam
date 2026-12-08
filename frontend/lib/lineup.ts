import { Round } from "./types";

export interface LineupEntry {
  name: string;
  instrument: string;
}

export function lineupEntries(round: Round | null): LineupEntry[] {
  if (!round) return [];
  return round.slots
    .filter((s) => !!s.musicianName)
    .map((s) => ({ name: s.musicianName as string, instrument: s.instrument }));
}

// One-line summary used in compact panels — "Sam (drums) · Lee (bass)",
// or an explanation of why there's nothing to show yet.
export function lineupLine(round: Round | null): string {
  if (!round) return "No one queued up yet";
  const entries = lineupEntries(round);
  if (entries.length === 0) return `Round ${round.roundNumber} — lineup not set yet`;
  return entries.map((e) => `${e.name} (${e.instrument})`).join(" · ");
}
