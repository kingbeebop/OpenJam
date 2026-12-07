"use client";

import { useState } from "react";
import { addMusician, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Musician } from "@/lib/types";
import InstrumentPicker from "@/components/InstrumentPicker";

export default function RosterForm({
  slug,
  instruments,
  onAdded,
  onInstrumentAdded,
  musicians = [],
  initialName = "",
  initialInstruments = [],
  heading = "Sign up to play",
  submitLabel = "Sign up",
  submittingLabel = "Signing up...",
  successMessage = "You're in! 🎉",
  onSubmitOverride,
}: {
  slug: string;
  instruments: Instrument[];
  onAdded: (musician: Musician) => void;
  onInstrumentAdded: (instrument: Instrument) => void;
  /** Used to rank the instrument picker's dropdown by popularity. */
  musicians?: Musician[];
  /** Pre-fill for editing an existing entry instead of signing up fresh. */
  initialName?: string;
  initialInstruments?: string[];
  heading?: string;
  submitLabel?: string;
  submittingLabel?: string;
  successMessage?: string;
  /** Override what submitting actually does — defaults to self-signup. */
  onSubmitOverride?: (name: string, instruments: string[]) => Promise<Musician>;
}) {
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [selected, setSelected] = useState<string[]>(initialInstruments);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || selected.length === 0) {
      toast.error("Enter a name and pick at least one instrument.");
      return;
    }
    setSubmitting(true);
    try {
      const musician = onSubmitOverride
        ? await onSubmitOverride(name.trim(), selected)
        : await addMusician(slug, name.trim(), selected);
      toast.success(successMessage);
      onAdded(musician);
      if (!onSubmitOverride) {
        setName("");
        setSelected([]);
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">{heading}</h2>

      <label htmlFor="musician-name" className="mt-4 block text-sm font-medium text-zinc-300">
        Your name
      </label>
      <input
        id="musician-name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Jamie"
        className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 placeholder-zinc-500 outline-none focus:border-amber-500"
      />

      <p className="mt-4 text-sm font-medium text-zinc-300">What do you play?</p>
      <div className="mt-1.5">
        <InstrumentPicker
          slug={slug}
          instruments={instruments}
          selected={selected}
          onChange={setSelected}
          onInstrumentAdded={onInstrumentAdded}
          musicians={musicians}
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="mt-5 w-full rounded-lg bg-amber-500 px-4 py-2.5 font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? submittingLabel : submitLabel}
      </button>
    </form>
  );
}
