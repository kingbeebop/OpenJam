"use client";

import { useEffect, useRef, useState } from "react";

// Slow, gentle preset cycling with a long crossfade reads as "smooth";
// fast switches with short blends are what make this feel twitchy.
const PRESET_CYCLE_MS = 60_000;
const PRESET_BLEND_SECONDS = 5.5;
// Fraction of real time that Butterchurn's internal preset clock advances
// by — the main "chiller vibe" knob. 1.0 = real-time (fast, default
// MilkDrop pace); lower values slow all the continuous zoom/rotation/warp
// motion proportionally, independent of the audio processing below.
const MOTION_SPEED_FACTOR = 0.22;

// The stock preset pack is a general MilkDrop "greatest hits" collection
// and a good chunk of it is deliberately hyperactive (strobing, rapid
// spins, screen-shake) — great for a rave, not for "pleasant background
// visuals at a jam." Skip presets whose names flag them as the intense
// ones; this is a blunt heuristic, not a guarantee, but it meaningfully
// shifts the odds toward calmer picks.
const INTENSE_NAME_HINTS = [
  "speed",
  "extreme",
  "fast",
  "strobe",
  "flash",
  "rave",
  "chaos",
  "attack",
  "explosion",
  "nightmare",
  "fire",
  "acid",
  "shake",
  "demo version",
  // Fractal/zoom/spiral-style presets tend to have a continuous, dramatic
  // camera zoom baked into the preset itself, which the global motion
  // slowdown above only partially tames.
  "spiral",
  "fractal",
  "vortex",
  "tokamak",
  "wormhole",
  "mandelbox",
  "hurricane",
  "nova",
];

function calmPresetKeys(allKeys: string[]): string[] {
  const calm = allKeys.filter(
    (key) => !INTENSE_NAME_HINTS.some((hint) => key.toLowerCase().includes(hint))
  );
  // Don't let an overly aggressive filter leave the pool too small.
  return calm.length >= allKeys.length / 2 ? calm : allKeys;
}

