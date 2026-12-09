"use client";

import { useEffect, useState } from "react";

export function formatRemaining(totalSeconds: number): string {
  const sign = totalSeconds < 0 ? "-" : "";
  const abs = Math.abs(totalSeconds);
  const minutes = Math.floor(abs / 60);
  const seconds = abs % 60;
  return `${sign}${minutes}:${seconds.toString().padStart(2, "0")}`;
}

// A countdown from the jam's configured round duration, starting at the
// round's startedAt. Ticks every second; once it crosses zero it turns
// red and keeps counting up as negative overtime rather than stopping —
// purely a visual cue for the operator, nothing here ends the round.
export default function RoundTimer({ startedAt, durationSeconds }: { startedAt: string; durationSeconds: number }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  const elapsed = Math.floor((now - new Date(startedAt).getTime()) / 1000);
  const remaining = durationSeconds - elapsed;
  const over = remaining < 0;

  return (
    <p
      className={`text-5xl font-extrabold tabular-nums ${over ? "text-destructive" : "text-primary"}`}
      aria-live="polite"
    >
      {formatRemaining(remaining)}
    </p>
  );
}
