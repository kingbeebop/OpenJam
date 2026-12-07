"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  getJam,
  listRounds,
  generateRound,
  createManualRound,
  advanceRound,
  progressRound,
  subscribeToJamEvents,
  ApiError,
} from "@/lib/api";
import { getOwnerToken, setOwnerToken } from "@/lib/ownerToken";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Jam, JamDetail, Musician, RoleRequirement, Round } from "@/lib/types";
import RosterForm from "@/components/RosterForm";
import RosterTable from "@/components/RosterTable";
import RequirementsEditor from "@/components/RequirementsEditor";
import RoundCard from "@/components/RoundCard";
import StartJamPanel from "@/components/StartJamPanel";
import QrModal from "@/components/QrModal";
import OptionsMenu from "@/components/OptionsMenu";

function QrIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <path d="M3 3h7v7H3V3zm2 2v3h3V5H5zM3 14h7v7H3v-7zm2 2v3h3v-3H5zM14 3h7v7h-7V3zm2 2v3h3V5h-3zM14 14h3v3h-3v-3zM14 18h3v3h-3v-3zM18 14h3v3h-3v-3zM18 18h3v3h-3v-3z" />
    </svg>
  );
}

// useSearchParams() needs a Suspense boundary above it per Next.js's app
// router rules, even in a fully client-rendered page like this one.
export default function ManageJamPage() {
  return (
    <Suspense fallback={<div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>}>
      <ManageJamContent />
    </Suspense>
  );
}

function lineupLine(round: Round): string {
  const names = round.slots.filter((s) => s.musicianName).map((s) => `${s.musicianName} (${s.instrument})`);
  return names.length > 0 ? names.join(" · ") : "Lineup not set yet";
}

