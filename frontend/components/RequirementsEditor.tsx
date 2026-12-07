"use client";

import { useState } from "react";
import { addInstrument, updateRequirements, ApiError } from "@/lib/api";
import { Instrument, RoleRequirement } from "@/lib/types";

type Row = { instrument: string; minCount: number; maxCount: number };

export default function RequirementsEditor({
  slug,
  ownerToken,
  requirements,
  instruments,
  onSaved,
  onInstrumentAdded,
}: {
  slug: string;
  ownerToken: string;
  requirements: RoleRequirement[];
  instruments: Instrument[];
  onSaved: (requirements: RoleRequirement[]) => void;
  onInstrumentAdded: (instrument: Instrument) => void;
}) {
  const [rows, setRows] = useState<Row[]>(
    requirements.length > 0
      ? requirements.map((r) => ({ instrument: r.instrument, minCount: r.minCount, maxCount: r.maxCount }))
      : []
  );
  const [newInstrument, setNewInstrument] = useState("");
  const [addingInstrument, setAddingInstrument] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableInstruments = instruments.filter((i) => !rows.some((r) => r.instrument === i.name));

  function updateRow(index: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    const next = availableInstruments[0];
    if (!next) return;
    setRows((prev) => [...prev, { instrument: next.name, minCount: 0, maxCount: 1 }]);
  }

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleAddInstrument() {
    const value = newInstrument.trim();
    if (!value) return;
    setAddingInstrument(true);
    setError(null);
    try {
      const instrument = await addInstrument(slug, value);
      onInstrumentAdded(instrument);
      setRows((prev) => [...prev, { instrument: instrument.name, minCount: 0, maxCount: 1 }]);
      setNewInstrument("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to add instrument");
    } finally {
      setAddingInstrument(false);
    }
  }

  async function handleSave() {
    setError(null);
    for (const r of rows) {
      if (r.minCount < 0 || r.maxCount < r.minCount) {
        setError(`"${r.instrument}": min/max must satisfy 0 <= min <= max`);
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await updateRequirements(slug, rows, ownerToken);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save requirements");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">Round requirements</h2>
      <p className="mt-1 text-sm text-zinc-400">
        For every round, how many of each instrument should be on stage? e.g. 1 drummer, 0–2
        guitarists, 1 bassist.
      </p>

      <div className="mt-4 space-y-2">
        {rows.map((row, i) => (
          <div key={row.instrument} className="flex items-center gap-2">
            <select
              value={row.instrument}
              onChange={(e) => updateRow(i, { instrument: e.target.value })}
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm capitalize outline-none focus:border-amber-500"
            >
              <option value={row.instrument}>{row.instrument}</option>
              {availableInstruments.map((inst) => (
                <option key={inst.id} value={inst.name}>
                  {inst.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1 text-xs text-zinc-400">
              min
              <input
                type="number"
                min={0}
                value={row.minCount}
                onChange={(e) => updateRow(i, { minCount: Number(e.target.value) })}
                className="w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-sm outline-none focus:border-amber-500"
              />
            </label>
            <label className="flex items-center gap-1 text-xs text-zinc-400">
              max
              <input
                type="number"
                min={0}
                value={row.maxCount}
                onChange={(e) => updateRow(i, { maxCount: Number(e.target.value) })}
                className="w-16 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-sm outline-none focus:border-amber-500"
              />
            </label>
            <button
              type="button"
              onClick={() => removeRow(i)}
              className="rounded-lg border border-zinc-700 px-2 py-2 text-xs text-zinc-400 hover:border-red-500 hover:text-red-400"
            >
              Remove
            </button>
          </div>
        ))}
        {rows.length === 0 && (
          <p className="text-sm text-zinc-500">No roles configured yet — add one below.</p>
        )}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          onClick={addRow}
          disabled={availableInstruments.length === 0}
          className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
        >
          + Add role
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-lg bg-amber-500 px-4 py-1.5 text-sm font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {saving ? "Saving..." : "Save requirements"}
        </button>
      </div>

      {/* Define a role for an instrument no one's picked during signup
          yet — adds it to the jam's catalog so it shows up for everyone. */}
      <div className="mt-3 flex gap-2">
        <input
          value={newInstrument}
          onChange={(e) => setNewInstrument(e.target.value)}
          placeholder="Need a role for an instrument not listed? Add it..."
          className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm placeholder-zinc-500 outline-none focus:border-amber-500"
        />
        <button
          type="button"
          onClick={handleAddInstrument}
          disabled={addingInstrument || !newInstrument.trim()}
          className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
        >
          {addingInstrument ? "Adding..." : "Add instrument"}
        </button>
      </div>

      {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
    </div>
  );
}
