// 갈림길 드라이브 엔진·효과음 (녹음 파일 없이 Web Audio로 만듦). 디자인 시안에서 들어 본 소리와 같아요.
// 사용: const snd = new EngineSound(); snd.drive('sedan'); snd.revUp(); snd.ding(); ... (첫 소리는 반드시 사용자 터치 안에서 시작)
class EngineSound {
  constructor() { this.ctx = null; this.eng = null; this.jit = null; this.muted = false; }
  static PROFILES = {
    sedan: { base: 34, bright: 7, rough: 0.04 },
    jeep: { base: 24, bright: 4.5, rough: 0.09 },
    sports: { base: 50, bright: 13, rough: 0.03, extra: 'pops' },
    siren: { base: 36, bright: 8, rough: 0.04, extra: 'siren' },
    diesel: { base: 22, bright: 4, rough: 0.08 },
    moto: { base: 58, bright: 12, rough: 0.03 },
    'moto-siren': { base: 58, bright: 12, rough: 0.03, extra: 'siren' },
    icecream: { base: 22, bright: 4, rough: 0.06, extra: 'icecream' }
  };
  ac() {
    if (!this.ctx) {
      const C = window.AudioContext || window.webkitAudioContext;
      this.ctx = new C();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.9; this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }
  startEngine(base, bright, rough) {
    this.stopEngine(true);
    const c = this.ac(), t = c.currentTime;
    const amps = [0, 1, 0.75, 0.6, 0.45, 0.38, 0.28, 0.22, 0.16, 0.12, 0.09, 0.07, 0.05];
    const wave = c.createPeriodicWave(new Float32Array(amps.length), new Float32Array(amps));
    const o1 = c.createOscillator(); o1.setPeriodicWave(wave);
    const o2 = c.createOscillator(); o2.setPeriodicWave(wave); const g2 = c.createGain(); g2.gain.value = 0.45;
    const sh = c.createWaveShaper(); const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(2.2 * x); }
    sh.curve = curve;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.11, t + 0.35);
    o1.connect(sh); o2.connect(g2); g2.connect(sh); sh.connect(lp); lp.connect(g); g.connect(this.master);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = nb.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const n = c.createBufferSource(); n.buffer = nb; n.loop = true;
    const nlp = c.createBiquadFilter(); nlp.type = 'lowpass'; nlp.frequency.value = 420;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(rough || 0.05, t + 0.6);
    n.connect(nlp); nlp.connect(ng); ng.connect(this.master);
    this.eng = { o1, o2, lp, g, ng, n, base, bright, f: base };
    this.setRpm(base, t, 0.01);
    o1.start(t); o2.start(t); n.start(t);
    this.jit = setInterval(() => {
      if (!this.eng) return;
      const now = this.ctx.currentTime, e = this.eng, j = 1 + (Math.random() - 0.5) * 0.025;
      e.o1.frequency.setTargetAtTime(e.f * j, now, 0.04); e.o2.frequency.setTargetAtTime(e.f * 0.5 * j, now, 0.04);
    }, 70);
  }
  setRpm(f, t, dur) {
    const e = this.eng; if (!e) return;
    e.f = f;
    [[e.o1.frequency, f], [e.o2.frequency, f * 0.5], [e.lp.frequency, Math.min(2200, f * e.bright)]].forEach(([p, v]) => {
      p.cancelScheduledValues(t); p.setTargetAtTime(v, t, dur / 3);
    });
  }
  stopEngine(fast) {
    if (this.jit) { clearInterval(this.jit); this.jit = null; }
    if (!this.eng || !this.ctx) { this.eng = null; return; }
    const t = this.ctx.currentTime, e = this.eng, k = fast ? 0.08 : 0.5;
    e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(0.0001, t, k / 3);
    e.ng.gain.cancelScheduledValues(t); e.ng.gain.setTargetAtTime(0.0001, t, k / 3);
    [e.o1, e.o2, e.n].forEach((x) => x.stop(t + k + 0.2)); this.eng = null;
  }
  revUp() {
    const e = this.eng; if (!e) return;
    const t = this.ctx.currentTime, cruise = e.base * 1.7;
    this.setRpm(e.base * 3.2, t, 0.45);
    setTimeout(() => { if (this.eng === e) this.setRpm(cruise, this.ctx.currentTime, 1.4); }, 650);
    e.g.gain.cancelScheduledValues(t); e.g.gain.setTargetAtTime(0.15, t, 0.12); e.g.gain.setTargetAtTime(0.11, t + 0.8, 0.5);
  }
  dispose() { this.stopBlinker(); this.stopEngine(true); if (this.ctx) this.ctx.close(); this.ctx = null; }
  tone(f, t0, dur, type, vol, f2) {
    const c = this.ac(), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  siren(t0) {
    const c = this.ac(), o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(660, t0);
    for (let i = 0; i < 4; i++) { o.frequency.linearRampToValueAtTime(980, t0 + i * 0.5 + 0.25); o.frequency.linearRampToValueAtTime(660, t0 + i * 0.5 + 0.5); }
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.05); g.gain.setValueAtTime(0.07, t0 + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 2.1);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + 2.2);
  }
  pops(t0) {
    const c = this.ac();
    [0, 0.13, 0.3].forEach((d) => {
      const b = c.createBuffer(1, c.sampleRate * 0.08, c.sampleRate), x = b.getChannelData(0);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3);
      const n = c.createBufferSource(); n.buffer = b; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 260; f.Q.value = 1.2;
      const g = c.createGain(); g.gain.value = 0.9; n.connect(f); f.connect(g); g.connect(this.master); n.start(t0 + d);
    });
  }
  drive(profile) {            // 시동 → 달리는 속도
    const p = EngineSound.PROFILES[profile] || EngineSound.PROFILES.sedan; this.profile = p;
    this.startEngine(p.base, p.bright, p.rough);
    setTimeout(() => { if (this.eng) this.setRpm(p.base * 1.7, this.ctx.currentTime, 1.5); }, 700);
  }
  preview(profile) {          // 자동차 고르기에서 눌렀을 때
    const p = EngineSound.PROFILES[profile] || EngineSound.PROFILES.sedan; this.profile = p;
    this.startEngine(p.base, p.bright, p.rough); setTimeout(() => this.revUp(), 450);
    const t = this.ctx.currentTime; if (p.extra === 'pops') this.pops(t + 1.25); if (p.extra === 'siren') this.siren(t + 0.2);
    if (p.extra === 'icecream') { const k = 'jiho_icecream_heard'; let first = true; try { first = !localStorage.getItem(k); localStorage.setItem(k, '1'); } catch (e) {} this.musicBox(!first); }
  }
  duck(on) {                  // 낱말 음성이 나올 때 엔진 소리 줄이기
    if (!this.eng) return; const t = this.ctx.currentTime;
    this.eng.g.gain.cancelScheduledValues(t); this.eng.g.gain.setTargetAtTime(on ? 0.025 : 0.11, t, 0.15);
  }
  slowDown() { if (this.eng) this.setRpm(this.eng.base * 1.1, this.ctx.currentTime, 1.2); }  // 갈림길 다가갈 때
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.9; }
  musicBox(short) {          // 아이스크림 트럭 노래 (The Entertainer, 1902, 저작권 만료). short=true 면 첫 소절만

    const c = this.ac(), t0 = c.currentTime + 0.15, e = 0.17;
    const N = { 'F#5': 740, 'G5': 784, 'A5': 880, 'B5': 988, 'D5': 587, 'D#5': 622, 'E5': 659, 'C6': 1047, 'D6': 1175, 'D#6': 1245, 'E6': 1319 };
    const song = [['D5',1],['D#5',1],['E5',1],['C6',2],['E5',1],['C6',2],['E5',1],['C6',5],['C6',1],['D6',1],['D#6',1],['E6',1],['C6',1],['D6',1],['E6',2],['B5',1],['D6',2],['C6',4],
                  ['D5',1],['D#5',1],['E5',1],['C6',2],['E5',1],['C6',2],['E5',1],['C6',5],['A5',1],['G5',1],['F#5',1],['A5',1],['C6',1],['E6',2],['D6',1],['C6',1],['A5',1],['D6',4]];
    const play = short ? song.slice(0, 8) : song;
    let t = t0;
    if (this.eng) { this.eng.g.gain.cancelScheduledValues(c.currentTime); this.eng.g.gain.setTargetAtTime(0.03, c.currentTime, 0.1); }
    play.forEach(([n, len]) => {
      const f = N[n];
      [[f, 0.16], [f * 2, 0.05], [f * 3, 0.02]].forEach(([fr, vol]) => {
        const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = fr;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.5, len * e * 1.6));
        o.connect(g); g.connect(this.master); o.start(t); o.stop(t + len * e * 1.6 + 0.6);
      });
      t += len * e;
    });
    const end = t - c.currentTime;
    setTimeout(() => { if (this.eng) this.eng.g.gain.setTargetAtTime(0.11, this.ctx.currentTime, 0.3); }, end * 1000);
  }
  startBlinker() {            // 깜빡이 똑딱 소리 (0.38초마다 번갈아)
    this.stopBlinker(); let hi = true;
    const click = () => { const t = this.ac().currentTime; this.tone(hi ? 1900 : 1250, t, 0.035, 'square', hi ? 0.06 : 0.05); hi = !hi; };
    click(); this.blinkTimer = setInterval(click, 380);
  }
  stopBlinker() { if (this.blinkTimer) { clearInterval(this.blinkTimer); this.blinkTimer = null; } }
  horn() { const t = this.ac().currentTime; [0, 0.28].forEach((d) => { this.tone(392, t + d, 0.22, 'square', 0.06); this.tone(494, t + d, 0.22, 'square', 0.05); }); }
  ding() { const t = this.ac().currentTime; [[523, 0], [659, 0.2], [784, 0.4]].forEach(([f, d]) => this.tone(f, t + d, d === 0.4 ? 0.9 : 0.45, 'sine', 0.25)); }
  wrong() { const t = this.ac().currentTime; this.tone(440, t, 0.35, 'triangle', 0.18, 260); }
  blinker() { const t = this.ac().currentTime; for (let i = 0; i < 6; i++) { this.tone(1900, t + i * 0.38, 0.03, 'square', 0.05); this.tone(1300, t + i * 0.38 + 0.19, 0.03, 'square', 0.04); } }
}
window.EngineSound = EngineSound;
