let audioCtx: AudioContext | null = null;
let noiseBufferCache: AudioBuffer | null = null;
let heartbeatReverbSend: GainNode | null = null;

type SampleKey = 'hb1' | 'hb2' | 'hb3' | 'hb4' | 'ambient';
const decodedSamples: Partial<Record<SampleKey, AudioBuffer>> = {};
let preloadPromise: Promise<void> | null = null;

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

async function fetchAndDecode(ctx: AudioContext, urls: string[]): Promise<AudioBuffer | null> {
  for (const url of urls) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const arr = await resp.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      // Try next fallback URL
    }
  }
  return null;
}

/**
 * Extracts the steady-energy middle section of the Beacon ambient sample (1.0s..4.0s)
 * and equal-power crossfades the overlap so looping is 100% seamless with zero volume dips or clicks.
 */
function buildSeamlessAmbientLoopBuffer(ctx: AudioContext, srcBuf: AudioBuffer): AudioBuffer {
  const sr = srcBuf.sampleRate;
  const startSample = Math.min(Math.floor(sr * 0.95), Math.floor(srcBuf.length * 0.16));
  const endSample = Math.min(srcBuf.length, Math.floor(sr * 4.05));
  const segmentLen = endSample - startSample;
  const xfadeLen = Math.floor(sr * 0.95);

  if (segmentLen <= xfadeLen * 2) {
    return srcBuf;
  }

  const loopLen = segmentLen - xfadeLen;
  const outBuf = ctx.createBuffer(srcBuf.numberOfChannels, loopLen, sr);

  for (let ch = 0; ch < srcBuf.numberOfChannels; ch++) {
    const src = srcBuf.getChannelData(ch);
    const dst = outBuf.getChannelData(ch);

    for (let i = 0; i < loopLen; i++) {
      if (i < xfadeLen) {
        const t = i / xfadeLen;
        const fadeIn = Math.sin((t * Math.PI) / 2);
        const fadeOut = Math.cos((t * Math.PI) / 2);
        const headSample = src[startSample + i];
        const tailSample = src[startSample + loopLen + i];
        dst[i] = tailSample * fadeOut + headSample * fadeIn;
      } else {
        dst[i] = src[startSample + i];
      }
    }
  }

  return outBuf;
}

/**
 * Preloads and decodes all 4 real Warden heartbeat & Beacon ambient audio files
 * so holding the Super-Concentration key triggers instantaneously.
 */
export function preloadSuperFocusAudio(): Promise<void> {
  if (preloadPromise) return preloadPromise;
  const ctx = getAudioContext();
  if (!ctx) return Promise.resolve();

  preloadPromise = Promise.all([
    fetchAndDecode(ctx, ['/sounds/Warden_heartbeat1.mp3']).then((buf) => {
      if (buf) decodedSamples.hb1 = buf;
    }),
    fetchAndDecode(ctx, ['/sounds/Warden_heartbeat2.mp3']).then((buf) => {
      if (buf) decodedSamples.hb2 = buf;
    }),
    fetchAndDecode(ctx, ['/sounds/Warden_heartbeat3.mp3']).then((buf) => {
      if (buf) decodedSamples.hb3 = buf;
    }),
    fetchAndDecode(ctx, ['/sounds/Warden_heartbeat4.mp3']).then((buf) => {
      if (buf) decodedSamples.hb4 = buf;
    }),
    fetchAndDecode(ctx, ['/sounds/ambient.ogg', '/sounds/ambient.mp3']).then((buf) => {
      if (buf) decodedSamples.ambient = buildSeamlessAmbientLoopBuffer(ctx, buf);
    }),
  ]).then(() => {});

  return preloadPromise;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBufferCache && noiseBufferCache.sampleRate === ctx.sampleRate) {
    return noiseBufferCache;
  }
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBufferCache = buffer;
  return buffer;
}

/**
 * Synthesizes a subtle Sculk Sensor click/chime panned toward deltaYaw.
 * Matches OpenAL AL_PITCH behavior: lower pitch (e.g. 0.5) lowers frequency AND slows playback proportionally.
 */
