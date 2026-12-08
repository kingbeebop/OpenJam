import { Round } from "@/lib/types";

// Shown over the visualizer whenever nothing is current — before the
// first round starts, and in the gap between Manage's "End Round" and
// the next "Start Round." Fades in/out (see the wrapping div in
// VisualizerPage) rather than snapping, so the transition reads as
// "the show paused for a second," not a glitch.
export default function NextUpScreen({ round }: { round: Round | null }) {
  const slots = round?.slots.filter((s) => s.musicianName) ?? [];

  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-10 bg-black px-8 text-center">
      <p className="text-2xl font-bold uppercase tracking-[0.3em] text-amber-400">Next Up</p>
      <div className="flex flex-wrap items-center justify-center gap-6">
        {slots.length > 0 ? (
          slots.map((slot) => (
            <div key={slot.id} className="flex flex-col items-center gap-1">
              <span className="text-5xl font-extrabold text-white sm:text-6xl">{slot.musicianName}</span>
              <span className="text-xl font-semibold uppercase tracking-wide text-amber-300">{slot.instrument}</span>
            </div>
          ))
        ) : round ? (
          <span className="text-3xl text-zinc-400">Lineup not set yet</span>
        ) : (
          <span className="text-3xl text-zinc-400">Waiting for the next round...</span>
        )}
      </div>
      {round && <p className="text-lg text-zinc-400">Round {round.roundNumber}</p>}
    </div>
  );
}
