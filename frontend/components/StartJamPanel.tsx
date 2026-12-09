"use client";

import { useState } from "react";
import { startJam, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

export default function StartJamPanel({
  slug,
  ownerToken,
  onStarted,
}: {
  slug: string;
  ownerToken: string;
  onStarted: (jam: Jam) => void;
}) {
  const [autoAssign, setAutoAssign] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const jam = await startJam(slug, autoAssign, ownerToken);
      onStarted(jam);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create jam");
    } finally {
      setStarting(false);
    }
  }

  return (
    <Card className="border-primary/40 bg-primary/10">
      <CardContent>
        <h2 className="text-lg font-semibold text-primary">Ready to create the jam?</h2>
        <p className="mt-1 text-sm text-foreground/80">
          While registration is open, people can keep signing up and you can keep tweaking round
          requirements and limits above. Creating the jam locks in the roster so far, builds the
          lineup right away (no separate step), and switches this page over to live round control.
          Choose how lineups get built:
        </p>

        <RadioGroup
          value={autoAssign ? "auto" : "manual"}
          onValueChange={(v) => setAutoAssign(v === "auto")}
          className="mt-4 gap-2"
        >
          <Label className="items-start rounded-lg border border-input bg-card/60 p-3 font-normal">
            <RadioGroupItem value="auto" className="mt-1" />
            <span>
              <span className="block font-medium text-foreground">Auto-assign each round</span>
              <span className="block text-sm text-muted-foreground">
                Generate a fair, randomized lineup from the pool with one click each round.
              </span>
            </span>
          </Label>
          <Label className="items-start rounded-lg border border-input bg-card/60 p-3 font-normal">
            <RadioGroupItem value="manual" className="mt-1" />
            <span>
              <span className="block font-medium text-foreground">Manual — pick from the pool</span>
              <span className="block text-sm text-muted-foreground">
                Build each round by hand, assigning musicians to roles yourself.
              </span>
            </span>
          </Label>
        </RadioGroup>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <Button onClick={handleStart} disabled={starting} className="mt-4">
          {starting ? "Creating..." : "Create the jam"}
        </Button>
      </CardContent>
    </Card>
  );
}
