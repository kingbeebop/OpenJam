"use client";

import { useState } from "react";
import { startJam, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";

export default function StartJamPanel({
  slug,
  ownerToken,
  onStarted,
}: {
  slug: string;
  ownerToken: string;
  onStarted: (jam: Jam) => void;
}) {
  const [autoAssign, setAutoAssign] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const jam = await startJam(slug, autoAssign, ownerToken);
      onStarted(jam);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create jam");
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
      <h2 className="text-lg font-semibold text-amber-300">Ready to create the jam?</h2>
      <p className="mt-1 text-sm text-zinc-300">
        While registration is open, people can keep signing up and you can keep tweaking round
        requirements and limits above. Creating the jam locks in the roster so far, builds the
        lineup right away (no separate step), and switches this page over to live round control.
        Choose how lineups get built:
      </p>

      <div className="mt-4 space-y-2">
        <label className="flex items-start gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3">
          <input
            type="radio"
            name="auto-assign"
            checked={autoAssign}
            onChange={() => setAutoAssign(true)}
            className="mt-1"
          />
          <span>
            <span className="block font-medium">Auto-assign each round</span>
            <span className="block text-sm text-zinc-400">
              Generate a fair, randomized lineup from the pool with one click each round.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3">
          <input
            type="radio"
            name="auto-assign"
            checked={!autoAssign}
            onChange={() => setAutoAssign(false)}
            className="mt-1"
          />
          <span>
            <span className="block font-medium">Manual — pick from the pool</span>
            <span className="block text-sm text-zinc-400">
              Build each round by hand, assigning musicians to roles yourself.
            </span>
          </span>
        </label>
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <button
        onClick={handleStart}
        disabled={starting}
        className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
      >
        {starting ? "Creating..." : "Create the jam"}
      </button>
    </div>
  );
}
