// 找猫：远处的猫叫（左右声像）、地上的爪印、找到时的提示音。
// 声音全部用 Web Audio 现场合成，不引音频文件。

let sharedCtx = null;
function audioCtx(given) {
  if (given) return given;
  if (!sharedCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    sharedCtx = new AC();
  }
  if (sharedCtx.state === 'suspended') sharedCtx.resume();
  return sharedCtx;
}

function env(g, t, a, peak, d) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}

/**
 * 猫叫。pan -1..1 左右声像；gain 音量；muffle 0..1 越大越闷（越远）。
 * destination 默认是 ctx.destination。
 */
export function meowAt({ pan = 0, gain = 0.2, muffle = 0, pitch = 1, ctx, destination } = {}) {
  const c = audioCtx(ctx); if (!c) return;
  const out = destination || c.destination;
  const t = c.currentTime + 0.02, dur = 0.5 + Math.random() * 0.25;
  pitch *= 1 + (Math.random() - 0.5) * 0.08;
  const o = c.createOscillator(); o.type = 'sawtooth';
  o.frequency.setValueAtTime(500 * pitch, t);
  o.frequency.linearRampToValueAtTime(800 * pitch, t + dur * 0.35);
  o.frequency.linearRampToValueAtTime(450 * pitch, t + dur);
  const vib = c.createOscillator(), vg = c.createGain();
  vib.frequency.value = 6.5; vg.gain.value = 11;
  vib.connect(vg).connect(o.frequency);
  const f1 = c.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
  f1.frequency.setValueAtTime(900, t); f1.frequency.linearRampToValueAtTime(1500, t + dur * 0.4); f1.frequency.linearRampToValueAtTime(800, t + dur);
  const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8; f2.frequency.value = 2600;
  const g2 = c.createGain(); g2.gain.value = 0.35;
  const g = c.createGain(); env(g, t, 0.05, gain, dur);
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000 - 4600 * muffle;
  // 一点点展厅混响：两路延迟回声
  const wet = c.createGain(); wet.gain.value = 0.18 + 0.25 * muffle;
  const d1 = c.createDelay(1); d1.delayTime.value = 0.11;
  const d2 = c.createDelay(1); d2.delayTime.value = 0.23;
  const fb = c.createGain(); fb.gain.value = 0.35;
  const p = c.createStereoPanner ? c.createStereoPanner() : null;
  if (p) p.pan.value = Math.max(-1, Math.min(1, pan));
  o.connect(f1).connect(g); o.connect(f2).connect(g2).connect(g);
  g.connect(lp);
  lp.connect(d1); d1.connect(d2); d2.connect(fb).connect(d1); d1.connect(wet); d2.connect(wet);
  const sink = p || out;
  lp.connect(sink); wet.connect(sink);
  if (p) p.connect(out);
  o.start(t); vib.start(t); o.stop(t + dur + 0.1); vib.stop(t + dur + 0.1);
  setTimeout(() => { try { fb.disconnect(); wet.disconnect(); p?.disconnect(); } catch {} }, (dur + 2) * 1000);
}

/** 找到时：一声短促上扬的"喵"加两音风铃。 */
export function foundChime({ ctx, destination } = {}) {
  const c = audioCtx(ctx); if (!c) return;
  const out = destination || c.destination;
  meowAt({ pan: 0, gain: 0.22, muffle: 0, pitch: 1.25, ctx: c, destination: out });
  const t = c.currentTime + 0.35;
  [988, 1319, 1760].forEach((f, i) => {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    env(g, t + i * 0.08, 0.01, 0.12, 0.7);
    o.connect(g).connect(out); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.9);
  });
}

export function unlockRoomAudio(ctx) { audioCtx(ctx); }

/**
 * 一枚爪印：掌垫 + 四个趾垫。(x,y) 中心，size 掌垫宽（像素），angle 朝向（弧度，0 = 朝右）。
 */
export function drawPaw(g, x, y, size, angle, alpha, color = '255,244,214') {
  if (alpha <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.rotate(angle + Math.PI / 2); // 本地坐标里爪尖朝 -y
  g.scale(1, 0.62);              // 平躺在地上：压扁
  g.globalAlpha = alpha;
  g.shadowColor = `rgba(${color},1)`;
  g.shadowBlur = size * 1.1;
  g.fillStyle = `rgba(${color},1)`;
  const s = size;
  g.beginPath();
  // 掌垫：上窄下宽的三瓣
  g.moveTo(0, -s * 0.08);
  g.bezierCurveTo(s * 0.42, -s * 0.12, s * 0.58, s * 0.42, s * 0.18, s * 0.46);
  g.bezierCurveTo(s * 0.06, s * 0.48, -s * 0.06, s * 0.48, -s * 0.18, s * 0.46);
  g.bezierCurveTo(-s * 0.58, s * 0.42, -s * 0.42, -s * 0.12, 0, -s * 0.08);
  g.fill();
  const toes = [[-0.42, -0.30, 0.15], [-0.15, -0.52, 0.16], [0.15, -0.52, 0.16], [0.42, -0.30, 0.15]];
  for (const [tx, ty, r] of toes) {
    g.beginPath();
    g.ellipse(tx * s, ty * s, r * s, r * s * 1.25, tx * 0.6, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

/**
 * 爪印路径：pts（canvas 像素）按顺序左右交错。返回每枚的 { x, y, angle, i }。
 * 相邻两点之间按 step 像素补点，所以标注时只要给关键点。
 */
export function pawTrail(pts, sizes, stepK = 1.6) {
  const out = [];
  if (!pts.length) return out;
  let side = 1;
  for (let k = 0; k < pts.length - 1; k++) {
    const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
    const s0 = sizes[k], s1 = sizes[k + 1];
    const L = Math.hypot(x1 - x0, y1 - y0);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const n = Math.max(1, Math.round(L / (((s0 + s1) / 2) * stepK)));
    for (let j = 0; j < n; j++) {
      const f = j / n, s = s0 + (s1 - s0) * f;
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      out.push({ x: x0 + (x1 - x0) * f + nx * side * s * 0.38, y: y0 + (y1 - y0) * f + ny * side * s * 0.38, angle: ang, size: s, i: out.length });
      side = -side;
    }
  }
  const [xl, yl] = pts[pts.length - 1];
  const prev = out[out.length - 1];
  out.push({ x: xl, y: yl, angle: prev ? prev.angle : 0, size: sizes[sizes.length - 1], i: out.length });
  return out;
}
