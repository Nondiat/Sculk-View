let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Synthesizes a subtle Sculk Sensor click/chime panned toward the sound's horizontal direction (deltaYaw)
 * at low volume (default ~0.18 = 18%, matching the 15-20% target).
 */
export function playSculkSensorSound(deltaYaw: number, volume = 0.18): void {
  const ctx = getAudioContext();
  if (!ctx || volume <= 0) return;

  const now = ctx.currentTime;
  const clampedVol = Math.max(0, Math.min(0.5, volume));
  const panValue = Math.max(-1, Math.min(1, Math.sin((deltaYaw * Math.PI) / 180)));

  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(panValue, now);
  panner.connect(ctx.destination);

  // Two-tone crystalline sculk sensor pulse
  const freqs = [1180, 1640];
  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = now + idx * 0.055;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + 0.16);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(clampedVol * (idx === 0 ? 0.85 : 0.65), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);

    osc.connect(gain);
    gain.connect(panner);
    osc.start(start);
    osc.stop(start + 0.21);
  });
}
