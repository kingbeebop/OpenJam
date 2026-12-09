"use client";

import { Minus, Plus } from "lucide-react";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";

// A quantity stepper (-, a centered number, +) instead of a bare
// <input type="number"> — the browser's native up/down spinners are
// tiny, inconsistent across browsers, and hard to hit on a phone,
// which is exactly how this app's owner is using these fields most of
// the time (live, mid-event). `value`/`onChange` stay string-based so
// callers that treat an empty field as "no limit" (vs. always-numeric
// fields like a role's min/max) both work without a separate variant.
export default function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  placeholder,
  unit,
  className = "",
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  unit?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  function clamp(n: number): number {
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
  }

  function nudge(delta: number) {
    const current = value.trim() === "" ? (min ?? 0) - delta : Number(value);
    onChange(String(clamp(current + delta)));
  }

  const atMin = min !== undefined && value.trim() !== "" && Number(value) <= min;
  const atMax = max !== undefined && value.trim() !== "" && Number(value) >= max;

  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <InputGroupButton type="button" onClick={() => nudge(-step)} disabled={atMin} aria-label="Decrease">
          <Minus />
        </InputGroupButton>
      </InputGroupAddon>
      <InputGroupInput
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        min={min}
        max={max}
        step={step}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className="text-center"
      />
      <InputGroupAddon align="inline-end">
        {unit && <InputGroupText>{unit}</InputGroupText>}
        <InputGroupButton type="button" onClick={() => nudge(step)} disabled={atMax} aria-label="Increase">
          <Plus />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
