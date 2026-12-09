import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import RoundTimer, { formatRemaining } from "./RoundTimer";

describe("formatRemaining", () => {
  it("formats positive durations as m:ss", () => {
    expect(formatRemaining(125)).toBe("2:05");
    expect(formatRemaining(5)).toBe("0:05");
    expect(formatRemaining(0)).toBe("0:00");
  });

  it("formats negative durations with a leading minus", () => {
    expect(formatRemaining(-5)).toBe("-0:05");
    expect(formatRemaining(-65)).toBe("-1:05");
  });
});

describe("RoundTimer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the full duration right when a round starts", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    render(<RoundTimer startedAt="2026-01-01T00:00:00Z" durationSeconds={300} />);
    expect(screen.getByText("5:00")).toBeInTheDocument();
  });

  it("counts down and turns red past zero", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    render(<RoundTimer startedAt="2026-01-01T00:00:00Z" durationSeconds={10} />);

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByText("0:05")).toBeInTheDocument();
    expect(screen.getByText("0:05")).toHaveClass("text-primary");

    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(screen.getByText("-0:05")).toBeInTheDocument();
    expect(screen.getByText("-0:05")).toHaveClass("text-destructive");
  });
});
