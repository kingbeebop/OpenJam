"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createJam, ApiError } from "@/lib/api";
import { setOwnerToken } from "@/lib/ownerToken";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function Home() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setSubmitting(true);
    setError(null);
    try {
      const { jam, ownerToken } = await createJam(name.trim());
      setOwnerToken(jam.slug, ownerToken);
      router.push(`/jam/${jam.slug}/setup?token=${ownerToken}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center px-6">
      <div className="w-full max-w-md">
        <div className="mb-10 text-center">
          <h1 className="text-4xl font-bold tracking-tight">🎸 Open Jam</h1>
          <p className="mt-3 text-muted-foreground">
            Start a jam, let folks sign up with their instruments, then generate
            fair rotating lineups round after round.
          </p>
        </div>

        <Card>
          <CardContent>
            <form onSubmit={handleSubmit}>
              <Label htmlFor="jam-name">Jam name</Label>
              <Input
                id="jam-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tuesday Night Jam"
                className="mt-2 h-11"
                autoFocus
              />

              {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

              <Button type="submit" disabled={submitting || !name.trim()} className="mt-5 w-full" size="lg">
                {submitting ? "Setting up..." : "Continue to setup →"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <p className="mt-6 text-center text-sm text-muted-foreground">
          You&apos;ll get a private manage link — keep it, it&apos;s the only way
          to control this jam.
        </p>
      </div>
    </div>
  );
}
