"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { addInstrument, updateRequirements, ApiError } from "@/lib/api";
import { Instrument, RoleRequirement } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import NumberField from "@/components/NumberField";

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

  // Rather than blocking one field at the other's current value (which
  // just makes the +/- buttons stop responding right when you'd expect
  // them to keep going), changing one end of the band drags the other
  // end along if it would otherwise become invalid — min and max stay
  // coherent automatically instead of the user having to shuffle both
  // fields by hand.
  function updateRow(index: number, patch: Partial<Row>) {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const next = { ...row, ...patch };
        if ("minCount" in patch && next.minCount > next.maxCount) {
          next.maxCount = next.minCount;
        } else if ("maxCount" in patch && next.maxCount < next.minCount) {
          next.minCount = next.maxCount;
        }
        return next;
      })
    );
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
    <Card>
      <CardContent>
        <h2 className="text-lg font-semibold">Round requirements</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          For every round, how many of each instrument should be on stage? e.g. 1 drummer, 0–2
          guitarists, 1 bassist. Optional — rounds still fill (toward a 4-person default) from
          whoever&apos;s signed up, with or without any roles defined here. Set your own minimum
          under Round limits to change that default.
        </p>

        <div className="mt-4 space-y-2">
          {rows.map((row, i) => (
            <div key={row.instrument} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/60 p-2">
              <Select value={row.instrument} onValueChange={(value) => updateRow(i, { instrument: value })}>
                <SelectTrigger className="min-w-32 flex-1 capitalize">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={row.instrument} className="capitalize">
                    {row.instrument}
                  </SelectItem>
                  {availableInstruments.map((inst) => (
                    <SelectItem key={inst.id} value={inst.name} className="capitalize">
                      {inst.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Label className="gap-1.5 text-xs text-muted-foreground">
                min
                <NumberField
                  value={row.minCount.toString()}
                  onChange={(v) => updateRow(i, { minCount: Number(v) || 0 })}
                  min={0}
                  className="w-24"
                />
              </Label>
              <Label className="gap-1.5 text-xs text-muted-foreground">
                max
                <NumberField
                  value={row.maxCount.toString()}
                  onChange={(v) => updateRow(i, { maxCount: Number(v) || 0 })}
                  min={0}
                  className="w-24"
                />
              </Label>
              <Button type="button" variant="ghost" size="icon" onClick={() => removeRow(i)} aria-label="Remove role">
                <X />
              </Button>
            </div>
          ))}
          {rows.length === 0 && (
            <p className="text-sm text-muted-foreground">No roles configured yet — add one below.</p>
          )}
        </div>

        <div className="mt-4 flex items-center gap-3">
          <Button type="button" variant="outline" onClick={addRow} disabled={availableInstruments.length === 0}>
            + Add role
          </Button>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Save requirements"}
          </Button>
        </div>

        {/* Define a role for an instrument no one's picked during signup
            yet — adds it to the jam's catalog so it shows up for everyone. */}
        <div className="mt-3 flex gap-2">
          <Input
            value={newInstrument}
            onChange={(e) => setNewInstrument(e.target.value)}
            placeholder="Need a role for an instrument not listed? Add it..."
            className="flex-1"
          />
          <Button type="button" variant="outline" onClick={handleAddInstrument} disabled={addingInstrument || !newInstrument.trim()}>
            {addingInstrument ? "Adding..." : "Add instrument"}
          </Button>
        </div>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
