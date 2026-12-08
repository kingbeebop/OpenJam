import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import NextUpTicker, { lineupText } from "./NextUpTicker";
import { Round } from "@/lib/types";

function round(overrides: Partial<Round> = {}): Round {
  return {
    id: "r1",
    jamId: "jam",
    roundNumber: 3,
    status: "upcoming",
    createdAt: "",
    startedAt: null,
    slots: [],
    ...overrides,
  };
}

describe("lineupText", () => {
  it("says no one is queued when there's no round at all", () => {
    expect(lineupText(null)).toBe("No one queued up yet");
  });

  it("flags an unset lineup when the round has no filled slots", () => {
    const r = round({ slots: [{ id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: null }] });
    expect(lineupText(r)).toBe("Round 3 — lineup not set yet");
  });

  it("joins musician/instrument pairs for filled slots only", () => {
    const r = round({
      slots: [
        { id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "Sam" },
        { id: "s2", roundId: "r1", instrument: "guitar", slotIndex: 0, musicianId: null },
        { id: "s3", roundId: "r1", instrument: "bass", slotIndex: 0, musicianId: "m2", musicianName: "Lee" },
      ],
    });
    expect(lineupText(r)).toBe("Round 3: Sam (drums)  •  Lee (bass)");
  });

  it("proper-cases names via lib/lineup", () => {
    const r = round({
      slots: [{ id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "SAM" }],
    });
    expect(lineupText(r)).toBe("Round 3: Sam (drums)");
  });
});

describe("NextUpTicker", () => {
  it("renders the next round's lineup by default", () => {
    const r = round({
      slots: [{ id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: "m1", musicianName: "Sam" }],
    });
    render(<NextUpTicker round={r} />);
    expect(screen.getAllByText("Next Up").length).toBeGreaterThan(0);
    expect(screen.queryByText("Last Set! 🎸")).not.toBeInTheDocument();
  });

  it("shows Last Set! instead of the next lineup when isLastRound is true", () => {
    render(<NextUpTicker round={null} isLastRound />);
    expect(screen.getAllByText("Last Set! 🎸").length).toBeGreaterThan(0);
    expect(screen.queryByText("Next Up")).not.toBeInTheDocument();
  });
});
