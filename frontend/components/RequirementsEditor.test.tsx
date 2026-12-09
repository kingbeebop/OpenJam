import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import RequirementsEditor from "./RequirementsEditor";
import { Instrument, RoleRequirement } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  addInstrument: vi.fn(),
  updateRequirements: vi.fn(),
  ApiError: class ApiError extends Error {},
}));

function requirement(overrides: Partial<RoleRequirement> = {}): RoleRequirement {
  return { id: "r1", jamId: "jam", instrument: "guitar", minCount: 1, maxCount: 2, sortOrder: 0, ...overrides };
}

function instruments(): Instrument[] {
  return [
    { id: "guitar", jamId: "jam", name: "guitar", sortOrder: 0 },
    { id: "bass", jamId: "jam", name: "bass", sortOrder: 1 },
  ];
}

// Each test renders exactly one requirement row, so there's no
// ambiguity in "the first Increase button is min's, the second is
// max's" — that's the JSX order (min field, then max field).
function renderOneRow(requirements: RoleRequirement[]) {
  render(
    <RequirementsEditor
      slug="jam"
      ownerToken="token"
      requirements={requirements}
      instruments={instruments()}
      onSaved={vi.fn()}
      onInstrumentAdded={vi.fn()}
    />
  );
  const [minField, maxField] = screen.getAllByRole("spinbutton");
  const [minIncrease, maxIncrease] = screen.getAllByLabelText("Increase");
  const [minDecrease, maxDecrease] = screen.getAllByLabelText("Decrease");
  return { minField, maxField, minIncrease, maxIncrease, minDecrease, maxDecrease };
}

describe("RequirementsEditor min/max coherence", () => {
  it("raising min past the current max drags max up to match, without disabling the button", () => {
    const { minField, maxField, minIncrease, maxIncrease } = renderOneRow([
      requirement({ minCount: 1, maxCount: 2 }),
    ]);

    expect(minIncrease).not.toBeDisabled();
    fireEvent.click(minIncrease); // 1 -> 2 (still <= max, no drag yet)
    fireEvent.click(minIncrease); // 2 -> 3 (> max=2, should drag max to 3)

    expect(minField).toHaveValue(3);
    expect(maxField).toHaveValue(3);
    expect(maxIncrease).not.toBeDisabled();
  });

  it("lowering max below the current min drags min down to match", () => {
    const { minField, maxField, maxDecrease } = renderOneRow([requirement({ minCount: 2, maxCount: 2 })]);

    fireEvent.click(maxDecrease); // 2 -> 1 (< min=2, should drag min to 1)

    expect(minField).toHaveValue(1);
    expect(maxField).toHaveValue(1);
  });

  it("never disables a button purely because of the sibling field", () => {
    const { minIncrease, maxDecrease } = renderOneRow([requirement({ minCount: 5, maxCount: 5 })]);

    // min == max == 5 right now; both directions should still work,
    // dragging the other value along, rather than being stuck.
    expect(minIncrease).not.toBeDisabled();
    expect(maxDecrease).not.toBeDisabled();
  });

  it("still disables min at its own absolute floor of 0", () => {
    const { minDecrease } = renderOneRow([requirement({ minCount: 0, maxCount: 2 })]);
    expect(minDecrease).toBeDisabled();
  });
});
