"use client";

import { Round, Musician } from "@/lib/types";
import SlotPicker from "./SlotPicker";
import { properCase } from "@/lib/textCase";

const STATUS_STYLES: Record<Round["status"], string> = {
  current: "border-amber-500/70 bg-amber-500/15",
  upcoming: "border-zinc-800 bg-zinc-900/60",
  played: "border-zinc-800/60 bg-zinc-900/20 opacity-70",
};

function RoundRow({
  slug,
  ownerToken,
  round,
  musicians,
  editable,
  isNext,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  round: Round;
  musicians: Musician[];
  editable: boolean;
  isNext: boolean;
  onUpdated: (round: Round) => void;
}) {
  return (
    <div className={`rounded-2xl border p-4 ${STATUS_STYLES[round.status]} ${isNext ? "ring-1 ring-amber-400" : ""}`}>
      <div className="flex items-center gap-2">
        <span className="font-semibold">Round {round.roundNumber}</span>
        <span className="rounded-full border border-zinc-700 px-2 py-0.5 text-xs uppercase tracking-wide text-zinc-400">
          {round.status}
        </span>
        {isNext && <span className="text-xs font-semibold text-amber-400">Next up — editable</span>}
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
              <span className="text-zinc-300">{slot.musicianName ? properCase(slot.musicianName) : "—"}</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}

// The whole generated/manual schedule as a list, in round order. Current
// and upcoming rounds are editable in place — including whichever one's
// "next," so the operator can fix a no-show before it goes live without
// any separate "announce" step. Played rounds collapse into history.
export default function LineupSchedule({
  slug,
  ownerToken,
  rounds,
  musicians,
  nextRoundId,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  rounds: Round[];
  musicians: Musician[];
  nextRoundId: string | null;
  onUpdated: (round: Round) => void;
}) {
  const current = rounds.filter((r) => r.status === "current");
  const upcoming = rounds.filter((r) => r.status === "upcoming").sort((a, b) => a.roundNumber - b.roundNumber);
  const played = rounds
    .filter((r) => r.status === "played")
    .slice()
    .reverse();

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">Lineup schedule</h2>
      <div className="mt-4 space-y-3">
        {current.map((round) => (
          <RoundRow
            key={round.id}
            slug={slug}
            ownerToken={ownerToken}
            round={round}
            musicians={musicians}
            editable
            isNext={round.id === nextRoundId}
            onUpdated={onUpdated}
          />
        ))}
        {upcoming.map((round) => (
          <RoundRow
            key={round.id}
            slug={slug}
            ownerToken={ownerToken}
            round={round}
            musicians={musicians}
            editable
            isNext={round.id === nextRoundId}
            onUpdated={onUpdated}
          />
        ))}
        {current.length === 0 && upcoming.length === 0 && (
          <p className="text-sm text-zinc-500">Every round has been played — the jam is done!</p>
        )}
      </div>

      {played.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer text-sm text-zinc-500">History ({played.length} played)</summary>
          <div className="mt-3 space-y-3">
            {played.map((round) => (
              <RoundRow
                key={round.id}
                slug={slug}
                ownerToken={ownerToken}
                round={round}
                musicians={musicians}
                editable={false}
                isNext={false}
                onUpdated={onUpdated}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
