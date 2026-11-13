// 程序化声音：环境声、触摸展品的材质声、猫叫、识别成功的提示音。全部用 WebAudio 现场合成，不需要音频文件。
let ctx = null, master = null, amb = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.8; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export function unlockAudio() { ac(); }

function noiseBuffer(sec = 2) {
  const c = ac(); const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate);
  const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function env(g, t, a, peak, d) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

// 敲一下展品：bronze 青铜（长余音的金属泛音）/ paper 纸 / silk 绢 / cloth 棉布（闷）
export function tap(material = 'paper') {
  const c = ac(); if (!c) return;
  const t = c.currentTime;
  if (material === 'bronze') {
    [523, 1307, 2210, 3170].forEach((f, i) => {
      const o = c.createOscillator(); const g = c.createGain();
      o.type = 'sine'; o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.004);
      env(g, t, 0.004, 0.22 / (i + 1), 1.8 / (1 + i * 0.6));
      o.connect(g).connect(master); o.start(t); o.stop(t + 2.2);
    });
    return;
  }
  const n = c.createBufferSource(); n.buffer = noiseBuffer(0.4);
  const f = c.createBiquadFilter(); const g = c.createGain();
  f.type = material === 'cloth' ? 'lowpass' : 'bandpass';
  f.frequency.value = material === 'cloth' ? 600 : material === 'silk' ? 3800 : 2400;
  f.Q.value = material === 'cloth' ? 0.7 : 1.4;
  env(g, t, 0.003, material === 'cloth' ? 0.5 : 0.35, material === 'cloth' ? 0.12 : 0.2);
  n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + 0.4);
}

// 猫叫：带颤音的滑音，经过两个共振峰
export function meow({ pitch = 1 } = {}) {
  const c = ac(); if (!c) return;
  const t = c.currentTime, dur = 0.55 + Math.random() * 0.2;
  const o = c.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(520 * pitch, t);
  o.frequency.linearRampToValueAtTime(820 * pitch, t + dur * 0.35);
  o.frequency.linearRampToValueAtTime(470 * pitch, t + dur);
  const vib = c.createOscillator(); const vg = c.createGain(); vib.frequency.value = 7; vg.gain.value = 12;
  vib.connect(vg).connect(o.frequency);
  const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
  f1.frequency.setValueAtTime(900, t); f1.frequency.linearRampToValueAtTime(1500, t + dur * 0.4); f1.frequency.linearRampToValueAtTime(800, t + dur);
  const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8; f2.frequency.value = 2600;
  const g = c.createGain(); env(g, t, 0.05, 0.22, dur);
  const g2 = c.createGain(); g2.gain.value = 0.35;
  o.connect(f1).connect(g); o.connect(f2).connect(g2).connect(g); g.connect(master);
  o.start(t); vib.start(t); o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
}

export function chime() {
  const c = ac(); if (!c) return;
  const t = c.currentTime;
  [880, 1320].forEach((f, i) => {
    const o = c.createOscillator(); const g = c.createGain(); o.type = 'triangle'; o.frequency.value = f;
    env(g, t + i * 0.09, 0.01, 0.16, 0.6); o.connect(g).connect(master); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.8);
  });
}

export function whoosh() {
  const c = ac(); if (!c) return;
  const t = c.currentTime;
  const n = c.createBufferSource(); n.buffer = noiseBuffer(1.2);
  const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
  f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.5); f.frequency.exponentialRampToValueAtTime(500, t + 1.1);
  const g = c.createGain(); env(g, t, 0.25, 0.35, 0.8);
  n.connect(f).connect(g).connect(master); n.start(t); n.stop(t + 1.2);
}

// 环境声：每个时代一种。返回后再调用会先停掉上一个。
export function ambience(kind, level = 0.5) {
  stopAmbience();
  const c = ac(); if (!c || !kind) return;
  const out = c.createGain(); out.gain.value = 0; out.connect(master);
  out.gain.linearRampToValueAtTime(level, c.currentTime + 2);
  const nodes = [];
  const timers = [];
  const bed = (freq, q, gain, type = 'lowpass') => {
    const n = c.createBufferSource(); n.buffer = noiseBuffer(4); n.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = gain;
    n.connect(f).connect(g).connect(out); n.start(); nodes.push(n);
    return g;
  };
  const every = (min, max, fn) => {
    const go = () => { fn(); timers.push(setTimeout(go, min + Math.random() * (max - min))); };
    timers.push(setTimeout(go, min * Math.random()));
  };
  const blip = (f0, f1, dur, gain, type = 'sine') => {
    const t = c.currentTime; const o = c.createOscillator(); const g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.01, gain, dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  };
  if (kind === 'edo') {
    bed(500, 0.5, 0.18);                                   // 黄昏的风
    every(900, 2600, () => blip(1900, 1500, 0.18, 0.05));  // 远处的雁
    every(3000, 7000, () => { for (let i = 0; i < 3; i++) setTimeout(() => blip(180, 120, 0.25, 0.12, 'triangle'), i * 260); }); // 远处的太鼓
  } else if (kind === 'egypt') {
    bed(300, 0.6, 0.16);                                   // 人声嗡嗡
    bed(1400, 0.8, 0.04, 'bandpass');                      // 河水
    every(1400, 3200, () => { const n = c.createBufferSource(); n.buffer = noiseBuffer(0.3); const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 5000; const g = c.createGain(); env(g, c.currentTime, 0.01, 0.12, 0.25); n.connect(f).connect(g).connect(out); n.start(); }); // 叉铃
  } else if (kind === 'joseon') {
    bed(700, 0.4, 0.12);                                   // 秋风
    every(400, 1600, () => { const f = 3200 + Math.random() * 1400; blip(f, f * 0.8, 0.07, 0.06); setTimeout(() => blip(f * 1.05, f * 0.9, 0.06, 0.05), 90); }); // 麻雀
  } else if (kind === 'america') {
    bed(900, 0.3, 0.08);                                   // 炉火的底噪
    every(120, 600, () => { const n = c.createBufferSource(); n.buffer = noiseBuffer(0.05); const g = c.createGain(); env(g, c.currentTime, 0.002, 0.08 * Math.random(), 0.04); n.connect(g).connect(out); n.start(); }); // 噼啪
    every(1000, 1000, () => blip(2400, 2300, 0.03, 0.04, 'square')); // 座钟
  }
  amb = { out, nodes, timers };
}
export function stopAmbience() {
  if (!amb || !ctx) return;
  const { out, nodes, timers } = amb; amb = null;
  timers.forEach(clearTimeout);
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.8);
  setTimeout(() => { nodes.forEach(n => { try { n.stop(); } catch {} }); out.disconnect(); }, 900);
}
