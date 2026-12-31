'use client';

/**
 * Studio-style Web Audio API Ceremony Sound Engine for VoteMaster.
 * Zero external MP3 dependencies (works offline & avoids CORS/CDN failures),
 * with iOS Safari / Android Chrome gesture unlocking and clean phase cancellation.
 */

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let noiseBuffer: AudioBuffer | null = null;
let isMuted = false;
const scheduledTimers: number[] = [];

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext || w.webkitAudioContext || null;
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = getAudioContextCtor();
    if (!Ctor) return null;
    audioCtx = new Ctor();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = isMuted ? 0 : 0.85;
    masterGain.connect(audioCtx.destination);
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Pink-ish noise for warmer applause, snares, and cymbals
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.1848) * 0.14));
  }
  noiseBuffer = buffer;
  return buffer;
}

/**
 * Unlocks Web Audio on iOS Safari / Android Chrome during any user gesture.
 */
export function unlockAudio(): boolean {
  const ctx = ensureContext();
  if (!ctx) return false;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  try {
    // 1-sample silent buffer unlocks iOS WebKit audio session reliably
    const silent = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    // Ignore unlock race errors
  }
  return ctx.state === 'running';
}

export function isAudioUnlocked(): boolean {
  return Boolean(audioCtx && audioCtx.state === 'running');
}

export function getAudioMuted(): boolean {
  return isMuted;
}

export function setAudioMuted(muted: boolean): void {
  isMuted = muted;
  if (audioCtx && masterGain) {
    const now = audioCtx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(muted ? 0 : 0.85, now, 0.03);
  }
}

export function clearScheduledSounds(): void {
  while (scheduledTimers.length > 0) {
    const id = scheduledTimers.pop();
    if (id !== undefined) {
      window.clearTimeout(id);
    }
  }
}

function scheduleTimer(fn: () => void, ms: number): void {
  const id = window.setTimeout(fn, ms);
  scheduledTimers.push(id);
}

// =============================================================================
// Low-level Synth Voices
// =============================================================================

function playBrassNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  duration: number,
  volume = 0.22
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(freq * 1.4, startTime);
  filter.frequency.exponentialRampToValueAtTime(
    Math.min(7200, freq * 6.5),
    startTime + Math.min(0.14, duration * 0.35)
  );
  filter.frequency.exponentialRampToValueAtTime(
    freq * 2.2,
    startTime + duration
  );

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.04);
  env.gain.setValueAtTime(volume * 0.86, startTime + Math.max(0.06, duration - 0.14));
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.18);

  filter.connect(env);
  env.connect(dest);

  // Dual detuned sawtooth + warm triangle sub-layer for rich brass timbre
  const detunes = [-7, 7];
  for (const detune of detunes) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime(detune, startTime);
    osc.connect(filter);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.22);
  }

  const body = ctx.createOscillator();
  body.type = 'triangle';
  body.frequency.setValueAtTime(freq * 0.5, startTime);
  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(0.35, startTime);
  body.connect(bodyGain);
  bodyGain.connect(filter);
  body.start(startTime);
  body.stop(startTime + duration + 0.22);
}

function playBellChime(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startTime: number,
  duration = 0.9,
  volume = 0.16
): void {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const env = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);

  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2, startTime);

  const overGain = ctx.createGain();
  overGain.gain.setValueAtTime(0.28, startTime);

  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(env);
  overtone.connect(overGain);
  overGain.connect(env);
  env.connect(dest);

  osc.start(startTime);
  overtone.start(startTime);
  osc.stop(startTime + duration + 0.05);
  overtone.stop(startTime + duration + 0.05);
}

function playSubImpact(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  startFreq = 125,
  endFreq = 36,
  duration = 0.55,
  volume = 0.48
): void {
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(startFreq, startTime);
  osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);

  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(env);
  env.connect(dest);
  osc.start(startTime);
  osc.stop(startTime + duration + 0.05);
}

function playSnareHit(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  volume = 0.18
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(2200, startTime);
  filter.Q.setValueAtTime(0.9, startTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.11);

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);
  src.start(startTime, Math.random() * 1.2, 0.14);
}

function playCymbalCrash(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  duration = 1.9,
  volume = 0.28
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(4800, startTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.02);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  src.connect(hp);
  hp.connect(env);
  env.connect(dest);
  src.start(startTime, 0, duration + 0.05);
}

function playConfettiPop(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number
): void {
  // Crisp party popper transient + sparkling flutter
  playSubImpact(ctx, dest, startTime, 240, 58, 0.12, 0.36);

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1600, startTime);
  bp.frequency.exponentialRampToValueAtTime(5200, startTime + 0.16);
  bp.Q.setValueAtTime(0.7, startTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(0.32, startTime + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.22);

  src.connect(bp);
  bp.connect(env);
  env.connect(dest);
  src.start(startTime, Math.random(), 0.25);
}

