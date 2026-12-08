"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getJam, subscribeToJamEvents } from "@/lib/api";
import { JamDetail } from "@/lib/types";
import { lineupEntries, isLastRound as computeIsLastRound } from "@/lib/lineup";
import VisualizerCanvas from "@/components/VisualizerCanvas";
import NextUpTicker from "@/components/NextUpTicker";
import NextUpScreen from "@/components/NextUpScreen";

// SSE drives near-instant updates; this is just a safety net in case the
// stream drops and the browser's auto-reconnect hasn't kicked in yet.
const FALLBACK_POLL_MS = 30_000;

export default function VisualizerPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<JamDetail | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function refresh() {
      try {
        const data = await getJam(slug);
        if (!cancelled) setDetail(data);
      } catch {
        // Transient network hiccups shouldn't kill the projector view —
        // just try again on the next tick/event.
      }
    }

    refresh();
    const unsubscribe = subscribeToJamEvents(slug, refresh);
    const interval = setInterval(refresh, FALLBACK_POLL_MS);
    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(interval);
    };
  }, [slug]);

  const current = detail?.currentRound ?? null;
  const next = detail?.nextRound ?? null;
  const currentLineup = lineupEntries(current);
  const lastRound = computeIsLastRound(current, next);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      <VisualizerCanvas active={!!current} />

      {current && (
        <div className="pointer-events-none absolute left-0 right-0 top-0 flex flex-col items-center gap-4 p-10 text-center">
          <h1 className="text-5xl font-bold text-white/90 drop-shadow sm:text-6xl">{detail?.jam.name}</h1>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {currentLineup.length > 0 ? (
              currentLineup.map((entry) => (
                <span
                  key={entry.name + entry.instrument}
                  className="rounded-full bg-black/60 px-6 py-2.5 text-2xl font-semibold capitalize text-amber-300 backdrop-blur sm:text-3xl"
                >
                  {entry.name} — {entry.instrument}
                </span>
              ))
            ) : (
              <span className="text-2xl text-zinc-400">Round {current.roundNumber} — lineup not set yet</span>
            )}
          </div>
        </div>
      )}

      {/* Fades in over the (now paused) canvas whenever nothing's
          current — elegant pause/resume instead of a hard cut. */}
      <div
        className={`absolute inset-0 transition-opacity duration-700 ${
          current ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <NextUpScreen round={next} />
      </div>

      <NextUpTicker round={next} isLastRound={lastRound} />
    </div>
  );
}
