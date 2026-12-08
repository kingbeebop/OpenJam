"use client";

import { useState } from "react";
import { updateSlot, ApiError } from "@/lib/api";
import { Musician, Round, RoundSlot } from "@/lib/types";
import { properCase } from "@/lib/textCase";

export default function SlotPicker({
  slug,
  ownerToken,
  roundId,
  slot,
  musicians,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  roundId: string;
  slot: RoundSlot;
  musicians: Musician[];
  onUpdated: (round: Round) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const eligible = musicians.filter((m) => m.instruments.includes(slot.instrument));

  async function handleChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const musicianId = e.target.value || null;
    setSaving(true);
    setError(null);
    try {
      const round = await updateSlot(slug, roundId, slot.id, musicianId, ownerToken);
      onUpdated(round);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update slot");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-500">
        {slot.instrument}
      </span>
      <select
        value={slot.musicianId ?? ""}
        onChange={handleChange}
        disabled={saving}
        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500 disabled:opacity-50"
      >
        <option value="">— unassigned —</option>
        {eligible.map((m) => (
          <option key={m.id} value={m.id}>
            {properCase(m.name)}
          </option>
        ))}
        {/* If someone is assigned but no longer lists this instrument
            (e.g. edited after the slot was filled), still show them so the
            select doesn't silently drop their name. */}
        {slot.musicianId && !eligible.some((m) => m.id === slot.musicianId) && slot.musicianName && (
          <option value={slot.musicianId}>{properCase(slot.musicianName)} (no longer listed)</option>
        )}
      </select>
      {error && <span className="text-xs text-red-400">{error}</span>}
    </div>
  );
}
