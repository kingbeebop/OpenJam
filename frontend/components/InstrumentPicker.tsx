"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addInstrument, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Musician } from "@/lib/types";

// Always shown first in the dropdown, in this order, regardless of
// popularity — the instruments almost every jam has someone for.
const PINNED = ["guitar", "bass", "drums", "vocals", "keys"];

// A combobox: click/focus the field to open a dropdown of instrument
// chips (pinned favorites first, then the rest of the catalog ranked by
// how many of the jam's musicians already play them). Typing filters the
// list, and anything that doesn't match an existing instrument offers an
// "add" option — which posts to the catalog so it's real and available
// everywhere from then on, not just text on this one entry. Selected
// instruments render as removable tags right in the field.
export default function InstrumentPicker({
  slug,
  instruments,
  selected,
  onChange,
  onInstrumentAdded,
  musicians = [],
}: {
  slug: string;
  instruments: Instrument[];
  selected: string[];
  onChange: (selected: string[]) => void;
  onInstrumentAdded: (instrument: Instrument) => void;
  musicians?: Musician[];
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const popularity = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of musicians) {
      for (const inst of m.instruments) {
        counts.set(inst, (counts.get(inst) ?? 0) + 1);
      }
    }
    return counts;
  }, [musicians]);

  const orderedOptions = useMemo(() => {
    const pinned = PINNED.map((name) => instruments.find((i) => i.name === name)).filter(
      (i): i is Instrument => !!i
    );
    const pinnedNames = new Set(pinned.map((i) => i.name));
    const rest = [...instruments]
      .filter((i) => !pinnedNames.has(i.name))
      .sort((a, b) => {
        const diff = (popularity.get(b.name) ?? 0) - (popularity.get(a.name) ?? 0);
        return diff !== 0 ? diff : a.name.localeCompare(b.name);
      });
    return [...pinned, ...rest];
  }, [instruments, popularity]);

  const query_ = query.trim().toLowerCase();
  const filtered = query_ ? orderedOptions.filter((i) => i.name.includes(query_)) : orderedOptions;
  const exactMatch = instruments.some((i) => i.name === query_);
  const showAddNew = query_.length > 0 && !exactMatch;

  function toggle(name: string) {
    onChange(selected.includes(name) ? selected.filter((i) => i !== name) : [...selected, name]);
    setQuery("");
    setOpen(false);
  }

  function remove(name: string) {
    onChange(selected.filter((i) => i !== name));
  }

  async function handleAddNew() {
    const value = query.trim();
    if (!value) return;
    setAdding(true);
    try {
      const instrument = await addInstrument(slug, value);
      onInstrumentAdded(instrument);
      if (!selected.includes(instrument.name)) onChange([...selected, instrument.name]);
      setQuery("");
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Failed to add instrument");
    } finally {
      setAdding(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (showAddNew) {
        handleAddNew();
      } else if (filtered.length > 0) {
        toggle(filtered[0].name);
      }
    } else if (e.key === "Backspace" && query === "" && selected.length > 0) {
      remove(selected[selected.length - 1]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <div
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 focus-within:border-amber-500"
      >
        {selected.map((name) => (
          <span
            key={name}
            onClick={(e) => {
              e.stopPropagation();
              remove(name);
            }}
            title="Click to remove"
            className="flex cursor-pointer items-center gap-1 rounded-full border border-amber-500 bg-amber-500/20 px-2.5 py-1 text-xs capitalize text-amber-300 hover:bg-amber-500/30"
          >
            {name}
            <span className="text-amber-400">×</span>
          </span>
        ))}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder={selected.length === 0 ? "Click to pick instruments..." : "Add more..."}
          className="min-w-[6rem] flex-1 bg-transparent text-sm text-zinc-100 placeholder-zinc-500 outline-none"
        />
      </div>

      {open && (
        <div className="relative z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl">
          {filtered.map((inst) => {
            const isSelected = selected.includes(inst.name);
            return (
              <button
                type="button"
                key={inst.id}
                onClick={() => toggle(inst.name)}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-sm capitalize hover:bg-zinc-800 ${
                  isSelected ? "text-amber-300" : "text-zinc-200"
                }`}
              >
                {inst.name}
                {isSelected && <span>✓</span>}
              </button>
            );
          })}
          {filtered.length === 0 && !showAddNew && (
            <div className="px-3 py-2 text-sm text-zinc-500">No matches</div>
          )}
          {showAddNew && (
            <button
              type="button"
              onClick={handleAddNew}
              disabled={adding}
              className="flex w-full items-center gap-1 border-t border-zinc-800 px-3 py-2 text-left text-sm text-amber-400 hover:bg-zinc-800 disabled:opacity-50"
            >
              {adding ? "Adding..." : `+ Add "${query.trim()}"`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
