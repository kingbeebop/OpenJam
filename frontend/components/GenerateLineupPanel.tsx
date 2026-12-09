"use client";

import { useState } from "react";
import { generateSchedule, createManualSchedule, ApiError } from "@/lib/api";
import { Jam, Round } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// Creating the jam normally builds its first lineup automatically, so
// this only ever shows up as a fallback — a jam that somehow went
// active with no rounds yet (e.g. requirements weren't set before
// Create was clicked). The number of rounds is optional — leave it
// blank and the server works out a sensible default.
export default function GenerateLineupPanel({
  slug,
  ownerToken,
  jam,
  onCreated,
}: {
  slug: string;
  ownerToken: string;
  jam: Jam;
  onCreated: (rounds: Round[]) => void;
}) {
  const [numRounds, setNumRounds] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const n = numRounds.trim() ? Number(numRounds) : undefined;
      const rounds = jam.autoAssign
        ? await generateSchedule(slug, n, ownerToken)
        : await createManualSchedule(slug, n, ownerToken);
      onCreated(rounds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to build the lineup");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-primary/40 bg-primary/10">
      <CardContent>
        <h2 className="text-lg font-semibold text-primary">No lineup yet</h2>
        <p className="mt-1 text-sm text-foreground/80">
          {jam.autoAssign
            ? "This usually happens automatically when the jam is created — set at least one round requirement, then build it here."
            : "This usually happens automatically when the jam is created. Build the (empty) round structure here, then assign musicians below."}
        </p>

        <Label className="mt-4 flex-col items-stretch">
          Number of rounds
          <Input
            type="number"
            min={1}
            value={numRounds}
            onChange={(e) => setNumRounds(e.target.value)}
            placeholder="Leave blank for a suggested number"
          />
        </Label>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <Button onClick={handleCreate} disabled={busy} className="mt-4">
          {busy ? "Building..." : jam.autoAssign ? "Generate lineup" : "Create lineup"}
        </Button>
      </CardContent>
    </Card>
  );
}
