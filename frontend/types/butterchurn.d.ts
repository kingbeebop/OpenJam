// butterchurn / butterchurn-presets ship no TypeScript definitions. These
// loose declarations are enough for the way VisualizerCanvas uses them.
declare module "butterchurn" {
  interface ButterchurnVisualizer {
    connectAudio(node: AudioNode): void;
    disconnectAudio(node: AudioNode): void;
    setRendererSize(width: number, height: number): void;
    loadPreset(preset: object, blendTime: number): void;
    // elapsedTime overrides the real per-frame delta Butterchurn would
    // otherwise measure itself — scaling it down is how we slow the
    // preset's internal motion clock down. See VisualizerCanvas.
    render(opts?: { elapsedTime?: number }): void;
  }

  interface ButterchurnStatic {
    createVisualizer(
      audioContext: AudioContext,
      canvas: HTMLCanvasElement,
      opts: { width: number; height: number; pixelRatio?: number; textureRatio?: number }
    ): ButterchurnVisualizer;
  }

  const butterchurn: ButterchurnStatic;
  export default butterchurn;
}

declare module "butterchurn-presets" {
  // Use the named `getPresets` export, not `default` — under Turbopack's
  // CJS interop for this package's UMD bundle, `default` resolves to an
  // unrelated internal class and throws if called. `getPresets` is the
  // one that actually returns the preset map.
  export function getPresets(): Record<string, object>;
}