function ManageJamContent() {
  const { slug } = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  // ownerToken depends on localStorage and the URL's search params, both
  // of which can legitimately differ between the server-rendered shell
  // (no window, and apparently not always the real query string either)
  // and the client's first paint — computing it eagerly caused a
  // hydration mismatch. `mounted` keeps the very first client render
  // identical to the server's (both just show the loading state); the
  // real value is only read after mount, when it's a client-only update
  // React doesn't try to reconcile against SSR output.
  const [mounted, setMounted] = useState(false);
  const [ownerToken, setToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [detail, setDetail] = useState<JamDetail | null>(null);
  const [rounds, setRounds] = useState<Round[]>([]);
  const [busy, setBusy] = useState(false);

  // Claim-link flow: a fresh jam (or a scanned hand-off QR) links here
  // with ?token=... once. Persist it to localStorage and drop it from
  // the URL so it doesn't linger in browser history / get shared
  // accidentally. This also doubles as the "mounted" gate above — it's
  // the first point we're safely client-side, so it's the first point
  // it's safe to read localStorage/searchParams at all. The setState
  // calls here are intentional and unavoidable: this is exactly the
  // "sync with an external system (browser APIs) after mount" case the
  // lint rule otherwise exists to steer away from.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    setMounted(true);
    const urlToken = searchParams.get("token");
    if (urlToken) {
      setOwnerToken(slug, urlToken);
      setToken(urlToken);
      router.replace(`/jam/${slug}/manage`);
    } else {
      setToken(getOwnerToken(slug));
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [slug, searchParams, router]);

  useEffect(() => {
    if (!ownerToken) return;
    let cancelled = false;

    async function load() {
      try {
        const [jamDetail, roundList] = await Promise.all([getJam(slug), listRounds(slug)]);
        if (!cancelled) {
          setDetail(jamDetail);
          setRounds(roundList);
        }
      } catch (err) {
        if (!cancelled) toast.error(err instanceof ApiError ? err.message : "Failed to load jam");
      }
    }

    load();
    const unsubscribe = subscribeToJamEvents(slug, load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toast identity is stable from context
  }, [slug, ownerToken]);

  function handleMusiciansChanged(musicians: Musician[]) {
    setDetail((prev) => (prev ? { ...prev, musicians } : prev));
  }

  function handleMusicianAdded(musician: Musician) {
    setDetail((prev) => (prev ? { ...prev, musicians: [...prev.musicians, musician] } : prev));
  }

  function handleRequirementsSaved(requirements: RoleRequirement[]) {
    setDetail((prev) => (prev ? { ...prev, requirements } : prev));
  }

  function handleInstrumentAdded(instrument: Instrument) {
    setDetail((prev) =>
      prev && !prev.instruments.some((i) => i.name === instrument.name)
        ? { ...prev, instruments: [...prev.instruments, instrument] }
        : prev
    );
  }

  function handleJamStarted(jam: Jam) {
    setDetail((prev) => (prev ? { ...prev, jam } : prev));
  }

  function upsertRound(round: Round) {
    setRounds((prev) => {
      const exists = prev.some((r) => r.id === round.id);
      const next = exists ? prev.map((r) => (r.id === round.id ? round : r)) : [...prev, round];
      return next.sort((a, b) => a.roundNumber - b.roundNumber);
    });
  }

  function removeRound(roundId: string) {
    setRounds((prev) => prev.filter((r) => r.id !== roundId));
  }

  function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setOwnerToken(slug, tokenInput.trim());
    setToken(tokenInput.trim());
  }

  const announced = rounds.find((r) => r.status === "announced") ?? null;
  const current = rounds.find((r) => r.status === "current") ?? null;
  const upcoming = rounds.filter((r) => r.status === "upcoming").sort((a, b) => a.roundNumber - b.roundNumber);
  const played = rounds.filter((r) => r.status === "played").slice().reverse();

  async function handleNextRound() {
    if (!ownerToken || !detail) return;
    setBusy(true);
    try {
      let target = upcoming[0];
      if (!target) {
        if (!detail.jam.autoAssign) {
          toast.error("No upcoming round queued — add one below and assign musicians first.");
          return;
        }
        target = await generateRound(slug, ownerToken);
        upsertRound(target);
      }
      const updated = await advanceRound(slug, target.id, ownerToken);
      upsertRound(updated);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to move to the next round");
    } finally {
      setBusy(false);
    }
  }

  async function handleStartAnnounced() {
    if (!ownerToken || !announced) return;
    setBusy(true);
    try {
      const updated = await progressRound(slug, announced.id, ownerToken);
      upsertRound(updated);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to start the round");
    } finally {
      setBusy(false);
    }
  }

  async function handleManualRound() {
    if (!ownerToken) return;
    setBusy(true);
    try {
      const round = await createManualRound(slug, ownerToken);
      upsertRound(round);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to add round");
    } finally {
      setBusy(false);
    }
  }

  if (!mounted) {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  if (!ownerToken) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <form onSubmit={handleClaim} className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <h1 className="text-lg font-semibold">Owner token required</h1>
          <p className="mt-1 text-sm text-zinc-400">
            Paste the owner token you were given when this jam was created.
          </p>
          <input
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="owner token"
            className="mt-4 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            className="mt-3 w-full rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-400"
          >
            Unlock manage view
          </button>
        </form>
      </div>
    );
  }

  if (!detail) {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  const isRegistration = detail.jam.status === "registration";
  const origin = window.location.origin;
  const joinUrl = `${origin}/jam/${slug}/join`;
  const manageUrl = `${origin}/jam/${slug}/manage?token=${ownerToken}`;

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold">{detail.jam.name}</h1>
          <p className="mt-1 text-zinc-400">
            Manage — {isRegistration ? "registration open" : "jam in progress"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <QrModal
            url={manageUrl}
            title="Manage from another phone"
            description="Scan this with another device to open this same manage page there — control it from either one."
            triggerLabel={<QrIcon />}
            triggerClassName="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 hover:border-zinc-500"
          />
          <OptionsMenu slug={slug} />
        </div>
      </div>

      <div className="grid gap-6">
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <div>
            <p className="font-semibold">Let people join from their phone</p>
            <p className="mt-1 text-sm text-zinc-400">
              Project this page or share{" "}
              <Link href={`/jam/${slug}`} className="text-amber-400 hover:underline">
                the signup page
              </Link>{" "}
              — scanning the code drops them straight into a one-person signup form.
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
              onAdded={handleMusicianAdded}
              onInstrumentAdded={handleInstrumentAdded}
            />
          </QrModal>
        </div>

        <RosterTable
          slug={slug}
          ownerToken={ownerToken}
          musicians={detail.musicians}
          instruments={detail.instruments}
          onChange={handleMusiciansChanged}
          onInstrumentAdded={handleInstrumentAdded}
        />
        <RosterForm
          slug={slug}
          instruments={detail.instruments}
          musicians={detail.musicians}
          onAdded={handleMusicianAdded}
          onInstrumentAdded={handleInstrumentAdded}
        />
        <RequirementsEditor
          slug={slug}
          ownerToken={ownerToken}
          requirements={detail.requirements}
          instruments={detail.instruments}
          onSaved={handleRequirementsSaved}
          onInstrumentAdded={handleInstrumentAdded}
        />

        {isRegistration ? (
          <StartJamPanel slug={slug} ownerToken={ownerToken} onStarted={handleJamStarted} />
        ) : (
          <>
            {/* The big "what's happening right now" panel, with the two
                primary flow actions: announce the next round, then start it. */}
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6">
              {announced ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                    Announced — round {announced.roundNumber}
                  </p>
                  <p className="mt-1 text-xl font-semibold">{lineupLine(announced)}</p>
                  <button
                    onClick={handleStartAnnounced}
                    disabled={busy}
                    className="mt-4 w-full rounded-lg bg-amber-500 px-4 py-2.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {busy ? "Starting..." : "▶ Start — back to normal visualizer"}
                  </button>
                </>
              ) : current ? (
                <>
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-400">
                    Now playing — round {current.roundNumber}
                  </p>
                  <p className="mt-1 text-xl font-semibold">{lineupLine(current)}</p>
                  <button
                    onClick={handleNextRound}
                    disabled={busy}
                    className="mt-4 w-full rounded-lg bg-amber-500 px-4 py-2.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {busy ? "Working..." : "⏭ Next round"}
                  </button>
                </>
              ) : (
                <>
                  <p className="text-xl font-semibold">Nothing playing yet</p>
                  <p className="mt-1 text-sm text-zinc-400">
                    Hit next round to {detail.jam.autoAssign ? "generate and announce" : "announce"} the first one.
                  </p>
                  <button
                    onClick={handleNextRound}
                    disabled={busy}
                    className="mt-4 w-full rounded-lg bg-amber-500 px-4 py-2.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {busy ? "Working..." : "⏭ Next round"}
                  </button>
                </>
              )}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Rounds</h2>
                <button
                  onClick={handleManualRound}
                  disabled={busy}
                  className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
                >
                  + Manual round
                </button>
              </div>

              <div className="mt-4 space-y-3">
                {[announced, current].filter((r): r is Round => r !== null).map((round) => (
                  <RoundCard
                    key={round.id}
                    slug={slug}
                    ownerToken={ownerToken}
                    round={round}
                    musicians={detail.musicians}
                    canStart={false}
                    onUpdated={upsertRound}
                    onDeleted={removeRound}
                  />
                ))}
                {upcoming.map((round) => (
                  <RoundCard
                    key={round.id}
                    slug={slug}
                    ownerToken={ownerToken}
                    round={round}
                    musicians={detail.musicians}
                    canStart
                    onUpdated={upsertRound}
                    onDeleted={removeRound}
                  />
                ))}
                {!announced && !current && upcoming.length === 0 && (
                  <p className="text-sm text-zinc-500">
                    {detail.jam.autoAssign
                      ? "No rounds queued yet — \"Next round\" above will generate one."
                      : "No rounds queued yet — add a manual round and assign musicians from the pool."}
                  </p>
                )}
              </div>

              {played.length > 0 && (
                <details className="mt-5">
                  <summary className="cursor-pointer text-sm text-zinc-500">History ({played.length} played)</summary>
                  <div className="mt-3 space-y-3">
                    {played.map((round) => (
                      <RoundCard
                        key={round.id}
                        slug={slug}
                        ownerToken={ownerToken}
                        round={round}
                        musicians={detail.musicians}
                        canStart={false}
                        onUpdated={upsertRound}
                        onDeleted={removeRound}
                      />
                    ))}
                  </div>
                </details>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
