import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RoundLimitsEditor from "./RoundLimitsEditor";
import { Jam } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  updateRoundLimits: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

function jam(overrides: Partial<Jam> = {}): Jam {
  return {
    id: "jam",
    name: "Test Jam",
    slug: "jam",
    status: "registration",
    autoAssign: true,
    roundDurationSeconds: null,
    minMembersPerRound: null,
    maxMembersPerRound: null,
    maxRounds: null,
    endAt: null,
    createdAt: "",
    ...overrides,
  };
}

function renderEditor(overrides: Partial<Jam> = {}) {
  render(<RoundLimitsEditor slug="jam" ownerToken="token" jam={jam(overrides)} onSaved={vi.fn()} />);
  const [minField, maxField] = screen.getAllByRole("spinbutton");
  const [minIncrease, maxIncrease] = screen.getAllByLabelText("Increase");
  const [minDecrease, maxDecrease] = screen.getAllByLabelText("Decrease");
  return { minField, maxField, minIncrease, maxIncrease, minDecrease, maxDecrease };
}

describe("RoundLimitsEditor min/max members coherence", () => {
  it("raising min past the current max drags max up to match", () => {
    const { minField, maxField, minIncrease } = renderEditor({ minMembersPerRound: 1, maxMembersPerRound: 2 });

    fireEvent.click(minIncrease); // 1 -> 2
    fireEvent.click(minIncrease); // 2 -> 3, past max=2

    expect(minField).toHaveValue(3);
    expect(maxField).toHaveValue(3);
  });

  it("lowering max below the current min drags min down to match", () => {
    const { minField, maxField, maxDecrease } = renderEditor({ minMembersPerRound: 2, maxMembersPerRound: 2 });

    fireEvent.click(maxDecrease); // 2 -> 1, below min=2

    expect(minField).toHaveValue(1);
    expect(maxField).toHaveValue(1);
  });

  it("never disables a button purely because of the sibling field", () => {
    const { minIncrease, maxDecrease } = renderEditor({ minMembersPerRound: 5, maxMembersPerRound: 5 });
    expect(minIncrease).not.toBeDisabled();
    expect(maxDecrease).not.toBeDisabled();
  });

  it("does not invent a max value when raising min while max is unset", () => {
    const { minField, maxField, minIncrease } = renderEditor({ minMembersPerRound: null, maxMembersPerRound: null });

    fireEvent.click(minIncrease); // "" -> "0", max should stay unset

    expect(minField).toHaveValue(0);
    expect(maxField).toHaveValue(null);
  });
});
