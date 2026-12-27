import type { GiftSoundType } from './types';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.03);
}

export function playGiftSound(soundType: GiftSoundType) {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    if (soundType === 'chime') {
      playTone(ctx, 523.25, 0, 0.35, 'sine', 0.08);
      playTone(ctx, 659.25, 0.1, 0.35, 'sine', 0.07);
      playTone(ctx, 783.99, 0.2, 0.5, 'sine', 0.08);
    } else if (soundType === 'sparkle') {
      [880, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
        playTone(ctx, f, i * 0.06, 0.28, 'triangle', 0.06)
      );
    } else if (soundType === 'fanfare') {
      playTone(ctx, 392, 0, 0.22, 'triangle', 0.09);
      playTone(ctx, 523.25, 0.14, 0.22, 'triangle', 0.09);
      playTone(ctx, 659.25, 0.28, 0.45, 'triangle', 0.1);
      playTone(ctx, 783.99, 0.42, 0.55, 'sine', 0.09);
    } else if (soundType === 'rev') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(95, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(280, ctx.currentTime + 0.55);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.9);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.95);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 1.0);
    } else {
      playTone(ctx, 261.63, 0, 0.65, 'triangle', 0.08);
      playTone(ctx, 329.63, 0.08, 0.65, 'triangle', 0.08);
      playTone(ctx, 392.0, 0.16, 0.75, 'sine', 0.09);
      playTone(ctx, 523.25, 0.3, 0.9, 'sine', 0.1);
    }
  } catch {
    // Audio playback blocked by browser autoplay policy
  }
}

export function playMessagePop() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 620, 0, 0.08, 'sine', 0.05);
    playTone(ctx, 880, 0.04, 0.12, 'sine', 0.04);
  } catch {
    // Ignore audio errors
  }
}

export function playRingTone() {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    playTone(ctx, 440, 0, 0.4, 'sine', 0.07);
    playTone(ctx, 554.37, 0, 0.4, 'sine', 0.05);
    playTone(ctx, 440, 0.55, 0.4, 'sine', 0.07);
    playTone(ctx, 554.37, 0.55, 0.4, 'sine', 0.05);
  } catch {
    // Ignore audio errors
  }
}
