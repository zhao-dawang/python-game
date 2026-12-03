/** Lightweight Web Audio API 8-bit chiptune synthesizer (zero external audio files). */

export type SfxKind = "move" | "collect" | "repair" | "error" | "win";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = "square",
  gainValue = 0.045
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(gainValue, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration
  );
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.01);
}

export function playSfx(kind: SfxKind, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  switch (kind) {
    case "move":
      playTone(ctx, 290, 0, 0.05, "triangle", 0.035);
      break;
    case "collect":
      playTone(ctx, 523.25, 0, 0.07, "square", 0.04);
      playTone(ctx, 783.99, 0.06, 0.1, "square", 0.04);
      break;
    case "repair":
      playTone(ctx, 440, 0, 0.06, "square", 0.04);
      playTone(ctx, 659.25, 0.05, 0.06, "square", 0.04);
      playTone(ctx, 880, 0.1, 0.11, "square", 0.04);
      break;
    case "error":
      playTone(ctx, 190, 0, 0.12, "sawtooth", 0.05);
      playTone(ctx, 140, 0.1, 0.15, "sawtooth", 0.05);
      break;
    case "win":
      playTone(ctx, 523.25, 0, 0.08, "square", 0.045);
      playTone(ctx, 659.25, 0.08, 0.08, "square", 0.045);
      playTone(ctx, 783.99, 0.16, 0.08, "square", 0.045);
      playTone(ctx, 1046.5, 0.24, 0.22, "square", 0.05);
      break;
  }
}
