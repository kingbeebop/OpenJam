"use client";

import { useState } from "react";
import { advanceRound, progressRound, deleteRound, ApiError } from "@/lib/api";
import { Musician, Round } from "@/lib/types";
import SlotPicker from "./SlotPicker";

const STATUS_STYLES: Record<Round["status"], string> = {
  announced: "border-amber-500/70 bg-amber-500/15",
  current: "border-amber-500/50 bg-amber-500/10",
  upcoming: "border-zinc-800 bg-zinc-900/60",
  played: "border-zinc-800/60 bg-zinc-900/20 opacity-70",
};

export default function RoundCard({
  slug,
  ownerToken,
  round,
  musicians,
  canStart,
  onUpdated,
  onDeleted,
}: {
  slug: string;
  ownerToken: string;
  round: Round;
  musicians: Musician[];
  canStart: boolean;
  onUpdated: (round: Round) => void;
  onDeleted: (roundId: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = round.status !== "played";

  async function handleAnnounce() {
    setBusy(true);
    setError(null);
    try {
      const updated = await advanceRound(slug, round.id, ownerToken);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to announce round");
    } finally {
      setBusy(false);
    }
  }

  async function handleProgress() {
    setBusy(true);
    setError(null);
    try {
      const updated = await progressRound(slug, round.id, ownerToken);
      onUpdated(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to start round");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError(null);
    try {
      await deleteRound(slug, round.id, ownerToken);
      onDeleted(round.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to delete round");
      setBusy(false);
    }
  }

  const gaps = round.slots.filter((s) => !s.musicianId).length;

  return (
    <div className={`rounded-2xl border p-4 ${STATUS_STYLES[round.status]}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Round {round.roundNumber}</span>
          <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-xs uppercase tracking-wide text-zinc-400">
            {round.status}
          </span>
          {gaps > 0 && editable && (
            <span className="text-xs text-amber-400">{gaps} slot{gaps > 1 ? "s" : ""} open</span>
          )}
        </div>
        <div className="flex gap-2">
          {round.status === "upcoming" && canStart && (
            <button
              onClick={handleAnnounce}
              disabled={busy}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              Announce
            </button>
          )}
          {round.status === "announced" && (
            <button
              onClick={handleProgress}
              disabled={busy}
              className="rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
            >
              Start
            </button>
          )}
          {round.status === "upcoming" && (
            <button
              onClick={handleDelete}
              disabled={busy}
              className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-400 hover:border-red-500 hover:text-red-400 disabled:opacity-50"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {round.slots.map((slot) =>
          editable ? (
            <SlotPicker
              key={slot.id}
              slug={slug}
              ownerToken={ownerToken}
              roundId={round.id}
              slot={slot}
              musicians={musicians}
              onUpdated={onUpdated}
            />
          ) : (
            <div key={slot.id} className="flex items-center gap-2 text-sm">
              <span className="w-24 shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-500">
                {slot.instrument}
              </span>
              <span className="text-zinc-300">{slot.musicianName ?? "—"}</span>
            </div>
          )
        )}
      </div>

      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
