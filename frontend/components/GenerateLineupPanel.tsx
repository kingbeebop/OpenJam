"use client";

import { useState } from "react";
import { generateSchedule, createManualSchedule, ApiError } from "@/lib/api";
import { Jam, Round } from "@/lib/types";

// Creating the jam normally builds its first lineup automatically, so
// this only ever shows up as a fallback — a jam that somehow went
// active with no rounds yet (e.g. requirements weren't set before
// Create was clicked). The number of rounds is optional — leave it
// blank and the server works out a sensible default.
export default function GenerateLineupPanel({
  slug,
  ownerToken,
  jam,
  onCreated,
}: {
  slug: string;
  ownerToken: string;
  jam: Jam;
  onCreated: (rounds: Round[]) => void;
}) {
  const [numRounds, setNumRounds] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const n = numRounds.trim() ? Number(numRounds) : undefined;
      const rounds = jam.autoAssign
        ? await generateSchedule(slug, n, ownerToken)
        : await createManualSchedule(slug, n, ownerToken);
      onCreated(rounds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to build the lineup");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
      <h2 className="text-lg font-semibold text-amber-300">No lineup yet</h2>
      <p className="mt-1 text-sm text-zinc-300">
        {jam.autoAssign
          ? "This usually happens automatically when the jam is created — set at least one round requirement, then build it here."
          : "This usually happens automatically when the jam is created. Build the (empty) round structure here, then assign musicians below."}
      </p>

      <label className="mt-4 block text-sm text-zinc-300">
        Number of rounds
        <input
          type="number"
          min={1}
          value={numRounds}
          onChange={(e) => setNumRounds(e.target.value)}
          placeholder="Leave blank for a suggested number"
          className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-amber-500"
        />
      </label>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

      <button
        onClick={handleCreate}
        disabled={busy}
        className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
      >
        {busy ? "Building..." : jam.autoAssign ? "Generate lineup" : "Create lineup"}
      </button>
    </div>
  );
}
