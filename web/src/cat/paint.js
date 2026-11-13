// 程序化贴图：图集（身体/头/尾/腿/耳/爪各一块）逐像素绘制 + 布猫针脚用 2D 画线；眼睛、环境反射、护身符纹样。
import * as THREE from 'three';
import { REGION } from './body.js';

const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }; // sRGB 0..1
const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// ---- 噪声 ----
function hash3(x, y, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function fbm3(x, y, z, oct = 4) {
  let a = 0.5, s = 0, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise3(x, y, z); n += a; x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s / n;
}
// 区域内绕一圈的参数 u 用圆周采样，避免接缝
function ringNoise(u, v, su, sv, oct = 3, seed = 0) {
  const a = u * TAU;
  return fbm3(Math.cos(a) * su + seed, Math.sin(a) * su, v * sv, oct);
}

// 头部 UV → 方向（与 body.js 的头网格一致）
export function headDir(ul, vl) {
  const az = ul * TAU - Math.PI;
  const th = (1 - vl) * Math.PI;
  return [Math.sin(th) * Math.sin(az), Math.cos(th), Math.sin(th) * Math.cos(az)];
}

const EYE_DIRS = [[0.4, 0.16, 0.9], [-0.4, 0.16, 0.9]].map(v => { const l = Math.hypot(...v); return v.map(x => x / l); });
export function eyeDirs() { return EYE_DIRS.map(v => new THREE.Vector3(...v)); }

// 眼眶局部坐标：返回椭圆距离 q（1 = 眼睛边缘）与沿眼角方向的坐标
function eyeLocal(d, e, side) {
  const dot = d[0] * e[0] + d[1] * e[1] + d[2] * e[2];
  if (dot < 0.6) return null;
  // 切平面坐标
  let tx = [e[2], 0, -e[0]]; const l = Math.hypot(...tx); tx = tx.map(x => x / l);
  const ty = [e[1] * tx[2] - e[2] * tx[1], e[2] * tx[0] - e[0] * tx[2], e[0] * tx[1] - e[1] * tx[0]];
  let a = d[0] * tx[0] + d[1] * tx[1] + d[2] * tx[2];
  let b = d[0] * ty[0] + d[1] * ty[1] + d[2] * ty[2];
  const r = 0.28 * side; // 外眼角上挑
  const ca = Math.cos(r), sa = Math.sin(r);
  const a2 = a * ca + b * sa, b2 = -a * sa + b * ca;
  return { q: Math.hypot(a2 / 0.215, b2 / 0.16), a: a2 * side, b: b2 };
}

// 面部五官（投影到正面）：鼻子、人中、嘴
function faceFeatures(d) {
  if (d[2] < 0.4) return { nose: 0, mouth: 0 };
  const x = d[0], y = d[1];
  // 鼻子：倒三角
  const ny = (y + 0.19) / -0.09; // 0 顶边 → 1 尖
  let nose = 0;
  if (ny > -0.15 && ny < 1.1) {
    const hw = 0.07 * (1 - clamp(ny) * 0.85);
    nose = sstep(hw + 0.008, hw - 0.004, Math.abs(x)) * sstep(-0.15, 0.05, ny) * sstep(1.1, 0.95, ny);
  }
  // 人中 + ω 嘴
  let m = 0;
  if (Math.abs(x) < 0.01 && y < -0.27 && y > -0.37) m = 1 - Math.abs(x) / 0.01;
  for (const sx of [1, -1]) {
    const cx = sx * 0.052, cy = -0.33;
    const dx = x - cx, dy = y - cy;
    const r = Math.hypot(dx, dy);
    if (dy < 0.008) m = Math.max(m, sstep(0.011, 0.004, Math.abs(r - 0.052)) * sstep(-0.012, 0.012, sx * dx + 0.04));
  }
  return { nose, mouth: m };
}

// ---- 各画风的逐像素着色 ----
function topness(ul) { return (1 - Math.cos(ul * TAU)) / 2; }

const PAINTERS = {
  'ukiyo-white'(reg, ul, vl, S) {
    const base = S.base;
    const g = 1 + (fbm3(ul * 40, vl * 40, 3, 3) - 0.5) * 0.06;
    let c = mulc(base, g);
    if (reg === 'head') {
      const d = headDir(ul, vl);
      const f = faceFeatures(d);
      c = mixc(c, S.nose, f.nose);
      c = mixc(c, S.line, f.mouth * 0.8);
    } else if (reg === 'ear') c = earPaint(c, ul, vl, S);
    else if (reg === 'paw') c = toeLines(c, ul, vl, S.toe);
    return c;
  },

  'joseon-tabby'(reg, ul, vl, S) {
    let c = S.base;
    const silk = 1 + 0.035 * (Math.sin(ul * 900) * Math.sin(vl * 900)) + (fbm3(ul * 30, vl * 30, 7, 3) - 0.5) * 0.08;
    const strokeN = (u, v) => noise3(u * 140, v * 18, 1.3);
    if (reg === 'body') {
      const top = topness(ul);
      const wob = (ringNoise(ul, vl, 2.2, 6, 3, 5) - 0.5) * 0.9;
      const slant = (1 - top) * 0.55;
      const s = Math.sin(TAU * (vl * 10.5 + slant + wob * 0.6));
      let stripe = sstep(0.15, 0.7, s) * sstep(0.28, 0.62, top) * sstep(0.02, 0.1, vl) * (1 - sstep(0.8, 0.86, vl));
      const spine = sstep(0.06, 0.02, Math.abs(ul - 0.5) + (wob * 0.02)) * sstep(0.06, 0.12, vl) * (1 - sstep(0.78, 0.84, vl));
      stripe = Math.max(stripe, spine);
      // 颈下项链纹
      const neck = sstep(0.82, 0.86, vl) * (1 - sstep(0.97, 1, vl));
      const necklace = neck * sstep(0.4, 0.8, Math.sin(TAU * (vl * 28))) * sstep(0.45, 0.15, top);
      c = mixc(c, S.cream, sstep(0.38, 0.12, top));
      c = mixc(c, S.stripe, Math.max(stripe, necklace) * 0.68);
      c = mulc(c, 1 + (strokeN(ul, vl) - 0.5) * 0.18);
    } else if (reg === 'head') {
      const d = headDir(ul, vl);
      // 口鼻、下巴奶油色
      const mz = Math.hypot(d[0] * 1.2, d[1] + 0.48, (d[2] - 0.85) * 0.8);
      c = mixc(c, S.cream, sstep(0.48, 0.3, mz));
      // 额头竖纹（M）
      if (d[1] > 0.3 && d[2] > -0.5) {
        const az = Math.atan2(d[0], d[2]);
        const s = Math.cos(az * 11 + 0.3 * Math.sin(d[1] * 9));
        const k = sstep(0.55, 0.85, s) * sstep(0.32, 0.55, d[1]) * sstep(-0.5, 0.0, d[2]) * sstep(0.9, 0.5, Math.abs(az));
        c = mixc(c, S.stripe, k * 0.85);
      }
      // 脸颊横纹
      if (Math.abs(d[0]) > 0.45 && d[2] > -0.3) {
        const s = Math.sin((d[1] + 0.25 * Math.abs(d[0])) * 26);
        const k = sstep(0.55, 0.9, s) * sstep(0.45, 0.7, Math.abs(d[0])) * sstep(0.25, -0.05, d[1]) * sstep(-0.55, -0.2, d[1]);
        c = mixc(c, S.stripe, k * 0.75);
      }
      // 后脑与颈背的纹
      if (d[2] < -0.2) {
        const s = Math.sin((d[1] - d[2] * 0.4) * 20 + Math.atan2(d[0], -d[2]) * 1.5);
        c = mixc(c, S.stripe, sstep(0.5, 0.9, s) * sstep(-0.2, -0.45, d[2]) * 0.7);
      }
      const f = faceFeatures(d);
      c = mixc(c, S.nose, f.nose);
      c = mixc(c, S.line, f.mouth * 0.65);
      for (let i = 0; i < 2; i++) {
        const e = eyeLocal(d, EYE_DIRS[i], i === 0 ? 1 : -1);
        if (e) {
          c = mixc(c, S.cream, sstep(1.5, 1.2, e.q) * 0.6);
        }
      }
      c = mulc(c, 1 + (noise3(ul * 120, vl * 30, 2) - 0.5) * 0.12);
    } else if (reg === 'tail') {
      const s = Math.sin(TAU * (vl * 8.5 + 0.08 * Math.sin(ul * TAU)));
      c = mixc(c, S.stripe, sstep(0.0, 0.6, s) * 0.85 * sstep(0.08, 0.15, vl));
      c = mixc(c, S.stripe, sstep(0.88, 0.95, vl) * 0.9);
      c = mulc(c, 1 + (strokeN(ul, vl) - 0.5) * 0.16);
    } else if (reg === 'fleg' || reg === 'hleg') {
      const s = Math.sin(TAU * (vl * (reg === 'fleg' ? 5.5 : 6.5) + 0.1 * Math.cos(ul * TAU)));
      const outer = 0.6 + 0.4 * Math.abs(Math.sin(ul * TAU));
      c = mixc(c, S.cream, sstep(0.55, 0.95, vl) * 0.6);
      c = mixc(c, S.stripe, sstep(0.25, 0.75, s) * outer * 0.75 * sstep(0.15, 0.3, vl) * (1 - sstep(0.85, 0.95, vl)));
      c = mulc(c, 1 + (strokeN(ul, vl) - 0.5) * 0.14);
    } else if (reg === 'paw') {
      c = toeLines(S.cream, ul, vl, S.toe);
    } else if (reg === 'ear') {
      c = earPaint(c, ul, vl, S);
      c = mixc(c, S.stripe, sstep(0.75, 0.95, vl) * 0.5 * (ul < 0.5 ? 1 : 0));
    }
    return mulc(c, silk);
  },

  'bastet-bronze'(reg, ul, vl, S) {
    const n = reg === 'head' ? fbm3(ul * 6, vl * 6, 1, 3) : ringNoise(ul, vl, 1.2, 4, 3, 2);
    let c = mixc(S.dark, S.base, 0.45 + 0.55 * sstep(0.25, 0.75, n));
    c = mulc(c, 1 + (fbm3(ul * 70, vl * 70, 9, 2) - 0.5) * 0.1);
    if (reg === 'head') {
      const d = headDir(ul, vl);
      const f = faceFeatures(d);
      c = mixc(c, S.line, f.nose * 0.8 + f.mouth * 0.6);
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? 1 : -1;
        const e = eyeLocal(d, EYE_DIRS[i], side);
        if (e) {
          let k = sstep(1.2, 1.06, e.q) * sstep(0.9, 1.0, e.q);
          // 眼线向后延伸（埃及式）
          if (e.a > 0.15 && e.a < 0.42 && Math.abs(e.b + (e.a - 0.15) * 0.25) < 0.022) k = Math.max(k, sstep(0.42, 0.3, e.a));
          c = mixc(c, S.line, k * 0.9);
        }
      }
    } else if (reg === 'ear') c = earPaint(c, ul, vl, S);
    else if (reg === 'paw') c = toeLines(c, ul, vl, S.line);
    return c;
  },

  quilt(reg, ul, vl, S) {
    // 棉布：细密经纬纹 + 轻微色差
    const wx = Math.sin(ul * 1600), wy = Math.sin(vl * 1600);
    const weave = 1 + 0.05 * wx * wy + (fbm3(ul * 25, vl * 25, 4, 3) - 0.5) * 0.12;
    let c = mulc(S.base, weave);
    if (reg === 'head') {
      const d = headDir(ul, vl);
      const f = faceFeatures(d);
      c = mixc(c, S.line, Math.max(f.nose, f.mouth * 0.9));
    } else if (reg === 'ear') c = earPaint(c, ul, vl, S);
    return c;
  },

  'statue-bronze'(reg, ul, vl, S) {
    const n = reg === 'head' ? fbm3(ul * 7, vl * 7, 1, 4) : ringNoise(ul, vl, 1.6, 6, 4, 7);
    let c = mixc(S.dark, S.base, sstep(0.28, 0.72, n));
    const fleck = fbm3(ul * 40, vl * 40, 3, 3);
    c = mixc(c, S.light, sstep(0.62, 0.8, fleck) * 0.3);
    const rust = fbm3(ul * 9 + 40, vl * 9, 11, 4);
    c = mixc(c, S.rust, sstep(0.64, 0.76, rust) * 0.45);
    if (reg === 'body' && S.collarV) {
      // 刻出的宽项圈：几道平行线 + 下缘水滴纹（只在胸前和两侧）
      const v0 = S.collarV, w = 0.05;
      const k = (vl - (v0 - w)) / (2 * w);  // 0 下缘 → 1 上缘
      const front = sstep(0.62, 0.28, topness(ul));
      if (k > -0.35 && k < 1.05) {
        let line = 0;
        for (const q of [0.05, 0.3, 0.48, 0.66, 0.84, 1.0]) line = Math.max(line, sstep(0.035, 0.012, Math.abs(k - q)));
        const hatch = k > 0.5 && k < 0.66 ? sstep(0.4, 0.9, Math.sin(ul * TAU * 90)) : 0;
        // 水滴
        let drop = 0;
        if (k < 0.05 && k > -0.3) {
          const cell = ul * 70; const fx = cell - Math.floor(cell) - 0.5;
          const ky = (k + 0.3) / 0.35;
          const rr = 0.1 + 0.32 * ky;
          drop = sstep(0.05, 0.0, Math.abs(Math.hypot(fx, (ky - 0.55) * 0.9) - rr * 0.8)) * sstep(0.0, 0.2, ky);
        }
        const inc = Math.max(line, hatch * 0.7, drop) * front;
        c = mixc(c, S.incise, inc * 0.85);
      }
    }
    if (reg === 'head') {
      const d = headDir(ul, vl);
      const f = faceFeatures(d);
      c = mixc(c, S.incise, f.mouth * 0.6);
      for (let i = 0; i < 2; i++) {
        const e = eyeLocal(d, EYE_DIRS[i], i === 0 ? 1 : -1);
        if (e) c = mixc(c, S.incise, sstep(1.22, 1.1, e.q) * sstep(1.0, 1.08, e.q) * 0.7);
      }
    } else if (reg === 'paw') c = toeLines(c, ul, vl, S.incise);
    else if (reg === 'ear') c = earPaint(c, ul, vl, S);
    return c;
  },
};

