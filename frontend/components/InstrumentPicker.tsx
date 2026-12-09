"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { addInstrument, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";
import { Instrument, Musician } from "@/lib/types";
import { orderInstruments, filterInstruments } from "@/lib/instrumentOrder";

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

  const orderedOptions = useMemo(() => orderInstruments(instruments, musicians), [instruments, musicians]);
  const filtered = useMemo(() => filterInstruments(orderedOptions, query), [orderedOptions, query]);
  const exactMatch = instruments.some((i) => i.name === query.trim().toLowerCase());
  const showAddNew = query.trim().length > 0 && !exactMatch;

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
        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-input bg-input/30 px-2 py-1.5 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
      >
        {selected.map((name) => (
          <span
            key={name}
            onClick={(e) => {
              e.stopPropagation();
              remove(name);
            }}
            title="Click to remove"
            className="flex cursor-pointer items-center gap-1 rounded-full border border-primary/50 bg-primary/15 px-2.5 py-1 text-xs capitalize text-primary hover:bg-primary/25"
          >
            {name}
            <span className="text-primary/70">×</span>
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
          className="min-w-[6rem] flex-1 bg-transparent text-sm text-foreground placeholder-muted-foreground outline-none"
        />
      </div>

      {open && (
        <div className="relative z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-border bg-popover py-1 shadow-xl">
          {filtered.map((inst) => {
            const isSelected = selected.includes(inst.name);
            return (
              <button
                type="button"
                key={inst.id}
                onClick={() => toggle(inst.name)}
                className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-sm capitalize hover:bg-accent ${
                  isSelected ? "text-primary" : "text-foreground"
                }`}
              >
                {inst.name}
                {isSelected && <span>✓</span>}
              </button>
            );
          })}
          {filtered.length === 0 && !showAddNew && (
            <div className="px-3 py-2 text-sm text-muted-foreground">No matches</div>
          )}
          {showAddNew && (
            <button
              type="button"
              onClick={handleAddNew}
              disabled={adding}
              className="flex w-full items-center gap-1 border-t border-border px-3 py-2 text-left text-sm text-primary hover:bg-accent disabled:opacity-50"
            >
              {adding ? "Adding..." : `+ Add "${query.trim()}"`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
