"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Round } from "@/lib/types";

export function lineupText(round: Round | null): string {
  if (!round) return "No one queued up yet";
  const names = round.slots
    .filter((s) => s.musicianName)
    .map((s) => `${s.musicianName} (${s.instrument})`);
  if (names.length === 0) return `Round ${round.roundNumber} — lineup not set yet`;
  return `Round ${round.roundNumber}: ${names.join("  •  ")}`;
}

// Constant scroll speed in pixels/sec, independent of text length or font
// size — this is what makes the loop feel smooth and continuous instead
// of lurching between a rough per-character time estimate.
const PIXELS_PER_SECOND = 110;
// Repeating the phrase several times per lap guarantees there's always
// enough content to fill the screen — a single short lineup at this font
// size was leaving a long blank gap sweeping through, which read as
// "empty space" and a flash when it crossed the viewport.
const REPEATS_PER_LAP = 4;

function Lap({ phrase }: { phrase: string }) {
  return (
    <>
      {Array.from({ length: REPEATS_PER_LAP }).map((_, i) => (
        <span key={i} className="flex items-center px-12">
          <span className="mr-8 rounded bg-amber-500 px-5 py-2 text-3xl font-extrabold uppercase tracking-wide text-zinc-950 sm:text-4xl">
            Next Up
          </span>
          {phrase}
        </span>
      ))}
    </>
  );
}

// A news-ticker style marquee along the bottom of the projector view,
// scrolling the next round's lineup so people know if they're coming up.
export default function NextUpTicker({ round }: { round: Round | null }) {
  const phrase = lineupText(round);

  const lapRef = useRef<HTMLDivElement | null>(null);
  const [duration, setDuration] = useState(30);

  useLayoutEffect(() => {
    const width = lapRef.current?.getBoundingClientRect().width;
    if (width) setDuration(width / PIXELS_PER_SECOND);
  }, [phrase]);

  return (
    <div className="absolute bottom-0 left-0 right-0 overflow-hidden border-t-8 border-amber-500/60 bg-black/90 py-10">
      <div
        className="ticker-track flex w-max items-center whitespace-nowrap text-6xl font-bold text-amber-300 sm:text-7xl"
        style={{ animationDuration: `${duration}s` }}
      >
        <div ref={lapRef} className="flex shrink-0 items-center">
          <Lap phrase={phrase} />
        </div>
        <div className="flex shrink-0 items-center" aria-hidden="true">
          <Lap phrase={phrase} />
        </div>
      </div>
    </div>
  );
}
