"use client";

import { useState } from "react";
import { updateSlot, ApiError } from "@/lib/api";
import { Musician, Round, RoundSlot } from "@/lib/types";
import { properCase } from "@/lib/textCase";
import { isFlexSlot, instrumentLabel } from "@/lib/lineup";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Radix's Select reserves the empty string for "no value selected"
// internally, so "unassigned" needs its own sentinel instead.
const UNASSIGNED = "__unassigned__";

export default function SlotPicker({
  slug,
  ownerToken,
  roundId,
  slot,
  musicians,
  onUpdated,
}: {
  slug: string;
  ownerToken: string;
  roundId: string;
  slot: RoundSlot;
  musicians: Musician[];
  onUpdated: (round: Round) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A flex slot isn't tied to any instrument, so everyone's eligible.
  const eligible = isFlexSlot(slot.instrument)
    ? musicians
    : musicians.filter((m) => m.instruments.includes(slot.instrument));

  async function handleChange(value: string) {
    const musicianId = value === UNASSIGNED ? null : value;
    setSaving(true);
    setError(null);
    try {
      const round = await updateSlot(slug, roundId, slot.id, musicianId, ownerToken);
      onUpdated(round);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update slot");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {instrumentLabel(slot.instrument)}
      </span>
      <Select value={slot.musicianId ?? UNASSIGNED} onValueChange={handleChange} disabled={saving}>
        <SelectTrigger className="flex-1">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={UNASSIGNED}>— unassigned —</SelectItem>
          {eligible.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {properCase(m.name)}
            </SelectItem>
          ))}
          {/* If someone is assigned but no longer lists this instrument
              (e.g. edited after the slot was filled), still show them so
              the select doesn't silently drop their name. */}
          {slot.musicianId && !eligible.some((m) => m.id === slot.musicianId) && slot.musicianName && (
            <SelectItem value={slot.musicianId}>{properCase(slot.musicianName)} (no longer listed)</SelectItem>
          )}
        </SelectContent>
      </Select>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
