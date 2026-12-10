import { describe, it, expect } from "vitest";
import { lineupEntries, lineupLine, isLastRound, isFlexSlot, instrumentLabel } from "./lineup";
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

  it("proper-cases whatever casing the musician's name was stored with", () => {
    const r = round({
      slots: [{ id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "jOHN smith" }],
    });
    expect(lineupEntries(r)).toEqual([{ name: "John Smith", instrument: "drums" }]);
  });

  it("labels a flex slot (no instrument) as 'Any' instead of blank", () => {
    const r = round({
      slots: [{ id: "s1", roundId: "r1", instrument: "", slotIndex: 0, musicianId: "m1", musicianName: "Sam" }],
    });
    expect(lineupEntries(r)).toEqual([{ name: "Sam", instrument: "Any" }]);
  });
});

describe("isFlexSlot / instrumentLabel", () => {
  it("treats an empty instrument as a flex slot", () => {
    expect(isFlexSlot("")).toBe(true);
    expect(isFlexSlot("drums")).toBe(false);
  });

  it("labels a flex slot as 'Any' and leaves a real instrument alone", () => {
    expect(instrumentLabel("")).toBe("Any");
    expect(instrumentLabel("drums")).toBe("drums");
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

  it("formats a flex entry readably", () => {
    const r = round({
      slots: [{ id: "s1", roundId: "r1", instrument: "", slotIndex: 0, musicianId: "m1", musicianName: "Sam" }],
    });
    expect(lineupLine(r)).toBe("Sam (Any)");
  });
});

describe("isLastRound", () => {
  const some = round();

  it("is false when nothing is current", () => {
    expect(isLastRound(null, some)).toBe(false);
    expect(isLastRound(null, null)).toBe(false);
  });

  it("is false when a next round is queued up", () => {
    expect(isLastRound(some, round({ id: "r2" }))).toBe(false);
  });

  it("is true when current with nothing queued after it", () => {
    expect(isLastRound(some, null)).toBe(true);
  });
});
