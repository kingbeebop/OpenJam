"use client";

import { useState } from "react";
import { updateRoundLimits, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";

type StopMode = "none" | "maxRounds" | "endTime";

// datetime-local gives/takes a value with no timezone info, which the
// browser (and `new Date(...)`) both treat as the device's own local
// time — exactly "local system time" in the sense the owner means it
// (the actual clock on the wall at the venue), not UTC or the server's.
function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function RoundLimitsEditor({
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
  const [minMembers, setMinMembers] = useState(jam.minMembersPerRound?.toString() ?? "");
  const [maxMembers, setMaxMembers] = useState(jam.maxMembersPerRound?.toString() ?? "");
  const [stopMode, setStopMode] = useState<StopMode>(
    jam.maxRounds !== null ? "maxRounds" : jam.endAt !== null ? "endTime" : "none"
  );
  const [maxRounds, setMaxRounds] = useState(jam.maxRounds?.toString() ?? "");
  const [endAt, setEndAt] = useState(toDatetimeLocalValue(jam.endAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateRoundLimits(
        slug,
        {
          minMembers: minMembers.trim() ? Number(minMembers) : null,
          maxMembers: maxMembers.trim() ? Number(maxMembers) : null,
          maxRounds: stopMode === "maxRounds" && maxRounds.trim() ? Number(maxRounds) : null,
          endAt: stopMode === "endTime" && endAt ? new Date(endAt).toISOString() : null,
        },
        ownerToken
      );
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">Round limits</h2>
      <p className="mt-1 text-sm text-zinc-400">
        Optional — a headcount band for every round regardless of instrument mix, and an optional
        way to cap how long the jam runs.
      </p>

      <div className="mt-4 flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          Min members
          <input
            type="number"
            min={0}
            value={minMembers}
            onChange={(e) => setMinMembers(e.target.value)}
            placeholder="none"
            className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-zinc-300">
          Max members
          <input
            type="number"
            min={0}
            value={maxMembers}
            onChange={(e) => setMaxMembers(e.target.value)}
            placeholder="none"
            className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
          />
        </label>
      </div>

      <p className="mt-5 text-sm font-medium text-zinc-300">When should the jam stop?</p>
      <div className="mt-2 space-y-2">
        <label className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3">
          <input type="radio" name="stop-mode" checked={stopMode === "none"} onChange={() => setStopMode("none")} />
          <span>No limit — stop manually whenever</span>
        </label>
        <label className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3">
          <input
            type="radio"
            name="stop-mode"
            checked={stopMode === "maxRounds"}
            onChange={() => setStopMode("maxRounds")}
          />
          <span className="flex items-center gap-2">
            Max rounds
            <input
              type="number"
              min={1}
              value={maxRounds}
              onChange={(e) => setMaxRounds(e.target.value)}
              onFocus={() => setStopMode("maxRounds")}
              placeholder="e.g. 10"
              className="w-20 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
            />
          </span>
        </label>
        <label className="flex items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3">
          <input
            type="radio"
            name="stop-mode"
            checked={stopMode === "endTime"}
            onChange={() => setStopMode("endTime")}
          />
          <span className="flex items-center gap-2">
            End time
            <input
              type="datetime-local"
              value={endAt}
              onChange={(e) => setEndAt(e.target.value)}
              onFocus={() => setStopMode("endTime")}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
            />
          </span>
        </label>
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        Starting a new round is blocked once the cap&apos;s reached (or would run past the end
        time) — it&apos;s a visual/operational stop, nothing deletes the schedule.
      </p>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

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
