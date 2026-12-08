"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getJam, subscribeToJamEvents } from "@/lib/api";
import { JamDetail } from "@/lib/types";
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
  const currentLineup =
    current?.slots.filter((s) => s.musicianName).map((s) => `${s.musicianName} — ${s.instrument}`) ?? [];

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black">
      <VisualizerCanvas active={!!current} />

      {current && (
        <div className="pointer-events-none absolute left-0 right-0 top-0 flex flex-col items-center gap-2 p-8 text-center">
          <h1 className="text-2xl font-bold text-white/90 drop-shadow">{detail?.jam.name}</h1>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {currentLineup.length > 0 ? (
              currentLineup.map((line) => (
                <span
                  key={line}
                  className="rounded-full bg-black/60 px-4 py-1.5 text-lg font-semibold text-amber-300 backdrop-blur"
                >
                  {line}
                </span>
              ))
            ) : (
              <span className="text-zinc-400">Round {current.roundNumber} — lineup not set yet</span>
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
        <NextUpScreen round={detail?.nextRound ?? null} />
      </div>

      <NextUpTicker round={detail?.nextRound ?? null} />
    </div>
  );
}
