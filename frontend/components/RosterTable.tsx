"use client";

import { useState } from "react";
import { deleteMusician, updateMusician, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Musician } from "@/lib/types";
import InstrumentPicker from "@/components/InstrumentPicker";
import { properCase } from "@/lib/textCase";

export default function RosterTable({
  slug,
  ownerToken,
  musicians,
  instruments,
  onChange,
  onInstrumentAdded,
}: {
  slug: string;
  ownerToken: string;
  musicians: Musician[];
  instruments: Instrument[];
  onChange: (musicians: Musician[]) => void;
  onInstrumentAdded: (instrument: Instrument) => void;
}) {
  const toast = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);

  function startEdit(m: Musician) {
    setEditingId(m.id);
    setName(m.name);
    setSelected(m.instruments);
  }

  async function saveEdit(id: string) {
    try {
      const updated = await updateMusician(slug, id, name.trim(), selected, ownerToken);
      onChange(musicians.map((m) => (m.id === id ? updated : m)));
      setEditingId(null);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to update");
    }
  }

  async function remove(id: string) {
    try {
      await deleteMusician(slug, id, ownerToken);
      onChange(musicians.filter((m) => m.id !== id));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to delete");
    }
  }

  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
      <h2 className="text-lg font-semibold">
        Roster <span className="text-zinc-500">({musicians.length})</span>
      </h2>

      <ul className="mt-4 divide-y divide-zinc-800">
        {musicians.length === 0 && (
          <li className="py-3 text-sm text-zinc-500">
            No one signed up yet — share the public jam link.
          </li>
        )}
        {musicians.map((m) => (
          <li key={m.id} className="py-3">
            {editingId === m.id ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm outline-none focus:border-amber-500"
                  />
                  <button
                    onClick={() => saveEdit(m.id)}
                    className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                  >
                    Save
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300"
                  >
                    Cancel
                  </button>
                </div>
                <InstrumentPicker
                  slug={slug}
                  instruments={instruments}
                  selected={selected}
                  onChange={setSelected}
                  onInstrumentAdded={onInstrumentAdded}
                  musicians={musicians}
                />
              </div>
            ) : (
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-medium">{properCase(m.name)}</span>{" "}
                  <span className="text-sm text-zinc-400 capitalize">
                    — {m.instruments.join(", ") || "no instruments"}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => startEdit(m)}
                    className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-zinc-500"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => remove(m.id)}
                    className="rounded-lg border border-zinc-700 px-3 py-1 text-xs text-zinc-400 hover:border-red-500 hover:text-red-400"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
