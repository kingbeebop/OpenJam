import { Round } from "@/lib/types";

// The full-screen "who's up next" takeover — shown over the visualizer
// while a round is "announced" (after the control panel's "Next round",
// before "Start"), so the room gets a clear, unmissable cue before the
// music actually starts.
export default function AnnouncementOverlay({ round }: { round: Round }) {
  const slots = round.slots.filter((s) => s.musicianName);

  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-10 bg-black/90 px-8 text-center">
      <p className="text-2xl font-bold uppercase tracking-[0.3em] text-amber-400">Now taking the stage</p>
      <div className="flex flex-wrap items-center justify-center gap-6">
        {slots.length > 0 ? (
          slots.map((slot) => (
            <div key={slot.id} className="flex flex-col items-center gap-1">
              <span className="text-5xl font-extrabold text-white sm:text-6xl">{slot.musicianName}</span>
              <span className="text-xl font-semibold uppercase tracking-wide text-amber-300">{slot.instrument}</span>
            </div>
          ))
        ) : (
          <span className="text-3xl text-zinc-400">Lineup not set yet</span>
        )}
      </div>
      <p className="text-lg text-zinc-400">Round {round.roundNumber}</p>
    </div>
  );
}
