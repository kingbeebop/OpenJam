"use client";

import { useState } from "react";
import { updateRoundLimits, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import SegmentedControl from "@/components/SegmentedControl";
import NumberField from "@/components/NumberField";

type StopMode = "none" | "maxRounds" | "endTime";

// datetime-local gives/takes a value with no timezone info, which the
// browser (and `new Date(...)`) both treat as the device's own local
// time — exactly "local system time" in the sense the owner means it
// (the actual clock on the wall at the venue), not UTC or the server's.
function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function RoundLimitsEditor({
  slug,
  ownerToken,
  jam,
  onSaved,
}: {
  slug: string;
  ownerToken: string;
  jam: Jam;
  onSaved: (jam: Jam) => void;
}) {
  const [minMembers, setMinMembers] = useState(jam.minMembersPerRound?.toString() ?? "");
  const [maxMembers, setMaxMembers] = useState(jam.maxMembersPerRound?.toString() ?? "");
  const [stopMode, setStopMode] = useState<StopMode>(
    jam.maxRounds !== null ? "maxRounds" : jam.endAt !== null ? "endTime" : "none"
  );
  const [maxRounds, setMaxRounds] = useState(jam.maxRounds?.toString() ?? "");
  const [endAt, setEndAt] = useState(toDatetimeLocalValue(jam.endAt));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Rather than blocking one field at the other's current value (which
  // just makes the +/- buttons stop responding right when you'd expect
  // them to keep going), changing one end of the band drags the other
  // end along if it would otherwise become invalid — min and max stay
  // coherent automatically instead of the user having to shuffle both
  // fields by hand.
  function handleMinChange(v: string) {
    setMinMembers(v);
    if (v.trim() && maxMembers.trim() && Number(v) > Number(maxMembers)) {
      setMaxMembers(v);
    }
  }

  function handleMaxChange(v: string) {
    setMaxMembers(v);
    if (v.trim() && minMembers.trim() && Number(v) < Number(minMembers)) {
      setMinMembers(v);
    }
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateRoundLimits(
        slug,
        {
          minMembers: minMembers.trim() ? Number(minMembers) : null,
          maxMembers: maxMembers.trim() ? Number(maxMembers) : null,
          maxRounds: stopMode === "maxRounds" && maxRounds.trim() ? Number(maxRounds) : null,
          endAt: stopMode === "endTime" && endAt ? new Date(endAt).toISOString() : null,
        },
        ownerToken
      );
      onSaved(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <h2 className="text-lg font-semibold">Round limits</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Optional — a headcount band for every round regardless of instrument mix, and an optional
          way to cap how long the jam runs. Leave min blank and rounds default to filling toward 4
          people from the signed-up pool; set your own min here to turn that off.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Label className="flex-col items-stretch gap-1.5 text-muted-foreground">
            Min members
            <NumberField value={minMembers} onChange={handleMinChange} min={0} placeholder="none" />
          </Label>
          <Label className="flex-col items-stretch gap-1.5 text-muted-foreground">
            Max members
            <NumberField value={maxMembers} onChange={handleMaxChange} min={0} placeholder="none" />
          </Label>
        </div>

        <p className="mt-5 text-sm font-medium">When should the jam stop?</p>
        <SegmentedControl
          className="mt-2"
          value={stopMode}
          onChange={setStopMode}
          options={[
            { value: "none", label: "No limit" },
            { value: "maxRounds", label: "Max rounds" },
            { value: "endTime", label: "End time" },
          ]}
        />

        {stopMode === "maxRounds" && (
          <Label className="mt-3 flex-col items-stretch gap-1.5 animate-in fade-in slide-in-from-top-1 duration-200">
            Stop after
            <NumberField value={maxRounds} onChange={setMaxRounds} min={1} unit="rounds" autoFocus />
          </Label>
        )}
        {stopMode === "endTime" && (
          <Label className="mt-3 animate-in fade-in slide-in-from-top-1 duration-200">
            Stop at
            <Input
              type="datetime-local"
              value={endAt}
              onChange={(e) => setEndAt(e.target.value)}
              className="w-auto"
              autoFocus
            />
          </Label>
        )}

        <p className="mt-3 text-xs text-muted-foreground">
          Starting a new round is blocked once the cap&apos;s reached (or would run past the end
          time) — it&apos;s a visual/operational stop, nothing deletes the schedule.
        </p>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <Button variant="outline" onClick={handleSave} disabled={saving} className="mt-4">
          {saving ? "Saving..." : "Save"}
        </Button>
      </CardContent>
    </Card>
  );
}
