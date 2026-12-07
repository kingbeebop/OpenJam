"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getJam, ApiError } from "@/lib/api";
import { Instrument, JamDetail, Musician } from "@/lib/types";
import RosterForm from "@/components/RosterForm";

// Reached by scanning the QR code on the landing page — a minimal,
// phone-friendly page for one person to add themselves, with nothing else
// on screen (no roster, no owner links) to keep it quick. On success it
// hands off straight to that musician's personal "your page".
export default function JoinJamPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [detail, setDetail] = useState<JamDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await getJam(slug);
        if (!cancelled) setDetail(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load jam");
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  function handleInstrumentAdded(instrument: Instrument) {
    setDetail((prev) =>
      prev && !prev.instruments.some((i) => i.name === instrument.name)
        ? { ...prev, instruments: [...prev.instruments, instrument] }
        : prev
    );
  }

  function handleJoined(musician: Musician) {
    router.push(`/jam/${slug}/musician/${musician.id}`);
  }

  if (error) {
    return <div className="flex flex-1 items-center justify-center text-red-400">{error}</div>;
  }
  if (!detail) {
    return <div className="flex flex-1 items-center justify-center text-zinc-500">Loading...</div>;
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-6 py-12">
      <h1 className="text-center text-2xl font-bold">{detail.jam.name}</h1>
      <div className="mt-6 w-full">
        <RosterForm
          slug={slug}
          instruments={detail.instruments}
          musicians={detail.musicians}
          onAdded={handleJoined}
          onInstrumentAdded={handleInstrumentAdded}
        />
      </div>
    </div>
  );
}