function earPaint(c, ul, vl, S) {
  if (ul <= 0.5) return c;
  const phi = ul * TAU;
  const x = Math.cos(phi);
  const k = sstep(0.82, 0.62, Math.abs(x)) * sstep(0.9, 0.75, vl) * sstep(0.0, 0.08, vl);
  let out = mixc(c, S.inner, k);
  if (S.tuft) {
    const t = sstep(0.6, 0.95, Math.sin((x * 9 + vl * 4) * Math.PI)) * sstep(0.5, 0.1, vl) * k;
    out = mixc(out, S.tuft, t * 0.5);
  }
  return out;
}
function toeLines(c, ul, vl, col) {
  if (vl < 0.68) return c;
  let k = 0;
  for (const u0 of [0.5, 0.43, 0.57]) k = Math.max(k, sstep(0.012, 0.004, Math.abs(ul - u0)));
  return mixc(c, col, k * sstep(0.68, 0.8, vl) * 0.7);
}

// ---- 图集 ----
const _atlasCache = new Map();
export function paintAtlas(styleKey, S, size = 512) {
  const key = styleKey + '|' + size + '|' + (S.collarV ?? '');
  if (_atlasCache.has(key)) return _atlasCache.get(key);
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  const img = g.createImageData(size, size);
  const painter = PAINTERS[S.painter];
  const regs = Object.entries(REGION);
  const k = 1 - 2 * 0.015;
  for (let py = 0; py < size; py++) {
    const v = 1 - (py + 0.5) / size;
    for (let px = 0; px < size; px++) {
      const u = (px + 0.5) / size;
      let reg = null, r;
      for (const [name, rr] of regs) if (u >= rr[0] && u < rr[2] && v >= rr[1] && v < rr[3]) { reg = name; r = rr; break; }
      const ul = clamp(((u - r[0]) / (r[2] - r[0]) - 0.015) / k);
      const vl = clamp(((v - r[1]) / (r[3] - r[1]) - 0.015) / k);
      const c = painter(reg, ul, vl, S);
      const o = (py * size + px) * 4;
      img.data[o] = clamp(c[0]) * 255; img.data[o + 1] = clamp(c[1]) * 255; img.data[o + 2] = clamp(c[2]) * 255; img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  if (S.stitch) drawStitches(g, size, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.userData.shared = true;
  _atlasCache.set(key, t);
  return t;
}

// 布猫：沿正中缝线（两片布缝合处）画白色针脚
function drawStitches(g, size, S) {
  const k = 1 - 2 * 0.015;
  const P = (reg, ul, vl) => {
    const r = REGION[reg];
    return [(r[0] + (r[2] - r[0]) * (0.015 + k * ul)) * size, (1 - (r[1] + (r[3] - r[1]) * (0.015 + k * vl))) * size];
  };
  g.save();
  g.strokeStyle = S.stitch;
  g.lineCap = 'round';
  // [区域, 沿 v 的缝线位置 ul 列表, 该区域 v 方向世界长度(米)]
  const seams = [
    ['body', [0.5, 0.0, 1.0], 0.46, [0.04, 0.97]],
    ['head', [0.5, 0.0, 1.0], 0.15, [0.02, 0.98]],
    ['tail', [0.0, 0.5, 1.0], 0.29, [0.02, 0.96]],
    ['fleg', [0.0, 0.5, 1.0], 0.17, [0.12, 0.98]],
    ['hleg', [0.0, 0.5, 1.0], 0.24, [0.12, 0.98]],
    ['paw', [0.5], 0.045, [0.05, 0.9]],
    ['ear', [0.0, 0.5, 1.0], 0.05, [0.08, 0.92]],
  ];
  for (const [reg, us, worldLen, [va, vb]] of seams) {
    const [x0, y0] = P(reg, 0, va), [x1, y1] = P(reg, 0, vb);
    const pxLen = Math.abs(y1 - y0);
    const period = Math.max(5, (0.0065 / worldLen) * pxLen / (vb - va));
    g.lineWidth = Math.max(2, size / 300);
    g.setLineDash([period * 0.55, period * 0.45]);
    for (const u of us) {
      const [xa, ya] = P(reg, u, va), [, yb] = P(reg, u, vb);
      const xx = Math.min(size - 1.5, Math.max(1.5, xa));
      g.beginPath(); g.moveTo(xx, ya); g.lineTo(xx, yb); g.stroke();
    }
  }
  g.restore();
}

// ---- 眼睛 ----
const _eyeCache = new Map();
export function eyeTexture(kind, colors) {
  const key = kind + JSON.stringify(colors);
  if (_eyeCache.has(key)) return _eyeCache.get(key);
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const c = S / 2;
  if (kind === 'button') {
    g.fillStyle = colors.rim; g.fillRect(0, 0, S, S);
    const gr = g.createRadialGradient(c - 10, c - 12, 4, c, c, c);
    gr.addColorStop(0, colors.hi); gr.addColorStop(0.35, colors.iris); gr.addColorStop(1, colors.rim);
    g.fillStyle = gr; g.beginPath(); g.arc(c, c, c * 0.92, 0, TAU); g.fill();
    g.fillStyle = colors.stitch;
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.arc(c + Math.cos(a) * 18, c + Math.sin(a) * 18, 5, 0, TAU); g.fill(); }
  } else if (kind === 'hollow') {
    const gr = g.createRadialGradient(c, c, 2, c, c, c);
    gr.addColorStop(0, colors.iris); gr.addColorStop(1, colors.rim);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  } else {
    const gr = g.createRadialGradient(c, c, 4, c, c, c);
    gr.addColorStop(0, colors.hi); gr.addColorStop(0.55, colors.iris); gr.addColorStop(0.92, colors.rim); gr.addColorStop(1, colors.line);
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    // 竖瞳
    g.fillStyle = colors.pupil;
    g.beginPath(); g.ellipse(c, c, S * (colors.pupilW ?? 0.09), S * 0.4, 0, 0, TAU); g.fill();
    // 高光
    g.fillStyle = 'rgba(255,255,255,0.92)';
    g.beginPath(); g.ellipse(c - S * 0.18, c - S * 0.2, S * 0.075, S * 0.06, -0.5, 0, TAU); g.fill();
    // 眼睑线
    g.strokeStyle = colors.line; g.lineWidth = S * 0.06;
    g.beginPath(); g.arc(c, c, c - S * 0.03, 0, TAU); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  _eyeCache.set(key, t);
  return t;
}

// ---- 金属反射用的环境贴图（暖色室内光）----
let _env = null;
export function envTexture() {
  if (_env) return _env;
  const W = 256, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, '#fff3dc'); gr.addColorStop(0.35, '#c9b48e'); gr.addColorStop(0.52, '#6e604a');
  gr.addColorStop(0.7, '#2c261f'); gr.addColorStop(1, '#14110e');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  // 两块窗光
  for (const [x, y, r, a] of [[60, 30, 26, 0.9], [190, 38, 18, 0.6]]) {
    const rg = g.createRadialGradient(x, y, 1, x, y, r);
    rg.addColorStop(0, `rgba(255,252,240,${a})`); rg.addColorStop(1, 'rgba(255,252,240,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
  }
  _env = new THREE.CanvasTexture(cv);
  _env.mapping = THREE.EquirectangularReflectionMapping;
  _env.colorSpace = THREE.SRGBColorSpace;
  _env.userData.shared = true;
  return _env;
}

// ---- 荷鲁斯之眼护身牌 ----
export function wedjatTexture() {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  // 银牌底
  const gr = g.createLinearGradient(0, 0, S, S);
  gr.addColorStop(0, '#d9d8d0'); gr.addColorStop(0.5, '#a9a8a0'); gr.addColorStop(1, '#cfcdc4');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(60,60,55,${Math.random() * 0.08})`; g.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  g.strokeStyle = '#3d3a33'; g.lineWidth = 10; g.strokeRect(8, 8, S - 16, S - 16);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#2a2722'; g.lineWidth = 9;
  // 眉
  g.beginPath(); g.moveTo(52, 82); g.quadraticCurveTo(128, 52, 210, 74); g.stroke();
  // 眼眶
  g.beginPath(); g.moveTo(50, 122); g.quadraticCurveTo(110, 82, 172, 116); g.quadraticCurveTo(112, 150, 50, 122); g.stroke();
  g.beginPath(); g.moveTo(172, 116); g.lineTo(214, 116); g.stroke();
  // 瞳
  g.fillStyle = '#2a2722'; g.beginPath(); g.arc(112, 116, 17, 0, TAU); g.fill();
  // 泪线与螺旋
  g.beginPath(); g.moveTo(100, 140); g.lineTo(92, 206); g.stroke();
  g.beginPath(); g.moveTo(132, 140); g.quadraticCurveTo(150, 170, 176, 178); g.quadraticCurveTo(196, 184, 192, 204); g.quadraticCurveTo(184, 220, 166, 210); g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 胸前刻的有翼圣甲虫（透明底，刻线）
export function wingedScarabTexture() {
  const W = 256, H = 160;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.strokeStyle = 'rgba(150,200,170,0.95)';
  g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round';
  // 身体
  g.beginPath(); g.ellipse(128, 92, 22, 30, 0, 0, TAU); g.stroke();
  g.beginPath(); g.moveTo(106, 84); g.lineTo(150, 84); g.stroke();
  g.beginPath(); g.moveTo(128, 84); g.lineTo(128, 122); g.stroke();
  g.beginPath(); g.ellipse(128, 56, 12, 8, 0, 0, TAU); g.stroke();
  // 日轮
  g.beginPath(); g.arc(128, 30, 13, 0, TAU); g.stroke();
  // 翅膀
  for (const s of [1, -1]) {
    g.beginPath();
    g.moveTo(128 + s * 20, 78);
    g.quadraticCurveTo(128 + s * 80, 40, 128 + s * 120, 58);
    g.quadraticCurveTo(128 + s * 86, 92, 128 + s * 22, 100);
    g.stroke();
    for (let i = 1; i < 5; i++) {
      g.beginPath();
      g.moveTo(128 + s * (26 + i * 10), 78 - i * 3 + 18);
      g.lineTo(128 + s * (40 + i * 18), 56 - i * 1 + 14);
      g.stroke();
    }
  }
  // 腿
  for (const s of [1, -1]) {
    g.beginPath(); g.moveTo(128 + s * 18, 108); g.lineTo(128 + s * 34, 130); g.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
