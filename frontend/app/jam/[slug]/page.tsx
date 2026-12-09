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
import PageLoading from "@/components/PageLoading";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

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
    return <div className="flex flex-1 items-center justify-center text-destructive">{error}</div>;
  }
  if (!detail) {
    return <PageLoading />;
  }

  const joinUrl = `${window.location.origin}/jam/${slug}/join`;

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold">{detail.jam.name}</h1>
          <div className="mt-2">
            <StatusBadge status={detail.jam.status} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2 text-sm">
          <Link href={`/jam/${slug}/visualizer`} className="text-primary hover:underline">
            Visualizer →
          </Link>
          {hasOwnerToken && (
            <Link href={`/jam/${slug}/manage`} className="text-muted-foreground hover:underline">
              Manage this jam →
            </Link>
          )}
        </div>
      </div>

      {detail.currentRound && (
        <Card className="mb-6 border-primary/40 bg-primary/10">
          <CardContent>
            <p className="text-xs font-semibold tracking-wide text-primary uppercase">Now playing</p>
            <p className="mt-1 text-lg capitalize">{lineupLine(detail.currentRound)}</p>
          </CardContent>
        </Card>
      )}

      <Card className="mb-6">
        <CardContent className="flex items-center justify-between gap-4">
          <div>
            <p className="font-semibold">Sign up on your phone</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Or use the form below to add yourself (or someone else) on this device.
            </p>
          </div>
          <QrModal
            url={joinUrl}
            title="Scan to sign up"
            description="Point your phone's camera at this, or just fill in the form below."
            trigger={<Button className="shrink-0">📱 Show QR</Button>}
          >
            <RosterForm
              slug={slug}
              instruments={detail.instruments}
              musicians={detail.musicians}
              onAdded={handleAdded}
              onInstrumentAdded={handleInstrumentAdded}
            />
          </QrModal>
        </CardContent>
      </Card>

      <RosterForm
        slug={slug}
        instruments={detail.instruments}
        musicians={detail.musicians}
        onAdded={handleAdded}
        onInstrumentAdded={handleInstrumentAdded}
      />

      <div className="mt-8">
        <h2 className="text-lg font-semibold">
          Who&apos;s signed up <span className="text-muted-foreground">({detail.musicians.length})</span>
        </h2>
        <Card className="mt-3 gap-0 py-0">
          <ul className="divide-y divide-border">
            {detail.musicians.length === 0 && (
              <li className="px-4 py-3 text-sm text-muted-foreground">No one yet — be the first!</li>
            )}
            {detail.musicians.map((m) => (
              <li key={m.id} className="flex items-center justify-between px-4 py-3">
                <span className="font-medium">{properCase(m.name)}</span>
                <span className="text-sm text-muted-foreground capitalize">{m.instruments.join(", ")}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* A fixed round count means the whole night's plan is known up
          front — worth showing everyone, not just the owner on Manage. */}
      {detail.jam.maxRounds !== null && rounds.length > 0 && (
        <div className="mt-8">
          <h2 className="text-lg font-semibold">
            Tonight&apos;s lineup <span className="text-muted-foreground">({rounds.length} rounds)</span>
          </h2>
          <Card className="mt-3 gap-0 py-0">
            <ul className="divide-y divide-border">
              {rounds.map((round) => (
                <li
                  key={round.id}
                  className={`flex items-center justify-between gap-4 px-4 py-3 ${
                    round.status === "played" ? "opacity-50" : ""
                  }`}
                >
                  <span className="shrink-0 text-sm font-semibold text-muted-foreground">
                    Round {round.roundNumber}
                  </span>
                  <span className="text-right text-sm text-foreground/80 capitalize">{lineupLine(round)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
