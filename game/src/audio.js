// audio.js — every sound is synthesized with WebAudio: soft footsteps,
// star-seed chimes, the deep chord of a beacon catching light, wind over
// the terraces and the moth-trike's puttering engine. Nothing is loaded,
// and nothing starts until the player's first click or key press.

export function createAudio() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensureStarted() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    master.connect(ctx.destination);
    startWindLoop();
    startEngineLoop();
    return true;
  }

  function startWindLoop() {
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // brown-ish, gentle
      data[i] = last * 3.2;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    windGain = ctx.createGain();
    windGain.gain.value = 0.05;
    source.connect(filter).connect(windGain).connect(master);
    source.start();
  }

  function startEngineLoop() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 52;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 300;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(filter).connect(engineGain).connect(master);
    engineOsc.start();
  }

  function tone(freq, dur, type, vol, slideTo, delay = 0) {
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    get muted() { return muted; },
    unlock() { ensureStarted(); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },
    click() { if (ensureStarted()) tone(660, 0.08, 'triangle', 0.12, 520); },
    footstep() { if (ctx) tone(90 + Math.random() * 40, 0.07, 'sine', 0.05, 55); },
    seedChime(combo) {
      if (!ctx) return;
      const base = 880 * Math.pow(1.059, Math.min(combo, 12));
      tone(base, 0.35, 'sine', 0.14);
      tone(base * 1.5, 0.45, 'sine', 0.08, null, 0.05);
    },
    beaconChord() {
      if (!ensureStarted()) return;
      [262, 330, 392, 523, 659].forEach((f, i) =>
        tone(f, 1.6, 'triangle', 0.13, null, i * 0.11));
      tone(1046, 2.0, 'sine', 0.07, null, 0.55);
    },
    corePickup() {
      if (!ensureStarted()) return;
      tone(523, 0.3, 'triangle', 0.14, 784);
      tone(784, 0.5, 'sine', 0.1, 1046, 0.12);
    },
    mountClunk() { if (ctx) { tone(140, 0.12, 'square', 0.06, 80); tone(420, 0.1, 'triangle', 0.08, 300, 0.05); } },
    waypointPing() { if (ctx) tone(1175, 0.25, 'sine', 0.1, 1568); },
    winFanfare() {
      if (!ensureStarted()) return;
      [392, 523, 659, 784, 1046, 1318].forEach((f, i) =>
        tone(f, 1.1, 'triangle', 0.14, null, i * 0.16));
    },
    // Called each frame: engine putter follows trike speed, wind swells
    // with altitude and pace.
    updateAmbience(engineSpeed01, wind01) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineGain.gain.setTargetAtTime(engineSpeed01 > 0.01 ? 0.028 + engineSpeed01 * 0.05 : 0, t, 0.12);
      engineOsc.frequency.setTargetAtTime(50 + engineSpeed01 * 85, t, 0.1);
      windGain.gain.setTargetAtTime(0.035 + wind01 * 0.075, t, 0.4);
    },
  };
}