// `active` toggles whether the render loop actually draws — used to
// "turn off" the visualization between rounds without tearing down the
// mic/audio graph (which would mean re-prompting for permission every
// time). While inactive the canvas just holds its last frame; the
// NEXT UP screen covers it, so nothing shows through either way.
export default function VisualizerCanvas({ active = true }: { active?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"idle" | "running" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (status !== "running") return;

    let rafId = 0;
    let presetTimer: ReturnType<typeof setInterval> | undefined;
    let audioContext: AudioContext | undefined;
    let stream: MediaStream | undefined;
    let cancelled = false;

    async function start() {
      try {
        const [butterchurnModule, presetsModule] = await Promise.all([
          import("butterchurn"),
          import("butterchurn-presets"),
        ]);
        const butterchurn = butterchurnModule.default;
        // Note: presetsModule.default is NOT the getPresets factory here —
        // under Turbopack's CJS interop for this particular UMD bundle it
        // resolves to an unrelated internal class and throws "Cannot call
        // a class as a function" if invoked. The named `getPresets` export
        // is the one that actually works.
        const presets = presetsModule.getPresets();

        // Echo cancellation / noise suppression / AGC are tuned for voice
        // calls and tend to pump and distort music — leave the signal raw
        // and smooth it ourselves below instead.
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        });
        if (cancelled) return;

        const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioContext = new AudioContextCtor();
        const sourceNode = audioContext.createMediaStreamSource(stream);

        // A compressor smooths out sudden peaks (claps, feedback, a loud
        // snare hit) from a raw room mic, which is what makes the
        // visualizer feel "touchy" — without it, every transient slams the
        // reactive effects. A slow-ish attack/release tracks the music's
        // actual envelope rather than every incidental spike.
        const compressor = audioContext.createDynamicsCompressor();
        compressor.threshold.value = -32;
        compressor.knee.value = 20;
        compressor.ratio.value = 14;
        compressor.attack.value = 0.03;
        compressor.release.value = 0.5;

        // Most presets' *audio-reactive* pulsing scales with the level
        // Butterchurn reads — turning the overall level down (not just the
        // peaks) calms that part down too, on top of the time-scaling below.
        const gain = audioContext.createGain();
        gain.gain.value = 0.4;

        sourceNode.connect(compressor);
        compressor.connect(gain);

        const canvas = canvasRef.current;
        if (!canvas) return;
        const width = canvas.clientWidth || window.innerWidth;
        const height = canvas.clientHeight || window.innerHeight;
        canvas.width = width;
        canvas.height = height;

        const visualizer = butterchurn.createVisualizer(audioContext, canvas, {
          width,
          height,
          pixelRatio: window.devicePixelRatio || 1,
          textureRatio: 1,
        });
        visualizer.connectAudio(gain);

        const presetKeys = calmPresetKeys(Object.keys(presets));
        let presetIndex = Math.floor(Math.random() * presetKeys.length);
        visualizer.loadPreset(presets[presetKeys[presetIndex]], 0);

        presetTimer = setInterval(() => {
          presetIndex = (presetIndex + 1) % presetKeys.length;
          visualizer.loadPreset(presets[presetKeys[presetIndex]], PRESET_BLEND_SECONDS);
        }, PRESET_CYCLE_MS);

        // Butterchurn's own preset-time clock — the thing that actually
        // drives most of a preset's continuous zoom/rotation/warp — isn't
        // audio-reactive at all; it just advances with real elapsed time.
        // render() accepts an explicit elapsedTime override, so we scale
        // down the real per-frame delta before handing it over: Butterchurn
        // thinks less time has passed than actually has, and every
        // time-driven motion slows down to match.
        let lastFrameAt: number | null = null;
        const renderLoop = (now: number) => {
          if (!activeRef.current) {
            // Don't accumulate a huge fake delta for whenever we resume.
            lastFrameAt = null;
          } else if (lastFrameAt === null) {
            visualizer.render();
            lastFrameAt = now;
          } else {
            const realDelta = Math.min((now - lastFrameAt) / 1000, 1 / 15);
            visualizer.render({ elapsedTime: realDelta * MOTION_SPEED_FACTOR });
            lastFrameAt = now;
          }
          rafId = requestAnimationFrame(renderLoop);
        };
        rafId = requestAnimationFrame(renderLoop);

        const handleResize = () => {
          if (!canvas) return;
          const w = canvas.clientWidth || window.innerWidth;
          const h = canvas.clientHeight || window.innerHeight;
          canvas.width = w;
          canvas.height = h;
          visualizer.setRendererSize(w, h);
        };
        window.addEventListener("resize", handleResize);

        return () => window.removeEventListener("resize", handleResize);
      } catch (err) {
        console.error("visualizer start failed", err);
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not access the microphone");
          setStatus("error");
        }
      }
    }

    let removeResize: (() => void) | undefined;
    start().then((cleanup) => {
      removeResize = cleanup;
    });

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (presetTimer) clearInterval(presetTimer);
      removeResize?.();
      stream?.getTracks().forEach((t) => t.stop());
      audioContext?.close();
    };
  }, [status]);

  return (
    <div className="absolute inset-0 bg-black">
      <canvas ref={canvasRef} className="h-full w-full" />

      {status !== "running" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/80">
          <p className="text-zinc-400">
            {status === "error"
              ? error ?? "Could not start the visualizer."
              : "This page listens to the room's microphone to drive the visuals."}
          </p>
          <button
            onClick={() => setStatus("running")}
            className="rounded-lg bg-amber-500 px-5 py-2.5 font-semibold text-zinc-950 hover:bg-amber-400"
          >
            {status === "error" ? "Try again" : "Enable microphone & start"}
          </button>
        </div>
      )}
    </div>
  );
}