function playCrowdApplause(
  ctx: AudioContext,
  dest: AudioNode,
  startTime: number,
  duration = 3.2,
  volume = 0.24
): void {
  // Layered modulated noise waves + subtle handclap transients for live crowd feel
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  src.loop = true;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1350, startTime);
  bp.Q.setValueAtTime(0.6, startTime);

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startTime);
  env.gain.linearRampToValueAtTime(volume, startTime + 0.45);
  env.gain.setValueAtTime(volume * 0.9, startTime + duration - 0.9);
  env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  src.connect(bp);
  bp.connect(env);
  env.connect(dest);
  src.start(startTime);
  src.stop(startTime + duration + 0.1);

  // Subtle rhythmic applause crackles
  for (let t = 0.1; t < duration - 0.4; t += 0.075 + Math.random() * 0.06) {
    playSnareHit(ctx, dest, startTime + t, 0.04 + Math.random() * 0.045);
  }
}

// =============================================================================
// Public Ceremony Sound Cues
// =============================================================================

/**
 * Dramatic 3 -> 2 -> 1 countdown pulse with cinematic bass boom & rising snare roll.
 */
export function playCountdownTick(step: 3 | 2 | 1): void {
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime + 0.01;
  const pitchMap: Record<3 | 2 | 1, number> = {
    3: 440, // A4
    2: 523.25, // C5
    1: 659.25, // E5
  };

  playSubImpact(ctx, masterGain, now, 130, 38, 0.45, 0.5);
  playBellChime(ctx, masterGain, pitchMap[step], now, 0.55, 0.24);
  playBrassNote(ctx, masterGain, pitchMap[step] * 0.5, now, 0.32, 0.14);

  // Rapid snare roll building tension toward the next number
  const hitCount = step === 1 ? 10 : 6;
  const spacing = step === 1 ? 0.085 : 0.12;
  for (let i = 0; i < hitCount; i++) {
    const gain = 0.05 + (i / hitCount) * (step === 1 ? 0.2 : 0.11);
    playSnareHit(ctx, masterGain, now + 0.18 + i * spacing, gain);
  }
}

/**
 * Rank 3 Reveal: Warm bronze brass fanfare + bright ascending chimes.
 */
export function playRank3Reveal(): void {
  clearScheduledSounds();
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime + 0.02;

  // Quick 3-hit snare lead-in
  playSnareHit(ctx, masterGain, now, 0.14);
  playSnareHit(ctx, masterGain, now + 0.09, 0.18);
  playSnareHit(ctx, masterGain, now + 0.18, 0.24);

  const hit = now + 0.24;
  playSubImpact(ctx, masterGain, hit, 130, 42, 0.55, 0.42);
  playCymbalCrash(ctx, masterGain, hit, 1.35, 0.18);

  // Warm G-major fanfare (D4 -> G4 -> B4 -> D5)
  playBrassNote(ctx, masterGain, 293.66, hit, 0.22, 0.18);
  playBrassNote(ctx, masterGain, 392.0, hit + 0.14, 0.95, 0.2);
  playBrassNote(ctx, masterGain, 493.88, hit + 0.22, 0.9, 0.18);
  playBrassNote(ctx, masterGain, 587.33, hit + 0.3, 0.95, 0.2);

  // Shimmering chimes
  const chimes = [783.99, 987.77, 1174.66, 1567.98];
  chimes.forEach((f, idx) => {
    playBellChime(ctx, masterGain!, f, hit + 0.26 + idx * 0.08, 0.85, 0.13);
  });
}

/**
 * Rank 2 Reveal: Bigger silver triumphant fanfare with higher lift & applause.
 */
export function playRank2Reveal(): void {
  clearScheduledSounds();
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime + 0.02;

  // Dramatic 4-hit snare roll lead-in
  for (let i = 0; i < 4; i++) {
    playSnareHit(ctx, masterGain, now + i * 0.075, 0.14 + i * 0.04);
  }

  const hit = now + 0.3;
  playSubImpact(ctx, masterGain, hit, 145, 40, 0.65, 0.48);
  playCymbalCrash(ctx, masterGain, hit, 1.7, 0.24);

  // Bright A-major fanfare lift (E4 -> A4 -> C#5 -> E5 -> A5)
  playBrassNote(ctx, masterGain, 329.63, hit, 0.18, 0.2);
  playBrassNote(ctx, masterGain, 440.0, hit + 0.14, 0.22, 0.22);
  playBrassNote(ctx, masterGain, 554.37, hit + 0.28, 1.05, 0.22);
  playBrassNote(ctx, masterGain, 659.25, hit + 0.34, 1.05, 0.22);
  playBrassNote(ctx, masterGain, 880.0, hit + 0.4, 1.15, 0.2);

  const sparkle = [880, 1108.73, 1318.51, 1760, 2217.46];
  sparkle.forEach((f, idx) => {
    playBellChime(ctx, masterGain!, f, hit + 0.38 + idx * 0.07, 0.9, 0.13);
  });

  playCrowdApplause(ctx, masterGain, hit + 0.35, 1.9, 0.14);
}

