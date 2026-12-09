"use client";

import { useState } from "react";
import { startJam, ApiError } from "@/lib/api";
import { Jam } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import SegmentedControl from "@/components/SegmentedControl";

type Mode = "auto" | "manual";

const DESCRIPTIONS: Record<Mode, string> = {
  auto: "Generate a fair, randomized lineup from the pool with one click each round.",
  manual: "Build each round by hand, assigning musicians to roles yourself.",
};

export default function StartJamPanel({
  slug,
  ownerToken,
  onStarted,
}: {
  slug: string;
  ownerToken: string;
  onStarted: (jam: Jam) => void;
}) {
  const [mode, setMode] = useState<Mode>("auto");
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const jam = await startJam(slug, mode === "auto", ownerToken);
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
        </p>

        <SegmentedControl
          className="mt-4"
          value={mode}
          onChange={setMode}
          options={[
            { value: "auto", label: "Auto-assign" },
            { value: "manual", label: "Manual" },
          ]}
        />
        <p key={mode} className="mt-2 animate-in fade-in text-sm text-muted-foreground duration-200">
          {DESCRIPTIONS[mode]}
        </p>

        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

        <Button onClick={handleStart} disabled={starting} className="mt-4">
          {starting ? "Creating..." : "Create the jam"}
        </Button>
      </CardContent>
    </Card>
  );
}
