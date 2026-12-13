// Lanternwake: every sound is synthesised with WebAudio at play time (no audio files, no network).
// The context starts on the first key or click, as browsers require. M mutes.
(function (LW) {
  'use strict';
  let ctx = null;
  let master = null;
  let muted = false;
  let drone = null;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  function tone(freq, dur, type, vol, slide, delay) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise(dur, vol, cutoff, delay) {
    const c = ensure();
    if (!c || muted) return;
    const t0 = c.currentTime + (delay || 0);
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = ((seed / 2147483647) * 2 - 1) * (1 - i / len);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff || 1200;
    const g = c.createGain();
    g.gain.value = vol || 0.3;
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }

  LW.sfx = {
    unlock() {
      const c = ensure();
      if (c && c.state === 'suspended') c.resume();
      if (c && !drone && !muted) startDrone();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      if (!muted) this.unlock();
      return muted;
    },
    get muted() { return muted; },
    cursor() { tone(880, 0.04, 'square', 0.03); },
    select() { tone(523, 0.08, 'triangle', 0.12); tone(784, 0.1, 'triangle', 0.1, 0, 0.05); },
    cancel() { tone(392, 0.1, 'triangle', 0.1, 0.7); },
    step() { noise(0.05, 0.08, 600); },
    swing() { noise(0.12, 0.18, 2500); tone(300, 0.1, 'sawtooth', 0.05, 0.5); },
    hit() { noise(0.18, 0.35, 900); tone(140, 0.2, 'square', 0.12, 0.4); },
    crit() { noise(0.25, 0.45, 1400); tone(110, 0.3, 'sawtooth', 0.15, 0.3); },
    death() { tone(220, 0.6, 'sawtooth', 0.12, 0.25); noise(0.5, 0.2, 500, 0.05); },
    heal() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.25, 'sine', 0.09, 1, i * 0.06)); },
    volley() { for (let i = 0; i < 5; i++) noise(0.12, 0.15, 3000, i * 0.05); tone(1200, 0.4, 'triangle', 0.05, 0.3); },
    blink() { tone(1600, 0.2, 'sine', 0.08, 0.2); tone(400, 0.2, 'sine', 0.06, 3); },
    turn(order) { order ? tone(660, 0.12, 'triangle', 0.08) : tone(196, 0.18, 'triangle', 0.08); },
    round() { tone(294, 0.3, 'triangle', 0.07); tone(440, 0.4, 'triangle', 0.06, 1, 0.12); },
    victory() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.12, 1, i * 0.13)); },
    defeat() { [392, 349, 311, 262].forEach((f, i) => tone(f, 0.5, 'sawtooth', 0.07, 1, i * 0.22)); },
  };

  /** A low marsh drone with a slow swell under everything. */
  function startDrone() {
    const c = ensure();
    const g = c.createGain();
    g.gain.value = 0.025;
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(g.gain);
    [55, 82.4, 110.3].forEach((f) => {
      const o = c.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      o.connect(g);
      o.start();
    });
    g.connect(master);
    lfo.start();
    drone = g;
  }
})(window.LW = window.LW || {});
