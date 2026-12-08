"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  getJam,
  getMusicianSelf,
  updateMusicianSelf,
  deleteMusicianSelf,
  listInstruments,
  subscribeToJamEvents,
  ApiError,
} from "@/lib/api";
import { Instrument, JamDetail, MusicianSelfInfo } from "@/lib/types";
import RosterForm from "@/components/RosterForm";
import NotifyMeButton from "@/components/NotifyMeButton";
import RoundTimer from "@/components/RoundTimer";
import { properCase } from "@/lib/textCase";

function statusCopy(info: MusicianSelfInfo): { title: string; detail: string | null } {
  if (info.status === "current") {
    return { title: "You're on now! 🎤", detail: info.round ? `Round ${info.round.roundNumber}` : null };
  }
  if (info.status === "upcoming" && info.roundsUntil !== null) {
    if (info.roundsUntil === 0) {
      return { title: "You're up next!", detail: info.round ? `Round ${info.round.roundNumber}` : null };
    }
    const n = info.roundsUntil;
    return {
      title: `${n} round${n === 1 ? "" : "s"} until you're on`,
      detail: info.round ? `Round ${info.round.roundNumber}` : null,
    };
  }
  return { title: "Not scheduled yet", detail: "The lineup for a round with you in it hasn't been built yet." };
}

export default function MyMusicianPage() {
  const { slug, musicianId } = useParams<{ slug: string; musicianId: string }>();

  const [info, setInfo] = useState<MusicianSelfInfo | null>(null);
  const [jamDetail, setJamDetail] = useState<JamDetail | null>(null);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [editing, setEditing] = useState(false);
  const [droppedOut, setDroppedOut] = useState(false);
  const [confirmingDrop, setConfirmingDrop] = useState(false);
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    if (droppedOut) return;
    let cancelled = false;

    async function load() {
      try {
        const [selfInfo, instrumentList, jam] = await Promise.all([
          getMusicianSelf(slug, musicianId),
          listInstruments(slug),
          getJam(slug),
        ]);
        if (cancelled) return;
        setInfo(selfInfo);
        setInstruments(instrumentList);
        setJamDetail(jam);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof ApiError ? err.message : "Failed to load your info");
        }
      }
    }

    load();
    const unsubscribe = subscribeToJamEvents(slug, load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [slug, musicianId, droppedOut]);

  function handleInstrumentAdded(instrument: Instrument) {
    setInstruments((prev) => (prev.some((i) => i.name === instrument.name) ? prev : [...prev, instrument]));
  }

  async function handleDrop() {
    setDropping(true);
    setError(null);
    try {
      await deleteMusicianSelf(slug, musicianId);
      setDroppedOut(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to drop out");
    } finally {
      setDropping(false);
    }
  }

  if (notFound) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <p className="text-lg text-zinc-300">
          We couldn&apos;t find you in this jam anymore — you may have been removed.
        </p>
        <Link href={`/jam/${slug}`} className="mt-4 text-amber-400 hover:underline">
          Back to the jam →
        </Link>
      </div>
    );
  }

  if (droppedOut) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-12 text-center">
        <p className="text-xl font-semibold">You&apos;ve dropped out. See you next time! 👋</p>
        <Link href={`/jam/${slug}`} className="mt-4 text-amber-400 hover:underline">
          Back to the jam →
        </Link>
      </div>
    );
  }

  if (error && !info) {
    return <div className="flex flex-1 items-center justify-center text-red-400">{error}</div>;
  }
  if (!info) {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  const { title, detail } = statusCopy(info);

  return (
    <div className="mx-auto w-full max-w-md px-6 py-12">
      <p className="text-center text-sm text-zinc-500">{info.jamName}</p>
      <h1 className="mt-1 text-center text-2xl font-bold">{properCase(info.musician.name)}</h1>

      <div className="mt-6 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-center">
        <p className="text-2xl font-bold text-amber-300">{title}</p>
        {detail && <p className="mt-1 text-sm text-zinc-400">{detail}</p>}
        {info.status === "upcoming" &&
          info.roundsUntil === 0 &&
          jamDetail?.jam.roundDurationSeconds &&
          jamDetail.currentRound?.startedAt && (
            <>
              <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Time left in the current round</p>
              <RoundTimer
                startedAt={jamDetail.currentRound.startedAt}
                durationSeconds={jamDetail.jam.roundDurationSeconds}
              />
            </>
          )}
      </div>

      <p className="mt-4 text-center text-sm text-zinc-400 capitalize">
        Playing: {info.musician.instruments.join(", ") || "—"}
      </p>

      <div className="mt-4">
        <NotifyMeButton slug={slug} musicianId={musicianId} />
      </div>

      {error && <p className="mt-4 text-center text-sm text-red-400">{error}</p>}

      {editing ? (
        <div className="mt-6">
          <RosterForm
            slug={slug}
            instruments={instruments}
            initialName={info.musician.name}
            initialInstruments={info.musician.instruments}
            heading="Edit your info"
            submitLabel="Save changes"
            submittingLabel="Saving..."
            successMessage="Saved! ✅"
            onInstrumentAdded={handleInstrumentAdded}
            onSubmitOverride={(name, selected) => updateMusicianSelf(slug, musicianId, name, selected).then((r) => r.musician)}
            onAdded={(musician) => {
              setInfo((prev) => (prev ? { ...prev, musician } : prev));
              setEditing(false);
            }}
          />
          <button
            onClick={() => setEditing(false)}
            className="mt-3 w-full rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-500"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-6 flex gap-2">
          <button
            onClick={() => setEditing(true)}
            className="flex-1 rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-300 hover:border-zinc-500"
          >
            Edit name / instruments
          </button>
          <button
            onClick={() => setConfirmingDrop(true)}
            className="flex-1 rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-red-400 hover:border-red-500"
          >
            Drop out
          </button>
        </div>
      )}

      {confirmingDrop && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-700 bg-zinc-900 p-6 text-center">
            <p className="text-lg font-semibold">Drop out of this jam?</p>
            <p className="mt-2 text-sm text-zinc-400">
              You&apos;ll be removed from the roster and any round you were slotted into.
            </p>
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setConfirmingDrop(false)}
                className="flex-1 rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-300 hover:border-zinc-500"
              >
                Stay in
              </button>
              <button
                onClick={handleDrop}
                disabled={dropping}
                className="flex-1 rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-red-400 disabled:opacity-50"
              >
                {dropping ? "Dropping..." : "Drop out"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
