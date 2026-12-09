"use client";

import { useState } from "react";
import { updateRoundDuration, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

// Optional per-jam round timer. Purely cosmetic: it drives the
// countdown shown on Manage once a round starts, nothing ends
// automatically. Used both on the one-time setup page and on Manage for
// later edits, same as the requirements editor.
export default function RoundDurationEditor({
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
  const [enabled, setEnabled] = useState(jam.roundDurationSeconds !== null);
  const [minutes, setMinutes] = useState(jam.roundDurationSeconds ? Math.round(jam.roundDurationSeconds / 60) : 5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const updated = await updateRoundDuration(slug, enabled ? minutes * 60 : null, ownerToken);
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
        <h2 className="text-lg font-semibold">Round time limit</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Optional — shows a countdown on the manage screen once a round starts. It turns red and
          counts into negative numbers if a round runs long; it&apos;s just a visual cue, nothing
          ends automatically.
        </p>

        <Label className="mt-4">
          <Switch checked={enabled} onCheckedChange={setEnabled} />
          Set a time limit
        </Label>
        {enabled && (
          <Label className="mt-3 text-muted-foreground">
            Minutes per round
            <Input
              type="number"
              min={1}
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="w-20"
            />
          </Label>
        )}

        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}

        <Button variant="outline" onClick={handleSave} disabled={saving} className="mt-4">
          {saving ? "Saving..." : "Save"}
        </Button>
      </CardContent>
    </Card>
  );
}