/**
 * Rank 1 Champion Reveal: Full orchestral brass fanfare, triple confetti cannon pops,
 * golden chime cascade, cymbal crashes, and cheering applause!
 */
export function playRank1ChampionFanfare(): void {
  clearScheduledSounds();
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime + 0.02;

  // Opening impact + confetti cannon burst #1 (synced with ConfettiCanvas salvo 1)
  playSubImpact(ctx, masterGain, now, 160, 34, 0.85, 0.56);
  playCymbalCrash(ctx, masterGain, now, 2.4, 0.32);
  playConfettiPop(ctx, masterGain, now + 0.02);

  // Classic Championship Fanfare Melody (C5 - G4 - C5 - E5 - G5 - C6!)
  const melody: Array<{ freq: number; at: number; dur: number; vol: number }> = [
    { freq: 523.25, at: 0.0, dur: 0.18, vol: 0.22 }, // C5
    { freq: 392.0, at: 0.18, dur: 0.14, vol: 0.19 }, // G4
    { freq: 523.25, at: 0.32, dur: 0.18, vol: 0.23 }, // C5
    { freq: 659.25, at: 0.5, dur: 0.22, vol: 0.24 }, // E5
    { freq: 783.99, at: 0.72, dur: 0.22, vol: 0.25 }, // G5
    // Grand Finale Chord at t = 0.94s
    { freq: 261.63, at: 0.94, dur: 1.85, vol: 0.22 }, // C4 bass brass
    { freq: 523.25, at: 0.94, dur: 1.85, vol: 0.21 }, // C5
    { freq: 659.25, at: 0.94, dur: 1.85, vol: 0.21 }, // E5
    { freq: 783.99, at: 0.94, dur: 1.85, vol: 0.22 }, // G5
    { freq: 1046.5, at: 0.94, dur: 1.95, vol: 0.24 }, // C6 triumphant peak!
  ];

  for (const n of melody) {
    playBrassNote(ctx, masterGain, n.freq, now + n.at, n.dur, n.vol);
  }

  // Grand cymbal + sub impact on the big chord peak
  playSubImpact(ctx, masterGain, now + 0.94, 150, 34, 0.9, 0.54);
  playCymbalCrash(ctx, masterGain, now + 0.94, 2.5, 0.3);

  // Golden bell cascade shimmering over the finale chord
  const cascade = [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093, 2637.02];
  cascade.forEach((f, idx) => {
    playBellChime(ctx, masterGain!, f, now + 1.0 + idx * 0.085, 1.25, 0.14);
  });

  // Live crowd cheering & applause
  playCrowdApplause(ctx, masterGain, now + 0.45, 3.6, 0.24);

  // Synced Confetti Cannon Pops #2 (at 900ms) and #3 (at 2000ms) matching ConfettiCanvas
  scheduleTimer(() => {
    if (isMuted || !audioCtx || !masterGain) return;
    playConfettiPop(audioCtx, masterGain, audioCtx.currentTime + 0.01);
  }, 900);

  scheduleTimer(() => {
    if (isMuted || !audioCtx || !masterGain) return;
    playConfettiPop(audioCtx, masterGain, audioCtx.currentTime + 0.01);
    playBellChime(audioCtx, masterGain, 2093, audioCtx.currentTime + 0.05, 1.0, 0.14);
  }, 2000);
}

/**
 * Summary Phase: Warm celebratory closing chime chord.
 */
export function playSummaryChord(): void {
  clearScheduledSounds();
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const now = ctx.currentTime + 0.02;
  const notes = [523.25, 659.25, 783.99, 987.77, 1174.66]; // Cmaj9 warm resolve
  notes.forEach((f, idx) => {
    playBellChime(ctx, masterGain!, f, now + idx * 0.07, 1.35, 0.13);
  });
}

/**
 * Short confirmation chime when user clicks the sound-enable button manually.
 */
export function playAudioTestChime(): void {
  unlockAudio();
  if (isMuted) return;
  const ctx = ensureContext();
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime + 0.01;
  playBellChime(ctx, masterGain, 659.25, now, 0.35, 0.16);
  playBellChime(ctx, masterGain, 987.77, now + 0.09, 0.45, 0.16);
}
