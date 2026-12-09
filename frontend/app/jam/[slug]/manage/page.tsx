"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { QrCode as QrIcon, Play, Square, PartyPopper, Sparkles } from "lucide-react";
import {
  getJam,
  listRounds,
  startRound,
  endRound,
  subscribeToJamEvents,
  ApiError,
} from "@/lib/api";
import { getOwnerToken, setOwnerToken } from "@/lib/ownerToken";
import { useToast } from "@/components/ToastProvider";
import { lineupLine } from "@/lib/lineup";
import { Instrument, Jam, JamDetail, Musician, RoleRequirement, Round } from "@/lib/types";
import RosterForm from "@/components/RosterForm";
import RosterTable from "@/components/RosterTable";
import RequirementsEditor from "@/components/RequirementsEditor";
import RoundDurationEditor from "@/components/RoundDurationEditor";
import RoundLimitsEditor from "@/components/RoundLimitsEditor";
import GenerateLineupPanel from "@/components/GenerateLineupPanel";
import LineupSchedule from "@/components/LineupSchedule";
import RoundTimer from "@/components/RoundTimer";
import StartJamPanel from "@/components/StartJamPanel";
import QrModal from "@/components/QrModal";
import OptionsMenu from "@/components/OptionsMenu";
import StatusBadge from "@/components/StatusBadge";
import PageLoading from "@/components/PageLoading";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// useSearchParams() needs a Suspense boundary above it per Next.js's app
// router rules, even in a fully client-rendered page like this one.
export default function ManageJamPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ManageJamContent />
    </Suspense>
  );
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
  const [activeTab, setActiveTab] = useState("lineup");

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

  function handleRoundDurationSaved(jam: Jam) {
    setDetail((prev) => (prev ? { ...prev, jam } : prev));
  }

  function handleRoundLimitsSaved(jam: Jam) {
    setDetail((prev) => (prev ? { ...prev, jam } : prev));
  }

  function upsertRound(round: Round) {
    setRounds((prev) => {
      const exists = prev.some((r) => r.id === round.id);
      const next = exists ? prev.map((r) => (r.id === round.id ? round : r)) : [...prev, round];
      return next.sort((a, b) => a.roundNumber - b.roundNumber);
    });
  }

  function handleScheduleCreated(schedule: Round[]) {
    setRounds(schedule.slice().sort((a, b) => a.roundNumber - b.roundNumber));
  }

  function handleClaim(e: React.FormEvent) {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    setOwnerToken(slug, tokenInput.trim());
    setToken(tokenInput.trim());
  }

  const current = rounds.find((r) => r.status === "current") ?? null;
  const upcoming = rounds.filter((r) => r.status === "upcoming").sort((a, b) => a.roundNumber - b.roundNumber);
  const nextRound = upcoming[0] ?? null;
  const scheduleExists = rounds.length > 0;

  async function handleStartRoundClick() {
    if (!ownerToken) return;
    setBusy(true);
    try {
      const round = await startRound(slug, ownerToken);
      upsertRound(round);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to start the round");
    } finally {
      setBusy(false);
    }
  }

  async function handleEndRoundClick() {
    if (!ownerToken || !current) return;
    setBusy(true);
    try {
      await endRound(slug, ownerToken);
      setRounds((prev) => prev.map((r) => (r.id === current.id ? { ...r, status: "played" } : r)));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to end the round");
    } finally {
      setBusy(false);
    }
  }

  if (!mounted) {
    return <PageLoading />;
  }

  if (!ownerToken) {
    return (
      <div className="flex flex-1 items-center justify-center px-6">
        <Card className="w-full max-w-sm">
          <CardContent>
            <form onSubmit={handleClaim}>
              <h1 className="text-lg font-semibold">Owner token required</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Paste the owner token you were given when this jam was created.
              </p>
              <Input
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="owner token"
                className="mt-4"
              />
              <Button type="submit" className="mt-3 w-full">
                Unlock manage view
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!detail) {
    return <PageLoading />;
  }

  const isRegistration = detail.jam.status === "registration";
  const origin = window.location.origin;
  const joinUrl = `${origin}/jam/${slug}/join`;
  const manageUrl = `${origin}/jam/${slug}/manage?token=${ownerToken}`;

  const joinCard = (
    <Card>
      <CardContent className="flex items-center justify-between gap-4">
        <div>
          <p className="font-semibold">Let people join from their phone</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Project this page or share{" "}
            <Link href={`/jam/${slug}`} className="text-primary hover:underline">
              the signup page
            </Link>{" "}
            — scanning the code drops them straight into a one-person signup form.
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
            onAdded={handleMusicianAdded}
            onInstrumentAdded={handleInstrumentAdded}
          />
        </QrModal>
      </CardContent>
    </Card>
  );

  const rosterSection = (
    <div className="grid gap-6">
      {joinCard}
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
    </div>
  );

  const settingsSection = (
    <div className="grid gap-6">
      <RequirementsEditor
        slug={slug}
        ownerToken={ownerToken}
        requirements={detail.requirements}
        instruments={detail.instruments}
        onSaved={handleRequirementsSaved}
        onInstrumentAdded={handleInstrumentAdded}
      />
      <RoundDurationEditor slug={slug} ownerToken={ownerToken} jam={detail.jam} onSaved={handleRoundDurationSaved} />
      <RoundLimitsEditor slug={slug} ownerToken={ownerToken} jam={detail.jam} onSaved={handleRoundLimitsSaved} />
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-12">
      <div className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold">{detail.jam.name}</h1>
          <div className="mt-2">
            <StatusBadge status={detail.jam.status} />
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button asChild>
            <Link href={`/jam/${slug}/visualizer`}>
              <Sparkles /> Visualizer
            </Link>
          </Button>
          <QrModal
            url={manageUrl}
            title="Manage from another phone"
            description="Scan this with another device to open this same manage page there — control it from either one."
            trigger={
              <Button variant="outline" size="icon" aria-label="Hand off to another device">
                <QrIcon />
              </Button>
            }
          />
          <OptionsMenu slug={slug} />
        </div>
      </div>

      {isRegistration ? (
        <div className="grid gap-6">
          {rosterSection}

          <div>
            <h2 className="mb-3 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
              Round settings
            </h2>
            {settingsSection}
          </div>

          <StartJamPanel slug={slug} ownerToken={ownerToken} onStarted={handleJamStarted} />
        </div>
      ) : (
        <div className="grid gap-6">
          {/* The "what's happening right now" hero — always visible
              regardless of which tab's selected below, since it's the
              one thing an operator mid-jam needs at a glance. */}
          <Card className="border-primary/40 bg-gradient-to-br from-primary/15 to-primary/5 shadow-lg shadow-primary/5">
            <CardContent>
              {current ? (
                <>
                  <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                    Now playing — round {current.roundNumber}
                  </p>
                  {detail.jam.roundDurationSeconds && current.startedAt && (
                    <RoundTimer startedAt={current.startedAt} durationSeconds={detail.jam.roundDurationSeconds} />
                  )}
                  <p className="mt-1 text-xl font-semibold capitalize">{lineupLine(current)}</p>
                  <Button onClick={handleEndRoundClick} disabled={busy} className="mt-4 w-full" size="lg">
                    <Square className="fill-current" /> {busy ? "Ending..." : "End Round"}
                  </Button>
                </>
              ) : nextRound ? (
                <>
                  <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                    Up next — round {nextRound.roundNumber}
                  </p>
                  <p className="mt-1 text-xl font-semibold capitalize">{lineupLine(nextRound)}</p>
                  <Button onClick={handleStartRoundClick} disabled={busy} className="mt-4 w-full" size="lg">
                    <Play className="fill-current" /> {busy ? "Starting..." : "Start Round"}
                  </Button>
                </>
              ) : scheduleExists ? (
                <p className="flex items-center gap-2 text-xl font-semibold">
                  <PartyPopper className="text-primary" /> Every round has been played — the jam is done!
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">Set up the lineup below to get started.</p>
              )}
            </CardContent>
          </Card>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="w-full">
              <TabsTrigger value="lineup">Lineup</TabsTrigger>
              <TabsTrigger value="roster">Roster ({detail.musicians.length})</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>

            <TabsContent value="lineup" className="mt-4">
              {!scheduleExists ? (
                <GenerateLineupPanel
                  slug={slug}
                  ownerToken={ownerToken}
                  jam={detail.jam}
                  onCreated={handleScheduleCreated}
                />
              ) : (
                <LineupSchedule
                  slug={slug}
                  ownerToken={ownerToken}
                  rounds={rounds}
                  musicians={detail.musicians}
                  nextRoundId={nextRound?.id ?? null}
                  onUpdated={upsertRound}
                />
              )}
            </TabsContent>
            <TabsContent value="roster" className="mt-4">
              {rosterSection}
            </TabsContent>
            <TabsContent value="settings" className="mt-4">
              {settingsSection}
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  );
}
