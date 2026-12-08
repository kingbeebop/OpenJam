import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InstrumentPicker from "./InstrumentPicker";
import { ToastProvider } from "./ToastProvider";
import { Instrument } from "@/lib/types";

vi.mock("@/lib/api", () => ({
  addInstrument: vi.fn(async (_slug: string, name: string) => ({
    id: "new-id",
    jamId: "jam",
    name: name.trim().toLowerCase(),
    sortOrder: 99,
  })),
  ApiError: class ApiError extends Error {},
}));

import { addInstrument } from "@/lib/api";

function makeInstruments(): Instrument[] {
  return ["guitar", "bass", "drums", "vocals", "keys", "trumpet"].map((name, i) => ({
    id: name,
    jamId: "jam",
    name,
    sortOrder: i,
  }));
}

function renderPicker(props: Partial<React.ComponentProps<typeof InstrumentPicker>> = {}) {
  const onChange = vi.fn();
  const onInstrumentAdded = vi.fn();
  render(
    <ToastProvider>
      <InstrumentPicker
        slug="jam"
        instruments={makeInstruments()}
        selected={[]}
        onChange={onChange}
        onInstrumentAdded={onInstrumentAdded}
        {...props}
      />
    </ToastProvider>
  );
  return { onChange, onInstrumentAdded };
}

describe("InstrumentPicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens the dropdown with pinned instruments first on focus", async () => {
    renderPicker();
    const input = screen.getByPlaceholderText("Click to pick instruments...");
    fireEvent.focus(input);
    const options = screen.getAllByRole("button").map((b) => b.textContent?.trim());
    expect(options.slice(0, 5)).toEqual(["guitar", "bass", "drums", "vocals", "keys"]);
  });

  it("selects an instrument from the dropdown", async () => {
    const { onChange } = renderPicker();
    const input = screen.getByPlaceholderText("Click to pick instruments...");
    fireEvent.focus(input);
    fireEvent.click(screen.getByRole("button", { name: "bass" }));
    expect(onChange).toHaveBeenCalledWith(["bass"]);
  });

  it("removes a selected instrument when its tag is clicked", async () => {
    const { onChange } = renderPicker({ selected: ["guitar", "bass"] });
    fireEvent.click(screen.getAllByTitle("Click to remove")[0]);
    expect(onChange).toHaveBeenCalledWith(["bass"]);
  });

  it("filters the dropdown as you type", async () => {
    const user = userEvent.setup();
    renderPicker();
    const input = screen.getByPlaceholderText("Click to pick instruments...");
    await user.type(input, "trump");
    expect(screen.getByRole("button", { name: "trumpet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "guitar" })).not.toBeInTheDocument();
  });

  it("offers to add a new instrument when nothing matches, and adds it on click", async () => {
    const user = userEvent.setup();
    const { onChange, onInstrumentAdded } = renderPicker();
    const input = screen.getByPlaceholderText("Click to pick instruments...");
    await user.type(input, "theremin");

    const addButton = await screen.findByText('+ Add "theremin"');
    await user.click(addButton);

    await vi.waitFor(() => expect(addInstrument).toHaveBeenCalledWith("jam", "theremin"));
    expect(onInstrumentAdded).toHaveBeenCalledWith(
      expect.objectContaining({ name: "theremin" })
    );
    expect(onChange).toHaveBeenCalledWith(["theremin"]);
  });
});
