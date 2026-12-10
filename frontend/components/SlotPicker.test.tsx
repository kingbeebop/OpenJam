import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SlotPicker from "./SlotPicker";
import { Musician, RoundSlot } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  updateSlot: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

// Radix's Select needs a few DOM APIs jsdom doesn't implement, to open
// its portal'd content in a test environment.
beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  window.HTMLElement.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  window.HTMLElement.prototype.releasePointerCapture = vi.fn();
});

function musician(overrides: Partial<Musician> = {}): Musician {
  return { id: "m1", jamId: "jam", name: "Sam", instruments: ["drums"], createdAt: "", ...overrides };
}

function slot(overrides: Partial<RoundSlot> = {}): RoundSlot {
  return { id: "s1", roundId: "r1", instrument: "drums", slotIndex: 0, musicianId: null, ...overrides };
}

describe("SlotPicker flex slots", () => {
  it("shows every musician as eligible for a flex slot regardless of instrument", () => {
    const musicians = [
      musician({ id: "m1", name: "Drummer", instruments: ["drums"] }),
      musician({ id: "m2", name: "Vocalist", instruments: ["vocals"] }),
      musician({ id: "m3", name: "NoInstrument", instruments: [] }),
    ];
    render(
      <SlotPicker
        slug="jam"
        ownerToken="token"
        roundId="r1"
        slot={slot({ instrument: "" })}
        musicians={musicians}
        onUpdated={vi.fn()}
      />
    );

    expect(screen.getByText("Any")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByText("Drummer")).toBeInTheDocument();
    expect(screen.getByText("Vocalist")).toBeInTheDocument();
    expect(screen.getByText("Noinstrument")).toBeInTheDocument();
  });

  it("still filters eligible musicians by instrument for a normal (non-flex) slot", () => {
    const musicians = [
      musician({ id: "m1", name: "Drummer", instruments: ["drums"] }),
      musician({ id: "m2", name: "Vocalist", instruments: ["vocals"] }),
    ];
    render(
      <SlotPicker
        slug="jam"
        ownerToken="token"
        roundId="r1"
        slot={slot({ instrument: "drums" })}
        musicians={musicians}
        onUpdated={vi.fn()}
      />
    );

    expect(screen.getByText("drums")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByText("Drummer")).toBeInTheDocument();
    expect(screen.queryByText("Vocalist")).not.toBeInTheDocument();
  });
});
