import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import NumberField from "./NumberField";

describe("NumberField", () => {
  it("increments and decrements by step", () => {
    const onChange = vi.fn();
    render(<NumberField value="5" onChange={onChange} step={1} />);
    fireEvent.click(screen.getByLabelText("Increase"));
    expect(onChange).toHaveBeenCalledWith("6");
    fireEvent.click(screen.getByLabelText("Decrease"));
    expect(onChange).toHaveBeenCalledWith("4");
  });

  it("clamps to max and disables increasing past it", () => {
    const onChange = vi.fn();
    render(<NumberField value="10" onChange={onChange} max={10} />);
    expect(screen.getByLabelText("Increase")).toBeDisabled();
  });

  it("clamps to min and disables decreasing past it", () => {
    const onChange = vi.fn();
    render(<NumberField value="0" onChange={onChange} min={0} />);
    expect(screen.getByLabelText("Decrease")).toBeDisabled();
  });

  it("treats an empty value as starting just below min when incrementing", () => {
    const onChange = vi.fn();
    render(<NumberField value="" onChange={onChange} min={1} />);
    fireEvent.click(screen.getByLabelText("Increase"));
    // (min - step) + step = min
    expect(onChange).toHaveBeenCalledWith("1");
  });

  it("shows a trailing unit label when given one", () => {
    render(<NumberField value="5" onChange={vi.fn()} unit="minutes" />);
    expect(screen.getByText("minutes")).toBeInTheDocument();
  });

  it("does not disable either button when no min/max is set", () => {
    render(<NumberField value="5" onChange={vi.fn()} />);
    expect(screen.getByLabelText("Increase")).not.toBeDisabled();
    expect(screen.getByLabelText("Decrease")).not.toBeDisabled();
  });

  it("clamps a typed value that exceeds max", () => {
    const onChange = vi.fn();
    render(<NumberField value="5" onChange={onChange} max={10} />);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "15" } });
    expect(onChange).toHaveBeenCalledWith("10");
  });

  it("clamps a typed value below min", () => {
    const onChange = vi.fn();
    render(<NumberField value="5" onChange={onChange} min={0} />);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "-3" } });
    expect(onChange).toHaveBeenCalledWith("0");
  });

  it("lets an empty value through untouched", () => {
    const onChange = vi.fn();
    render(<NumberField value="5" onChange={onChange} min={1} max={10} />);
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "" } });
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("hides the native number spinner", () => {
    render(<NumberField value="5" onChange={vi.fn()} />);
    expect(screen.getByRole("spinbutton").className).toContain("[appearance:textfield]");
  });
});
