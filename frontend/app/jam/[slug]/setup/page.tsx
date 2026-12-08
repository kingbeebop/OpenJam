"use client";

import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { getJam, ApiError } from "@/lib/api";
import { getOwnerToken, setOwnerToken } from "@/lib/ownerToken";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Jam, JamDetail, RoleRequirement } from "@/lib/types";
import RequirementsEditor from "@/components/RequirementsEditor";
import RoundDurationEditor from "@/components/RoundDurationEditor";
import RoundLimitsEditor from "@/components/RoundLimitsEditor";
import StartJamPanel from "@/components/StartJamPanel";

// A one-time "finish setting up" step shown right after creating a jam —
// define what a round should look like, then optionally start right
// away. Everything here is also editable later from the Manage page;
// this just saves a trip there for the common case of setting it up
// once up front. useSearchParams() needs a Suspense boundary.
export default function SetupJamPage() {
  return (
    <Suspense fallback={<div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>}>
      <SetupJamContent />
    </Suspense>
  );
}

function SetupJamContent() {
  const { slug } = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const toast = useToast();

  // Same hydration-safety pattern as the manage page: ownerToken depends
  // on localStorage/URL, which can differ between the server-rendered
  // shell and the client's first paint. `mounted` keeps that first paint
  // identical on both sides; the real value is only read after mount.
  const [mounted, setMounted] = useState(false);
  const [ownerToken, setToken] = useState<string | null>(null);
  const [detail, setDetail] = useState<JamDetail | null>(null);

  /* eslint-disable react-hooks/set-state-in-effect -- intentional post-mount sync with browser-only state */
  useEffect(() => {
    setMounted(true);
    const urlToken = searchParams.get("token");
    if (urlToken) {
      setOwnerToken(slug, urlToken);
      setToken(urlToken);
      router.replace(`/jam/${slug}/setup`);
    } else {
      setToken(getOwnerToken(slug));
    }
  }, [slug, searchParams, router]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!ownerToken) return;
    let cancelled = false;

    async function load() {
      try {
        const jamDetail = await getJam(slug);
        if (!cancelled) setDetail(jamDetail);
      } catch (err) {
        if (!cancelled) toast.error(err instanceof ApiError ? err.message : "Failed to load jam");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toast identity is stable from context
  }, [slug, ownerToken]);

  // Already past registration (e.g. revisiting an old creation link) —
  // there's nothing left to initialize here, so just move along.
  useEffect(() => {
    if (detail && detail.jam.status !== "registration") {
      router.replace(`/jam/${slug}/manage`);
    }
  }, [detail, slug, router]);

  function handleRequirementsSaved(requirements: RoleRequirement[]) {
    setDetail((prev) => (prev ? { ...prev, requirements } : prev));
  }

  function handleRoundDurationSaved(jam: Jam) {
    setDetail((prev) => (prev ? { ...prev, jam } : prev));
  }

  function handleRoundLimitsSaved(jam: Jam) {
    setDetail((prev) => (prev ? { ...prev, jam } : prev));
  }

  function handleInstrumentAdded(instrument: Instrument) {
    setDetail((prev) =>
      prev && !prev.instruments.some((i) => i.name === instrument.name)
        ? { ...prev, instruments: [...prev.instruments, instrument] }
        : prev
    );
  }

  function handleJamStarted(jam: Jam) {
    toast.success(`${jam.name} is live!`);
    router.push(`/jam/${slug}/manage`);
  }

  if (!mounted || !ownerToken || !detail || detail.jam.status !== "registration") {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-12">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold">🎸 {detail.jam.name} is created!</h1>
        <p className="mt-2 text-zinc-400">
          Quick setup before people start showing up — define what a round looks like, then
          start the jam whenever you&apos;re ready. You can always change this later from Manage.
        </p>
      </div>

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
        <StartJamPanel slug={slug} ownerToken={ownerToken} onStarted={handleJamStarted} />
      </div>

      <p className="mt-6 text-center text-sm">
        <Link href={`/jam/${slug}/manage`} className="text-zinc-400 hover:underline">
          Skip for now — go straight to Manage →
        </Link>
      </p>
    </div>
  );
}