export function playSculkSensorSound(deltaYaw: number, volume = 0.18, pitch = 1.0): void {
  const ctx = getAudioContext();
  if (!ctx || volume <= 0) return;

  const now = ctx.currentTime;
  const clampedVol = Math.max(0, Math.min(0.5, volume));
  const clampedPitch = Math.max(0.25, Math.min(2.0, pitch));
  const timeScale = 1 / clampedPitch;
  const panValue = Math.max(-1, Math.min(1, Math.sin((deltaYaw * Math.PI) / 180)));

  const panner = ctx.createStereoPanner();
  panner.pan.setValueAtTime(panValue, now);
  panner.connect(ctx.destination);

  const baseFreqs = [1180, 1640];
  baseFreqs.forEach((baseFreq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const freq = baseFreq * clampedPitch;
    const start = now + idx * 0.055 * timeScale;
    const rampDur = 0.16 * timeScale;
    const stopDur = 0.19 * timeScale;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, start + rampDur);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(clampedVol * (idx === 0 ? 0.85 : 0.65), start + 0.012 * timeScale);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + stopDur);

    osc.connect(gain);
    gain.connect(panner);
    osc.start(start);
    osc.stop(start + stopDur + 0.02);
  });
}

/**
 * Perceptual ~10% loudness for the slowed (0.5 pitch) Super-Concentration Sculk cue.
 */
export function playSuperFocusSculkEcho(deltaYaw: number): void {
  playSculkSensorSound(deltaYaw, 0.035, 0.5);
}

function getHeartbeatReverbSend(ctx: AudioContext): GainNode {
  if (heartbeatReverbSend && heartbeatReverbSend.context === ctx) {
    return heartbeatReverbSend;
  }

  const durationSec = 1.65;
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    let lpState = 0;
    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const attack = Math.min(1, i / (ctx.sampleRate * 0.02));
      const decay = Math.pow(1 - progress, 2.6);
      const white = Math.random() * 2 - 1;
      lpState = lpState * 0.8 + white * 0.2;
      channelData[i] = lpState * attack * decay;
    }
  }

  const send = ctx.createGain();
  send.gain.setValueAtTime(0.68, ctx.currentTime);

  const convolver = ctx.createConvolver();
  convolver.buffer = impulse;

  const dampFilter = ctx.createBiquadFilter();
  dampFilter.type = 'lowpass';
  dampFilter.frequency.setValueAtTime(560, ctx.currentTime);

  const wetOut = ctx.createGain();
  wetOut.gain.setValueAtTime(0.9, ctx.currentTime);

  send.connect(convolver);
  convolver.connect(dampFilter);
  dampFilter.connect(wetOut);
  wetOut.connect(ctx.destination);

  heartbeatReverbSend = send;
  return send;
}

interface HeartbeatVariant {
  key: 'hb1' | 'hb2' | 'hb3' | 'hb4';
  playbackRate: number;
  gainScale: number;
}

// All 4 real Warden heartbeat files (slowed down + cavern reverb, randomized without consecutive repeats)
const HEARTBEAT_VARIANTS: HeartbeatVariant[] = [
  { key: 'hb1', playbackRate: 0.62, gainScale: 1.0 },
  { key: 'hb2', playbackRate: 0.64, gainScale: 0.98 },
  { key: 'hb3', playbackRate: 0.61, gainScale: 1.02 },
  { key: 'hb4', playbackRate: 0.60, gainScale: 1.0 },
];

let lastHeartbeatVariantIdx = -1;
let activeHeartbeatFadeBus: GainNode | null = null;

function pickNextHeartbeatVariant(): HeartbeatVariant {
  let idx = Math.floor(Math.random() * HEARTBEAT_VARIANTS.length);
  if (idx === lastHeartbeatVariantIdx) {
    idx = (idx + 1 + Math.floor(Math.random() * (HEARTBEAT_VARIANTS.length - 1))) % HEARTBEAT_VARIANTS.length;
  }
  lastHeartbeatVariantIdx = idx;
  return HEARTBEAT_VARIANTS[idx];
}

function playSynthHeartbeatFallback(ctx: AudioContext, targetDry: GainNode, reverbSend: GainNode, volume: number): void {
  const now = ctx.currentTime;
  const noiseBuf = getNoiseBuffer(ctx);
  const beats = [
    { offset: 0, startFreq: 94, endFreq: 40, tapFreq: 185, amp: volume },
    { offset: 0.34, startFreq: 108, endFreq: 46, tapFreq: 220, amp: volume * 0.74 },
  ];

  for (const beat of beats) {
    const t0 = now + beat.offset;
    const bodyOsc = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(beat.startFreq, t0);
    bodyOsc.frequency.exponentialRampToValueAtTime(beat.endFreq, t0 + 0.15);

    bodyGain.gain.setValueAtTime(0.0001, t0);
    bodyGain.gain.linearRampToValueAtTime(beat.amp, t0 + 0.014);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.18);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(targetDry);
    bodyGain.connect(reverbSend);
    bodyOsc.start(t0);
    bodyOsc.stop(t0 + 0.2);

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(beat.tapFreq, t0);
    filter.Q.setValueAtTime(2.4, t0);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, t0);
    noiseGain.gain.linearRampToValueAtTime(beat.amp * 0.34, t0 + 0.006);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.07);

    noiseSrc.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(targetDry);
    noiseGain.connect(reverbSend);
    noiseSrc.start(t0);
    noiseSrc.stop(t0 + 0.08);
  }
}

