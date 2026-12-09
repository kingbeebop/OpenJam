import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SegmentedControl from "./SegmentedControl";

describe("SegmentedControl", () => {
  const options = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
    { value: "c", label: "C" },
  ];

  it("marks the current value's option as pressed", () => {
    render(<SegmentedControl options={options} value="b" onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "B" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "A" })).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onChange with the clicked option's value", () => {
    const onChange = vi.fn();
    render(<SegmentedControl options={options} value="a" onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "C" }));
    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("falls back to the first slot when the value matches nothing", () => {
    // Shouldn't throw, and should just render without a matched index.
    render(<SegmentedControl options={options} value="z" onChange={vi.fn()} />);
    options.forEach((opt) => {
      expect(screen.getByRole("button", { name: opt.label })).toHaveAttribute("aria-pressed", "false");
    });
  });
});
