import { Round } from "./types";
import { properCase } from "./textCase";

export interface LineupEntry {
  name: string;
  instrument: string;
}

// Mirrors the backend's generator.FlexInstrument sentinel: a slot not
// tied to any specific role requirement, filled from the wider pool.
export const FLEX_INSTRUMENT = "";

export function isFlexSlot(instrument: string): boolean {
  return instrument === FLEX_INSTRUMENT;
}

// Friendly label for a slot's instrument — "Any" for a flex slot
// instead of a confusing blank string.
export function instrumentLabel(instrument: string): string {
  return isFlexSlot(instrument) ? "Any" : instrument;
}

// Names are proper-cased here so every place that renders a lineup
// (manage, the ticker, the visualizer, the NEXT UP screen) gets
// consistent casing for free instead of each reimplementing it.
export function lineupEntries(round: Round | null): LineupEntry[] {
  if (!round) return [];
  return round.slots
    .filter((s) => !!s.musicianName)
    .map((s) => ({ name: properCase(s.musicianName as string), instrument: instrumentLabel(s.instrument) }));
}

// One-line summary used in compact panels — "Sam (drums) · Lee (bass)",
// or an explanation of why there's nothing to show yet.
export function lineupLine(round: Round | null): string {
  if (!round) return "No one queued up yet";
  const entries = lineupEntries(round);
  if (entries.length === 0) return `Round ${round.roundNumber} — lineup not set yet`;
  return entries.map((e) => `${e.name} (${e.instrument})`).join(" · ");
}

// True exactly when a round is current and there's nothing queued up
// after it — the schedule's final round, mid-play. Drives the
// "LAST SET!" ticker copy instead of a misleading "no one queued up".
export function isLastRound(current: Round | null, next: Round | null): boolean {
  return current !== null && next === null;
}
