"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createJam, ApiError } from "@/lib/api";
import { setOwnerToken } from "@/lib/ownerToken";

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
          <p className="mt-3 text-zinc-400">
            Start a jam, let folks sign up with their instruments, then generate
            fair rotating lineups round after round.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-xl"
        >
          <label htmlFor="jam-name" className="block text-sm font-medium text-zinc-300">
            Jam name
          </label>
          <input
            id="jam-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Tuesday Night Jam"
            className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2.5 text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500"
            autoFocus
          />

          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}

          <button
            type="submit"
            disabled={submitting || !name.trim()}
            className="mt-5 w-full rounded-lg bg-amber-500 px-4 py-2.5 font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Setting up..." : "Continue to setup →"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-zinc-500">
          You&apos;ll get a private manage link — keep it, it&apos;s the only way
          to control this jam.
        </p>
      </div>
    </div>
  );
}