/**
 * Plays one of 4 randomized Warden heartbeat variations with deep cavern reverb.
 */
export function playBlockHeartbeatPulse(volume = 0.42): void {
  const ctx = getAudioContext();
  if (!ctx || volume <= 0) return;

  const now = ctx.currentTime;
  const reverbSend = getHeartbeatReverbSend(ctx);

  if (!activeHeartbeatFadeBus || activeHeartbeatFadeBus.context !== ctx) {
    activeHeartbeatFadeBus = ctx.createGain();
    activeHeartbeatFadeBus.gain.setValueAtTime(1.0, now);
    activeHeartbeatFadeBus.connect(ctx.destination);
  } else {
    activeHeartbeatFadeBus.gain.cancelScheduledValues(now);
    activeHeartbeatFadeBus.gain.setValueAtTime(1.0, now);
  }

  const variant = pickNextHeartbeatVariant();
  const sampleBuf =
    decodedSamples[variant.key] ??
    decodedSamples.hb1 ??
    decodedSamples.hb2 ??
    decodedSamples.hb3 ??
    decodedSamples.hb4 ??
    null;

  if (!sampleBuf) {
    playSynthHeartbeatFallback(ctx, activeHeartbeatFadeBus, reverbSend, 0.18);
    return;
  }

  const src = ctx.createBufferSource();
  src.buffer = sampleBuf;
  src.playbackRate.setValueAtTime(variant.playbackRate, now);

  const sampleGain = ctx.createGain();
  sampleGain.gain.setValueAtTime(volume * variant.gainScale, now);

  const dryBus = ctx.createGain();
  dryBus.gain.setValueAtTime(0.76, now);

  src.connect(sampleGain);
  sampleGain.connect(dryBus);
  dryBus.connect(activeHeartbeatFadeBus);
  sampleGain.connect(reverbSend);

  src.start(now);
}

interface ActiveSampleAmbient {
  kind: 'sample';
  source: AudioBufferSourceNode;
  masterGain: GainNode;
}

interface ActiveSynthAmbient {
  kind: 'synth';
  primaryOsc: OscillatorNode;
  shimmerOsc: OscillatorNode;
  lfoOsc: OscillatorNode;
  masterGain: GainNode;
}

type ActiveAmbientNodes = ActiveSampleAmbient | ActiveSynthAmbient;

let activeAmbientNodes: ActiveAmbientNodes | null = null;
let heartbeatTimerId: number | null = null;
let isFocusAudioRunning = false;
let currentFocusOptions = {
  sculkEnabled: true,
  heartbeatEnabled: true,
};

function stopAtmosphereTone(fadeSec = 0.28): void {
  if (!activeAmbientNodes) return;
  const nodes = activeAmbientNodes;
  activeAmbientNodes = null;

  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  try {
    nodes.masterGain.gain.cancelScheduledValues(now);
    nodes.masterGain.gain.setValueAtTime(Math.max(0.0001, nodes.masterGain.gain.value), now);
    nodes.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec);
    if (nodes.kind === 'sample') {
      nodes.source.stop(now + fadeSec + 0.04);
    } else {
      nodes.primaryOsc.stop(now + fadeSec + 0.04);
      nodes.shimmerOsc.stop(now + fadeSec + 0.04);
      nodes.lfoOsc.stop(now + fadeSec + 0.04);
    }
  } catch {
    // Ignore already stopped sources
  }
}

