// Sound of the big screen only (the phones stay silent). Music = looped files, the short signals are made here.
const Snd = {
  ctx: null, buf: {}, muted: false, now: null, want: null,
  LOOPS: { lobby: [0.5, 20.838], think: [0.5, 17.5702], action: [0.5, 23.8334], final: [0.5, 21.2857], podium: [0.5, 21.4523] },
  FX: ['pop', 'whoosh', 'sub_boom', 'impact', 'riser_1_5s', 'success_1', 'shimmer', 'tick', 'coins_1'],
  start() {
    if (this.ctx) return this.ctx.resume();
    const c = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = c.createGain(); this.master.connect(c.destination);
    this.mus = c.createGain(); this.mus.gain.value = 0.55; this.mus.connect(this.master);
    for (const n of [...Object.keys(this.LOOPS), ...this.FX]) fetch(`/game/assets/snd/${n}.mp3`).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b)).then((b) => { this.buf[n] = b; if (this.want === n) this.music(n); }).catch(() => {});
  },
  music(n) {
    this.want = n; if (!this.ctx || (n && !this.buf[n]) || this.now?.n === n) return;
    const t = this.ctx.currentTime, old = this.now;
    if (old) { old.g.gain.cancelScheduledValues(t); old.g.gain.setTargetAtTime(0, t, 0.18); old.s.stop(t + 1.2); }
    this.now = null; if (!n) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[n]; s.loop = true; [s.loopStart, s.loopEnd] = this.LOOPS[n];
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.35); s.connect(g).connect(this.mus); s.start(t); this.now = { n, s, g };
  },
  fx(n, vol = 1, rate = 1) { if (!this.ctx || !this.buf[n]) return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = this.buf[n]; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(this.master); s.start(); },
  tone(f, d = 0.15, vol = 0.25, type = 'square', at = 0) {
    if (!this.ctx) return; const t = this.ctx.currentTime + at, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(this.master); o.start(t); o.stop(t + d + 0.02);
  },
  duck(ms) { if (!this.ctx) return; const g = this.mus.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0.16, t, 0.04); g.setTargetAtTime(0.55, t + ms / 1000, 0.25); },
  beep() { this.tone(520, 0.18, 0.22); },
  go() { this.duck(700); for (const f of [233, 294, 349, 466]) for (const d of [0, 5]) this.tone(f + d, 0.75, 0.1, 'sawtooth'); }, // arena horn
  buzzer() { this.duck(900); this.tone(110, 0.8, 0.28, 'sawtooth'); this.tone(116, 0.8, 0.2, 'square'); },
  right() { this.fx('success_1', 1); [659, 784, 1047].forEach((f, i) => this.tone(f, 0.22, 0.14, 'triangle', i * 0.09)); },
  roll(ms) { if (!this.ctx) return; for (let t = 0; t < ms; t += 45) this.tone(90 + Math.random() * 30, 0.06, 0.1 + 0.18 * (t / ms), 'triangle', t / 1000); },
  mute(v) { this.muted = v; if (this.master) this.master.gain.value = v ? 0 : 1; },
};
