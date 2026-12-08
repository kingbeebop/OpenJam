"use client";

import { useState } from "react";
import { updateRoundDuration, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";

// Optional per-jam round timer. Purely cosmetic: it drives the
// countdown shown on Manage once a round starts, nothing ends
// automatically. Used both on the one-time setup page and on Manage for
// later edits, same as the requirements editor.
export default function RoundDurationEditor({
  slug,
  ownerToken,
  jam,
  onSaved,
}: {
  slug: string;
  ownerToken: string;
  jam: Jam;
  onSaved: (jam: Jam) => void;
}) {
  const [enabled, setEnabled] = useState(jam.roundDurationSeconds !== null);
  const [minutes, setMinutes] = useState(jam.roundDurationSeconds ? Math.round(jam.roundDurationSeconds / 60) : 5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateRoundDuration(slug, enabled ? minutes * 60 : null, ownerToken);
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">Round time limit</h2>
      <p className="mt-1 text-sm text-zinc-400">
        Optional — shows a countdown on the manage screen once a round starts. It turns red and
        counts into negative numbers if a round runs long; it&apos;s just a visual cue, nothing
        ends automatically.
      </p>

      <label className="mt-4 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
        Set a time limit
      </label>
      {enabled && (
        <label className="mt-2 flex items-center gap-2 text-sm text-zinc-300">
          Minutes per round
          <input
            type="number"
            min={1}
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
          />
        </label>
      )}

      {error && <p className="mt-2 text-sm text-red-400">{error}</p>}

      <button
        onClick={handleSave}
        disabled={saving}
        className="mt-4 rounded-lg border border-zinc-700 px-4 py-1.5 text-sm text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
      >
        {saving ? "Saving..." : "Save"}
      </button>
    </div>
  );
}
