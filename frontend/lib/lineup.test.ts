import { describe, it, expect } from "vitest";
import { lineupEntries, lineupLine } from "./lineup";
import { Round } from "./types";

function round(overrides: Partial<Round> = {}): Round {
  return {
    id: "r1",
    jamId: "jam",
    roundNumber: 2,
    status: "upcoming",
    createdAt: "",
    startedAt: null,
    slots: [],
    ...overrides,
  };
}

describe("lineupEntries", () => {
  it("returns an empty list for no round", () => {
    expect(lineupEntries(null)).toEqual([]);
  });

  it("includes only filled slots", () => {
    const r = round({
      slots: [
        { id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "Sam" },
        { id: "s2", roundId: "r1", instrument: "guitar", slotIndex: 0, musicianId: null },
      ],
    });
    expect(lineupEntries(r)).toEqual([{ name: "Sam", instrument: "drums" }]);
  });
});

describe("lineupLine", () => {
  it("says no one is queued when there's no round", () => {
    expect(lineupLine(null)).toBe("No one queued up yet");
  });

  it("flags an unset lineup when nothing's filled", () => {
    const r = round({ slots: [{ id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: null }] });
    expect(lineupLine(r)).toBe("Round 2 — lineup not set yet");
  });

  it("joins filled entries with a middle dot", () => {
    const r = round({
      slots: [
        { id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "Sam" },
        { id: "s2", roundId: "r1", instrument: "bass", slotIndex: 0, musicianId: "m2", musicianName: "Lee" },
      ],
    });
    expect(lineupLine(r)).toBe("Sam (drums) · Lee (bass)");
  });
});
