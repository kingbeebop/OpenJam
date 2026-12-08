"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { getJam, listRounds, subscribeToJamEvents, ApiError } from "@/lib/api";
import { getOwnerToken } from "@/lib/ownerToken";
import { Instrument, JamDetail, Musician, Round } from "@/lib/types";
import { lineupLine } from "@/lib/lineup";
import { properCase } from "@/lib/textCase";
import RosterForm from "@/components/RosterForm";
import QrModal from "@/components/QrModal";

export default function PublicJamPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<JamDetail | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Derived synchronously from localStorage at mount — no need for an
  // effect just to flip this on.
  const [hasOwnerToken] = useState(() => !!getOwnerToken(slug));

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [data, roundList] = await Promise.all([getJam(slug), listRounds(slug)]);
        if (!cancelled) {
          setDetail(data);
          setRounds(roundList);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load jam");
      }
    }

    load();
    const unsubscribe = subscribeToJamEvents(slug, load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [slug]);

  function handleAdded(musician: Musician) {
    setDetail((prev) => (prev ? { ...prev, musicians: [...prev.musicians, musician] } : prev));
  }

  function handleInstrumentAdded(instrument: Instrument) {
    setDetail((prev) =>
      prev && !prev.instruments.some((i) => i.name === instrument.name)
        ? { ...prev, instruments: [...prev.instruments, instrument] }
        : prev
    );
  }

  if (error) {
    return <div className="flex flex-1 items-center justify-center text-red-400">{error}</div>;
  }
  if (!detail) {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  const joinUrl = `${window.location.origin}/jam/${slug}/join`;

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold">{detail.jam.name}</h1>
          <p className="mt-1 text-zinc-400">
            {detail.jam.status === "registration" ? "Registration open" : "Jam in progress"}
          </p>
        </div>
        <div className="flex flex-col items-end gap-2 text-sm">
          <Link href={`/jam/${slug}/visualizer`} className="text-amber-400 hover:underline">
            Visualizer →
          </Link>
          {hasOwnerToken && (
            <Link href={`/jam/${slug}/manage`} className="text-zinc-400 hover:underline">
              Manage this jam →
            </Link>
          )}
        </div>
      </div>

      {detail.currentRound && (
        <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">Now playing</p>
          <p className="mt-1 text-lg capitalize">{lineupLine(detail.currentRound)}</p>
        </div>
      )}

      <div className="mb-6 flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div>
          <p className="font-semibold">Sign up on your phone</p>
          <p className="mt-1 text-sm text-zinc-400">
            Or use the form below to add yourself (or someone else) on this device.
          </p>
        </div>
        <QrModal
          url={joinUrl}
          title="Scan to sign up"
          description="Point your phone's camera at this, or just fill in the form below."
          triggerLabel="📱 Show QR"
          triggerClassName="shrink-0 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
        >
          <RosterForm
            slug={slug}
            instruments={detail.instruments}
            musicians={detail.musicians}
            onAdded={handleAdded}
            onInstrumentAdded={handleInstrumentAdded}
          />
        </QrModal>
      </div>

      <RosterForm
        slug={slug}
        instruments={detail.instruments}
        musicians={detail.musicians}
        onAdded={handleAdded}
        onInstrumentAdded={handleInstrumentAdded}
      />

      <div className="mt-8">
        <h2 className="text-lg font-semibold">
          Who&apos;s signed up <span className="text-zinc-500">({detail.musicians.length})</span>
        </h2>
        <ul className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {detail.musicians.length === 0 && (
            <li className="px-4 py-3 text-sm text-zinc-500">No one yet — be the first!</li>
          )}
          {detail.musicians.map((m) => (
            <li key={m.id} className="flex items-center justify-between px-4 py-3">
              <span className="font-medium">{properCase(m.name)}</span>
              <span className="text-sm text-zinc-400 capitalize">{m.instruments.join(", ")}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* A fixed round count means the whole night's plan is known up
          front — worth showing everyone, not just the owner on Manage. */}
      {detail.jam.maxRounds !== null && rounds.length > 0 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold">
            Tonight&apos;s lineup <span className="text-zinc-500">({rounds.length} rounds)</span>
          </h2>
          <ul className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {rounds.map((round) => (
              <li
                key={round.id}
                className={`flex items-center justify-between gap-4 px-4 py-3 ${
                  round.status === "played" ? "opacity-50" : ""
                }`}
              >
                <span className="shrink-0 text-sm font-semibold text-zinc-400">Round {round.roundNumber}</span>
                <span className="text-right text-sm capitalize text-zinc-300">{lineupLine(round)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
