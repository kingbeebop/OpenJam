"use client";

import { useState } from "react";
import { generateSchedule, createManualSchedule, ApiError } from "@/lib/api";
import { Jam, Round } from "@/lib/types";

// Shown once, right when a jam goes active and has no rounds yet: build
// the entire schedule up front (auto-generated or empty for manual
// assignment, whichever was chosen at Start) instead of one round at a
// time. The number of rounds is optional — leave it blank and the
// server works out a sensible default from the roster and requirements.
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
      <h2 className="text-lg font-semibold text-amber-300">Build the lineup</h2>
      <p className="mt-1 text-sm text-zinc-300">
        {jam.autoAssign
          ? "Generate a fair rotation across every round up front — you can still edit any round after, from the schedule below."
          : "Create the full set of rounds, empty, so you can assign every slot by hand before the jam starts."}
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