function startAtmosphereTone(): void {
  if (activeAmbientNodes) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const ambientBuf = decodedSamples.ambient;

  if (ambientBuf) {
    // Real Minecraft Beacon ambient loop pitched slightly up as a quiet concentration aura
    const source = ctx.createBufferSource();
    source.buffer = ambientBuf;
    source.loop = true;
    source.playbackRate.setValueAtTime(1.38, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    // Steady plateau of ambient.ogg smoothed to a continuous ~3% concentration aura
    masterGain.gain.linearRampToValueAtTime(0.12, now + 0.35);

    source.connect(masterGain);
    masterGain.connect(ctx.destination);
    source.start(now);

    activeAmbientNodes = {
      kind: 'sample',
      source,
      masterGain,
    };
    return;
  }

  // Fallback whisper-quiet focus tone only while real ambient buffer is still decoding
  const primaryOsc = ctx.createOscillator();
  primaryOsc.type = 'sine';
  primaryOsc.frequency.setValueAtTime(1560, now);

  const primarySubGain = ctx.createGain();
  primarySubGain.gain.setValueAtTime(0.0018, now);

  const shimmerOsc = ctx.createOscillator();
  shimmerOsc.type = 'sine';
  shimmerOsc.frequency.setValueAtTime(780, now);

  const shimmerSubGain = ctx.createGain();
  shimmerSubGain.gain.setValueAtTime(0.0011, now);

  const masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.0001, now);
  masterGain.gain.linearRampToValueAtTime(1.0, now + 0.3);

  const lfoOsc = ctx.createOscillator();
  lfoOsc.type = 'sine';
  lfoOsc.frequency.setValueAtTime(0.45, now);
  const lfoDepth = ctx.createGain();
  lfoDepth.gain.setValueAtTime(0.00035, now);
  lfoOsc.connect(lfoDepth);
  lfoDepth.connect(primarySubGain.gain);

  primaryOsc.connect(primarySubGain);
  shimmerOsc.connect(shimmerSubGain);
  primarySubGain.connect(masterGain);
  shimmerSubGain.connect(masterGain);
  masterGain.connect(ctx.destination);

  primaryOsc.start(now);
  shimmerOsc.start(now);
  lfoOsc.start(now);

  activeAmbientNodes = {
    kind: 'synth',
    primaryOsc,
    shimmerOsc,
    lfoOsc,
    masterGain,
  };
}

function stopHeartbeatLoop(): void {
  if (heartbeatTimerId !== null) {
    window.clearInterval(heartbeatTimerId);
    heartbeatTimerId = null;
  }
  const ctx = getAudioContext();
  if (ctx && activeHeartbeatFadeBus) {
    const now = ctx.currentTime;
    try {
      activeHeartbeatFadeBus.gain.cancelScheduledValues(now);
      activeHeartbeatFadeBus.gain.setValueAtTime(activeHeartbeatFadeBus.gain.value, now);
      activeHeartbeatFadeBus.gain.linearRampToValueAtTime(0.0001, now + 0.26);
    } catch {
      // Ignore
    }
  }
}

function startHeartbeatLoop(): void {
  if (heartbeatTimerId !== null || typeof window === 'undefined') return;
  playBlockHeartbeatPulse(0.42);
  heartbeatTimerId = window.setInterval(() => {
    if (isFocusAudioRunning && currentFocusOptions.heartbeatEnabled) {
      playBlockHeartbeatPulse(0.42);
    }
  }, 2150);
}

/**
 * Controls the three Super-Concentration preview audio layers:
 * 1) Additional quiet (~10% perceived) Sculk Sensor ping pitched down 2x (pitch = 0.5)
 * 2) Real Minecraft Beacon ambient loop (quiet concentration aura)
 * 3) Optional slowed Warden heartbeat (4 randomized variations + cavern reverb)
 */
export function setSuperFocusAudioActive(
  active: boolean,
  options: { sculkEnabled: boolean; heartbeatEnabled: boolean },
): void {
  currentFocusOptions = { ...options };

  if (!active) {
    isFocusAudioRunning = false;
    stopHeartbeatLoop();
    stopAtmosphereTone(0.28);
    return;
  }

  const wasRunning = isFocusAudioRunning;
  isFocusAudioRunning = true;

  if (!wasRunning && options.sculkEnabled) {
    playSuperFocusSculkEcho(0);
  }

  if (options.sculkEnabled) {
    startAtmosphereTone();
  } else {
    stopAtmosphereTone(0.18);
  }

  if (options.heartbeatEnabled) {
    startHeartbeatLoop();
  } else {
    stopHeartbeatLoop();
  }

  // Ensure real decoded buffers swap in seamlessly if preload finishes mid-hold
  if (
    !decodedSamples.ambient ||
    !decodedSamples.hb1 ||
    !decodedSamples.hb2 ||
    !decodedSamples.hb3 ||
    !decodedSamples.hb4
  ) {
    preloadSuperFocusAudio().then(() => {
      if (!isFocusAudioRunning) return;
      if (currentFocusOptions.sculkEnabled && activeAmbientNodes?.kind === 'synth' && decodedSamples.ambient) {
        stopAtmosphereTone(0.15);
        startAtmosphereTone();
      }
    });
  }
}
