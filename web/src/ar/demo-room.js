// 演示展厅：没有摄像头或拒绝授权时的替代画面。
// 用一个简单的针孔相机（眼高 1.55 m，看向 +Z）把展厅投影到 canvas，物体都踩在同一块地面上。
// 展品挂在后墙正中；左侧观众剪影、左墙另一幅画；正前方长椅；右侧落地灯和盆栽。
// detections 与 detect() 同格式，artBox 是展品画面所在的框；update() 时整体轻微晃动（模拟手持）。
import { makeCanvas, loadImage, drawImageQuad, bounds, clampBox, rng, resolveExhibitImage } from './canvas-utils.js';

const CAM_H = 1.55;   // 相机（眼）高
const D0 = 6;         // 后墙距离
const RW = 3.0;       // 房间半宽
const CEIL = 3.2;     // 层高
const ZN = 0.4;       // 近处截断（远在画面外）

// ---------------------------------------------------------------- 颜色小工具
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function shade(hex, amt) {
  const [r, g, b] = hexToRgb(hex);
  const f = (c) => Math.round(amt >= 0 ? c + (255 - c) * amt : c * (1 + amt));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

/** 过各点中点的二次曲线闭合路径（圆润的人形、叶片）。 */
function smoothPoly(ctx, pts) {
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  const m0 = mid(pts[n - 1], pts[0]);
  ctx.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) {
    const p = pts[i], m = mid(p, pts[(i + 1) % n]);
    ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  ctx.closePath();
}

/** 用阴影偏移技巧画一个柔边的形状（只出阴影，不出形状本身）。 */
function softFill(ctx, pathFn, color, blur) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = 30000;
  ctx.translate(-30000, 0);
  ctx.fillStyle = '#000';
  pathFn(ctx);
  ctx.fill();
  ctx.restore();
}

function glow(ctx, x, y, r, color, alpha, sx = 1, sy = 1, op = 'screen') {
  ctx.save();
  ctx.globalCompositeOperation = op;
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, rgba(color, alpha));
  g.addColorStop(0.45, rgba(color, alpha * 0.45));
  g.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, 2 * r, 2 * r);
  ctx.restore();
}

// ---------------------------------------------------------------- 程序化小画（左墙那幅风景）
function paintLandscape(seed = 5) {
  const r = rng(seed);
  const c = makeCanvas(320, 240), g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 150);
  sky.addColorStop(0, '#7fa3c4'); sky.addColorStop(0.7, '#e9dcc0'); sky.addColorStop(1, '#f1d9a8');
  g.fillStyle = sky; g.fillRect(0, 0, 320, 240);
  g.fillStyle = 'rgba(255,246,214,0.9)';
  g.beginPath(); g.arc(238, 78, 18, 0, 7); g.fill();
  const layers = [['#8a9bb0', 120], ['#6f8a6a', 140], ['#557a45', 165], ['#3f6233', 195]];
  for (const [col, base] of layers) {
    g.fillStyle = col;
    g.beginPath(); g.moveTo(0, 240); g.lineTo(0, base);
    for (let x = 0; x <= 320; x += 20) g.lineTo(x, base - r.range(0, 28) * Math.sin((x / 320) * Math.PI + r()));
    g.lineTo(320, 240); g.closePath(); g.fill();
  }
  g.strokeStyle = 'rgba(200,220,235,0.85)'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(150, 240); g.bezierCurveTo(170, 205, 120, 190, 175, 165); g.stroke();
  for (let i = 0; i < 14; i++) {
    g.fillStyle = `rgba(${30 + r() * 25},${60 + r() * 30},${30 + r() * 20},0.9)`;
    g.beginPath(); g.arc(r.range(0, 320), r.range(170, 230), r.range(5, 13), 0, 7); g.fill();
  }
  const id = g.getImageData(0, 0, 320, 240);
  for (let i = 0; i < id.data.length; i += 4) {
    const n = (r() - 0.5) * 18;
    id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n;
  }
  g.putImageData(id, 0, 0);
  return c;
}

function placeholderArt() {
  const c = makeCanvas(300, 400), g = c.getContext('2d');
  g.fillStyle = '#e9e2d2'; g.fillRect(0, 0, 300, 400);
  g.strokeStyle = '#b9ae9c'; g.lineWidth = 3; g.strokeRect(14, 14, 272, 372);
  g.fillStyle = '#8a7f70'; g.font = '22px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('展品图片未放好', 150, 200);
  return c;
}

// ---------------------------------------------------------------- 主体
/**
 * @param {{ id, imageUrl?, image?, title?, artist?, year?, kind? } | null} exhibit
 * @param {{ width?, height?, showArt?, sway?, grain?, visitor?, seed? }} opts
 */
export async function createDemoRoom(exhibit, opts = {}) {
  const { width = 1280, height = 720, seed = 3 } = opts;
  let showArt = opts.showArt !== false;
  let sway = opts.sway !== false;
  const grain = opts.grain !== false;
  const visitor = opts.visitor !== false;
  const W = width, H = height;
  const mx = Math.round(W * 0.06), my = Math.round(H * 0.06);
  const base = makeCanvas(W + 2 * mx, H + 2 * my);
  const canvas = makeCanvas(W, H);
  const out = canvas.getContext('2d');

  let art = null, artMissing = false;
  if (exhibit) {
    try { art = await loadImage(resolveExhibitImage(exhibit)); } catch (e) {
      console.warn('[ar] 演示展厅：展品图片加载失败，用占位图', e);
      art = placeholderArt(); artMissing = true;
    }
  }
  const landscape = paintLandscape(seed + 2);

  // 舞台：16:9 的取景区域（竖屏时上下多出天花板和地面）
  const sh = Math.min(H, (W * 9) / 16), sw = (sh * 16) / 9;
  const sx0 = (W - sw) / 2, sy0 = (H - sh) / 2;
  const VP = [sx0 + 0.5 * sw, sy0 + 0.4 * sh];
  const F = 1.164 * sh; // 焦距（像素）
  const P = (X, Y, Z) => [VP[0] + (F * X) / Z, VP[1] - (F * (Y - CAM_H)) / Z];
  const K = (Z) => F / Z; // 该深度上每米多少像素

  let layout = null; // 帧坐标下（无晃动）的各物体框，像素

  function buildBase() {
    const g = base.getContext('2d');
    const R = rng(seed);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#2b2925';
    g.fillRect(0, 0, base.width, base.height);
    g.translate(mx, my);
    const boxes = {};

    // ---- 墙、地、天花板
    const BL = P(-RW, 0, D0), BR = P(RW, 0, D0), TL = P(-RW, CEIL, D0), TR = P(RW, CEIL, D0);
    const nBL = P(-RW, 0, ZN), nBR = P(RW, 0, ZN), nTL = P(-RW, CEIL, ZN), nTR = P(RW, CEIL, ZN);

    // 天花板
    poly(g, [TL, TR, nTR, nTL]);
    let gr = g.createLinearGradient(0, TL[1], 0, TL[1] - sh * 0.3);
    gr.addColorStop(0, '#5a5650'); gr.addColorStop(1, '#2f2d2a');
    g.fillStyle = gr; g.fill();

    // 后墙：暖灰，顶部暗
    const wall = '#b4aa98';
    poly(g, [TL, TR, BR, BL]);
    gr = g.createLinearGradient(0, TL[1], 0, BL[1]);
    gr.addColorStop(0, shade(wall, -0.32)); gr.addColorStop(0.45, shade(wall, -0.05)); gr.addColorStop(1, shade(wall, -0.12));
    g.fillStyle = gr; g.fill();

    // 侧墙：近处更暗
    poly(g, [TL, BL, nBL, nTL]);
    gr = g.createLinearGradient(BL[0], 0, P(-RW, 1, 3.6)[0], 0);
    gr.addColorStop(0, shade(wall, -0.2)); gr.addColorStop(1, shade(wall, -0.42));
    g.fillStyle = gr; g.fill();
    poly(g, [TR, BR, nBR, nTR]);
    gr = g.createLinearGradient(BR[0], 0, P(RW, 1, 3.6)[0], 0);
    gr.addColorStop(0, shade(wall, -0.14)); gr.addColorStop(1, shade(wall, -0.38));
    g.fillStyle = gr; g.fill();

    // 地面：木地板
    const floorPts = [BL, BR, nBR, nBL];
    poly(g, floorPts);
    gr = g.createLinearGradient(0, BL[1], 0, sy0 + sh * 1.05);
    gr.addColorStop(0, '#8b6a4b'); gr.addColorStop(0.5, '#73553a'); gr.addColorStop(1, '#5a412c');
    g.fillStyle = gr; g.fill();
    g.save();
    poly(g, floorPts); g.clip();
    const PW = 0.2;
    for (let X = -RW, k = 0; X < RW - 1e-6; X += PW, k++) {
      // 每条木板略有色差
      const a = P(X, 0, D0), b = P(X + PW, 0, D0), c = P(X + PW, 0, ZN), d = P(X, 0, ZN);
      poly(g, [a, b, c, d]);
      const v = R.range(-0.07, 0.07);
      g.fillStyle = v > 0 ? `rgba(255,230,200,${v})` : `rgba(30,15,5,${-v})`;
      g.fill();
      g.strokeStyle = 'rgba(40,24,12,0.38)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(d[0], d[1]); g.stroke();
      // 接缝
      for (let Z = D0 - R.range(0.2, 1.6); Z > 1.2; Z -= R.range(1.1, 2.0)) {
        const p = P(X, 0, Z), q = P(X + PW, 0, Z);
        g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke();
      }
    }
    g.restore();

    // 踢脚线
    g.fillStyle = '#4e463c';
    poly(g, [P(-RW, 0.1, D0), P(RW, 0.1, D0), BR, BL]); g.fill();
    g.fillStyle = '#433c33';
    poly(g, [P(-RW, 0.1, D0), P(-RW, 0.1, ZN), nBL, BL]); g.fill();
    poly(g, [P(RW, 0.1, D0), P(RW, 0.1, ZN), nBR, BR]); g.fill();
    // 墙角线
    g.strokeStyle = 'rgba(40,34,28,0.35)'; g.lineWidth = 1.5;
    for (const [a, b] of [[TL, BL], [TR, BR], [TL, TR]]) { g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
    // 天花板上的两盏射灯
    for (const X of [-0.9, 0.9]) {
      const p = P(X, CEIL - 0.02, D0 - 0.6), k = K(D0 - 0.6);
      g.fillStyle = '#1f1e1c';
      g.beginPath(); g.ellipse(p[0], p[1], 0.07 * k, 0.03 * k, 0, 0, 7); g.fill();
      g.fillStyle = '#2c2a27';
      g.fillRect(p[0] - 0.05 * k, p[1], 0.1 * k, 0.12 * k);
      glow(g, p[0], p[1] + 0.12 * k, 0.12 * k, '#fff2d8', 0.7);
    }

    // ---- 展品上的射灯光斑 + 地面倒影
    const artC = P(0, 1.6, D0);
    glow(g, artC[0], artC[1] - 0.04 * sh, 0.36 * sh, '#fff0d4', 0.55, 1.15, 1);
    glow(g, artC[0], BL[1] + 0.07 * sh, 0.2 * sh, '#ffe6c0', 0.22, 1.2, 0.55);

    // ---- 落地灯打在右墙角的暖光
    const lampX = 2.55, lampZ = 5.4;
    const lampHead = P(lampX, 1.58, lampZ);
    glow(g, lampHead[0], lampHead[1], 0.3 * sh, '#ffcf8a', 0.42, 1, 1.25);
    const lampFoot = P(lampX, 0, lampZ);
    glow(g, lampFoot[0], lampFoot[1], 0.12 * sh, '#ffd49a', 0.28, 1.6, 0.4);

    // ---- 左墙上的另一幅画（透视）
    {
      const X = -RW + 0.01;
      const fq = [P(X, 1.92, 4.24), P(X, 1.92, 5.56), P(X, 0.98, 5.56), P(X, 0.98, 4.24)];
      const pq = [P(X, 1.85, 4.33), P(X, 1.85, 5.47), P(X, 1.05, 5.47), P(X, 1.05, 4.33)];
      softFill(g, (c) => poly(c, fq.map(([x, y]) => [x + 4, y + 6])), 'rgba(0,0,0,0.45)', 10);
      poly(g, fq); g.fillStyle = '#2a1f17'; g.fill();
      poly(g, [P(X, 1.9, 4.27), P(X, 1.9, 5.53), P(X, 1.0, 5.53), P(X, 1.0, 4.27)]);
      g.fillStyle = '#a8864d'; g.fill();
      drawImageQuad(g, landscape, pq, { grid: 6 });
      boxes.wallArt = bounds(fq);
    }

    // ---- 展品：后墙正中，带画框和衬纸；没有画时只留空墙
    boxes.art = null;
    if (showArt && art) {
      const iw = art.naturalWidth || art.width, ih = art.naturalHeight || art.height;
      const kind = exhibit?.kind || 'print';
      const maxH = 0.38 * sh, maxW = 0.27 * sw;
      const s = Math.min(maxH / ih, maxW / iw);
      const aw = iw * s, ah = ih * s;
      const ax = artC[0] - aw / 2, ay = artC[1] - ah / 2;
      const mat = kind === 'statue' ? 0.012 * sh : 0.035 * sh;
      const fw = 0.026 * sh;
      const ox = ax - mat - fw, oy = ay - mat - fw, ow = aw + 2 * (mat + fw), oh = ah + 2 * (mat + fw);
      // 投影
      softFill(g, (c) => { c.beginPath(); c.rect(ox + 0.004 * sh, oy + 0.014 * sh, ow, oh); }, 'rgba(0,0,0,0.55)', 0.03 * sh);
      // 画框：四个斜面，左上亮右下暗
      const inX = ox + fw, inY = oy + fw, inW = ow - 2 * fw, inH = oh - 2 * fw;
      const frame = '#4a3322';
      const faces = [
        [[ox, oy], [ox + ow, oy], [inX + inW, inY], [inX, inY], shade(frame, 0.22)],
        [[ox + ow, oy], [ox + ow, oy + oh], [inX + inW, inY + inH], [inX + inW, inY], shade(frame, -0.25)],
        [[ox + ow, oy + oh], [ox, oy + oh], [inX, inY + inH], [inX + inW, inY + inH], shade(frame, -0.45)],
        [[ox, oy + oh], [ox, oy], [inX, inY], [inX, inY + inH], shade(frame, 0.05)],
      ];
      for (const [a, b, c, d, col] of faces) { poly(g, [a, b, c, d]); g.fillStyle = col; g.fill(); }
      g.strokeStyle = '#b08d4a'; g.lineWidth = Math.max(1, 0.003 * sh);
      g.strokeRect(inX + 0.5, inY + 0.5, inW - 1, inH - 1);
      g.fillStyle = kind === 'statue' ? '#141414' : '#efe8d8';
      g.fillRect(inX, inY, inW, inH);
      // 衬纸内沿的小阴影
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(ax - 1, ay - 1, aw + 2, 2);
      g.imageSmoothingQuality = 'high';
      g.drawImage(art, ax, ay, aw, ah);
      // 玻璃反光
      g.save();
      g.beginPath(); g.rect(inX, inY, inW, inH); g.clip();
      g.globalCompositeOperation = 'screen';
      const gl = g.createLinearGradient(inX, inY, inX + inW, inY + inH);
      gl.addColorStop(0, 'rgba(255,255,255,0)'); gl.addColorStop(0.42, 'rgba(255,255,255,0)');
      gl.addColorStop(0.5, 'rgba(255,255,255,0.07)'); gl.addColorStop(0.62, 'rgba(255,255,255,0)');
      g.fillStyle = gl; g.fillRect(inX, inY, inW, inH);
      g.restore();
      boxes.art = { x: ax, y: ay, w: aw, h: ah };

      // 展签
      const lw = 0.12 * sh, lh = 0.07 * sh;
      const lx = ox + ow + 0.035 * sh, ly = artC[1] + 0.02 * sh;
      softFill(g, (c) => { c.beginPath(); c.rect(lx + 2, ly + 3, lw, lh); }, 'rgba(0,0,0,0.35)', 4);
      g.fillStyle = '#f4f1ea'; g.fillRect(lx, ly, lw, lh);
      const fs = Math.max(7, 0.0125 * sh);
      g.fillStyle = '#2a2622';
      g.font = `600 ${fs}px "PingFang SC","Noto Sans SC",system-ui,sans-serif`;
      g.textBaseline = 'top';
      const title = String(exhibit?.title || exhibit?.id || '展品');
      g.fillText(title.length > 12 ? title.slice(0, 12) + '…' : title, lx + 0.008 * sh, ly + 0.008 * sh, lw - 0.016 * sh);
      g.font = `${fs * 0.85}px system-ui,sans-serif`;
      g.fillStyle = '#5c554c';
      const sub = [exhibit?.artist, exhibit?.year].filter(Boolean).join(' · ') || (exhibit?.museum || '');
      if (sub) g.fillText(String(sub), lx + 0.008 * sh, ly + 0.008 * sh + fs * 1.35, lw - 0.016 * sh);
      g.fillStyle = 'rgba(90,84,76,0.45)';
      for (let i = 0; i < 3; i++) g.fillRect(lx + 0.008 * sh, ly + 0.008 * sh + fs * (2.7 + i * 0.85), (lw - 0.016 * sh) * (i === 2 ? 0.55 : 0.92), fs * 0.32);
      boxes.label = { x: lx, y: ly, w: lw, h: lh };
    } else if (showArt === false) {
      // 空墙上留两颗挂钉
      g.fillStyle = 'rgba(40,35,30,0.6)';
      for (const dx of [-0.05, 0.05]) { const p = P(dx, 2.05, D0); g.beginPath(); g.arc(p[0], p[1], 0.002 * sh + 1, 0, 7); g.fill(); }
    }

    // ---- 落地灯（右后角）
    {
      const k = K(lampZ);
      const foot = lampFoot;
      softFill(g, (c) => { c.beginPath(); c.ellipse(foot[0], foot[1], 0.24 * k, 0.07 * k, 0, 0, 7); }, 'rgba(0,0,0,0.5)', 6);
      g.fillStyle = '#1b1b1b';
      g.beginPath(); g.ellipse(foot[0], foot[1] - 0.01 * k, 0.16 * k, 0.045 * k, 0, 0, 7); g.fill();
      g.fillStyle = '#3a3a3a';
      g.beginPath(); g.ellipse(foot[0], foot[1] - 0.025 * k, 0.15 * k, 0.04 * k, 0, 0, 7); g.fill();
      const top = P(lampX, 1.42, lampZ);
      g.strokeStyle = '#151515'; g.lineWidth = Math.max(2, 0.024 * k); g.lineCap = 'round';
      g.beginPath(); g.moveTo(foot[0], foot[1] - 0.03 * k); g.lineTo(top[0], top[1]); g.stroke();
      // 灯罩：亮的布面
      const sb = P(lampX, 1.4, lampZ), st = P(lampX, 1.74, lampZ);
      const rb = 0.22 * k, rt = 0.17 * k;
      g.beginPath();
      g.moveTo(st[0] - rt, st[1]); g.lineTo(st[0] + rt, st[1]);
      g.lineTo(sb[0] + rb, sb[1]);
      g.quadraticCurveTo(sb[0], sb[1] + 0.03 * k, sb[0] - rb, sb[1]);
      g.closePath();
      const lg = g.createLinearGradient(sb[0] - rb, 0, sb[0] + rb, 0);
      lg.addColorStop(0, '#f2d49a'); lg.addColorStop(0.5, '#fff1cf'); lg.addColorStop(1, '#e2b36c');
      g.fillStyle = lg; g.fill();
      g.strokeStyle = 'rgba(120,80,30,0.35)'; g.lineWidth = 1; g.stroke();
      glow(g, (sb[0] + st[0]) / 2, (sb[1] + st[1]) / 2, 0.42 * k, '#ffd28a', 0.35);
      boxes.lamp = { x: sb[0] - rb - 0.01 * k, y: st[1] - 0.01 * k, w: 2 * rb + 0.02 * k, h: foot[1] - st[1] + 0.06 * k };
    }

    // ---- 长椅（正中，展品前）
    {
      const z0 = 3.9, z1 = 4.4, x0 = -0.8, x1 = 0.8, yTop = 0.45, yBot = 0.33;
      const k0 = K(z0);
      // 地面阴影
      softFill(g, (c) => poly(c, [P(x0 - 0.05, 0, z1 + 0.05), P(x1 + 0.05, 0, z1 + 0.05), P(x1 + 0.1, 0, z0 - 0.08), P(x0 - 0.1, 0, z0 - 0.08)]), 'rgba(0,0,0,0.6)', 0.02 * sh);
      const leg = (X, Z, col) => {
        const a = P(X - 0.03, yBot, Z), b = P(X + 0.03, 0, Z);
        g.fillStyle = col; g.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      };
      leg(x0 + 0.08, z1 - 0.06, '#2a2119'); leg(x1 - 0.08, z1 - 0.06, '#2a2119');
      // 座下阴影
      poly(g, [P(x0 + 0.04, yBot, z1 - 0.04), P(x1 - 0.04, yBot, z1 - 0.04), P(x1 - 0.04, yBot, z0 + 0.02), P(x0 + 0.04, yBot, z0 + 0.02)]);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fill();
      leg(x0 + 0.08, z0 + 0.06, '#3a2d22'); leg(x1 - 0.08, z0 + 0.06, '#3a2d22');
      // 座面前脸
      const fA = P(x0, yTop, z0), fB = P(x1, yTop, z0), fC = P(x1, yBot, z0), fD = P(x0, yBot, z0);
      poly(g, [fA, fB, fC, fD]);
      let lg = g.createLinearGradient(0, fA[1], 0, fD[1]);
      lg.addColorStop(0, '#4a362a'); lg.addColorStop(1, '#2a1e17');
      g.fillStyle = lg; g.fill();
      // 座面顶（皮面，受光）
      const tA = P(x0, yTop, z1), tB = P(x1, yTop, z1);
      poly(g, [tA, tB, fB, fA]);
      lg = g.createLinearGradient(fA[0], 0, fB[0], 0);
      lg.addColorStop(0, '#6b4a35'); lg.addColorStop(0.5, '#8a6146'); lg.addColorStop(1, '#5e412f');
      g.fillStyle = lg; g.fill();
      // 拉扣
      g.fillStyle = 'rgba(30,18,10,0.55)';
      for (let i = 1; i < 8; i++) for (const zz of [z0 + 0.17, z1 - 0.17]) {
        const p = P(x0 + (i * (x1 - x0)) / 8, yTop, zz);
        g.beginPath(); g.ellipse(p[0], p[1], 0.012 * k0, 0.004 * k0, 0, 0, 7); g.fill();
      }
      // 前沿高光
      g.strokeStyle = 'rgba(255,220,180,0.35)'; g.lineWidth = Math.max(1, 0.006 * k0);
      g.beginPath(); g.moveTo(fA[0] + 2, fA[1] + 1); g.lineTo(fB[0] - 2, fB[1] + 1); g.stroke();
      boxes.bench = bounds([tA, tB, P(x0, 0, z0), P(x1, 0, z0)]);
    }

    // ---- 盆栽（右前）
    {
      const X = 2.2, Z = 3.6, k = K(Z);
      const foot = P(X, 0, Z);
      softFill(g, (c) => { c.beginPath(); c.ellipse(foot[0] - 0.05 * k, foot[1], 0.3 * k, 0.08 * k, 0, 0, 7); }, 'rgba(0,0,0,0.55)', 8);
      const top = P(X, 0.45, Z);
      const rt = 0.2 * k, rb = 0.15 * k;
      const eyT = 0.29, eyB = 0.39;
      // 盆身
      g.beginPath();
      g.moveTo(top[0] - rt, top[1]);
      g.lineTo(foot[0] - rb, foot[1]);
      g.ellipse(foot[0], foot[1], rb, rb * eyB, 0, Math.PI, 0, true);
      g.lineTo(top[0] + rt, top[1]);
      g.closePath();
      let lg = g.createLinearGradient(top[0] - rt, 0, top[0] + rt, 0);
      lg.addColorStop(0, '#c97a4d'); lg.addColorStop(0.35, '#b5653d'); lg.addColorStop(1, '#6e3a22');
      g.fillStyle = lg; g.fill();
      // 盆沿
      g.fillStyle = '#a95c37';
      g.beginPath(); g.ellipse(top[0], top[1], rt * 1.04, rt * eyT * 1.1, 0, 0, 7); g.fill();
      g.fillStyle = '#2e2119';
      g.beginPath(); g.ellipse(top[0], top[1] + 0.004 * k, rt * 0.9, rt * eyT * 0.85, 0, 0, 7); g.fill();
      // 枝干和叶子（琴叶榕）
      const stems = [[-0.04, 1.2, -0.12], [0.03, 1.05, 0.14], [0.0, 0.85, 0.02]];
      const leaves = [];
      let lx0 = Infinity, ly0 = Infinity, lx1 = -Infinity;
      for (const [dx, hgt, lean] of stems) {
        const a = P(X + dx, 0.45, Z), b = P(X + dx + lean, hgt, Z);
        g.strokeStyle = '#5a4030'; g.lineWidth = Math.max(1.5, 0.018 * k);
        g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(a[0] + lean * 0.3 * k, (a[1] + b[1]) / 2, b[0], b[1]); g.stroke();
        for (let t = 0.25; t <= 1.0001; t += 0.12) {
          const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t;
          for (const side of [-1, 1]) {
            if (R() < 0.18) continue;
            const ang = -Math.PI / 2 + side * R.range(0.5, 1.25) + lean;
            const len = R.range(0.15, 0.24) * k * (0.75 + 0.35 * t);
            leaves.push({ px, py, ang, len, wid: len * R.range(0.5, 0.62), tone: R.range(-0.18, 0.15), d: R() });
          }
        }
        leaves.push({ px: b[0], py: b[1], ang: -Math.PI / 2 + lean, len: 0.2 * k, wid: 0.11 * k, tone: 0.12, d: 1 });
      }
      leaves.sort((p, q) => p.d - q.d);
      for (const L of leaves) {
        const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
        const T = (u, v) => [L.px + ca * u - sa * v, L.py + sa * u + ca * v];
        const tip = T(L.len, 0);
        const pts = [T(0, 0), T(L.len * 0.25, -L.wid * 0.42), T(L.len * 0.7, -L.wid * 0.55), tip, T(L.len * 0.7, L.wid * 0.5), T(L.len * 0.25, L.wid * 0.4)];
        smoothPoly(g, pts);
        const base = '#3f7a35';
        const lgr = g.createLinearGradient(...T(0, -L.wid / 2), ...T(L.len * 0.4, L.wid / 2));
        lgr.addColorStop(0, shade(base, L.tone + 0.12)); lgr.addColorStop(1, shade(base, L.tone - 0.3));
        g.fillStyle = lgr; g.fill();
        g.strokeStyle = 'rgba(200,230,170,0.35)'; g.lineWidth = 1;
        const v0 = T(L.len * 0.05, 0), v1 = T(L.len * 0.88, 0);
        g.beginPath(); g.moveTo(v0[0], v0[1]); g.lineTo(v1[0], v1[1]); g.stroke();
        for (const p of pts) { lx0 = Math.min(lx0, p[0]); ly0 = Math.min(ly0, p[1]); lx1 = Math.max(lx1, p[0]); }
      }
      boxes.plant = { x: Math.min(lx0, foot[0] - rt), y: ly0, w: Math.max(lx1, foot[0] + rt) - Math.min(lx0, foot[0] - rt), h: foot[1] + rb * eyB - ly0 };
    }

    // ---- 观众（左前，侧身面朝展品）
    if (visitor) {
      const X = -1.1, Z = 3.4, k = K(Z);
      const foot = P(X, 0, Z);
      const S = (dx, Y) => [foot[0] + dx * k, foot[1] - Y * k];
      const shape = (pts, fill) => { smoothPoly(g, pts.map(([dx, Y]) => S(dx, Y))); g.fillStyle = fill; g.fill(); };
      const grad = (col, x0, x1) => {
        const lg = g.createLinearGradient(foot[0] + x0 * k, 0, foot[0] + x1 * k, 0);
        lg.addColorStop(0, shade(col, -0.35)); lg.addColorStop(0.55, col); lg.addColorStop(1, shade(col, 0.2));
        return lg;
      };
      softFill(g, (c) => { c.beginPath(); c.ellipse(foot[0] + 0.1 * k, foot[1] + 0.01 * k, 0.34 * k, 0.07 * k, 0, 0, 7); }, 'rgba(0,0,0,0.6)', 9);
      const jeans = '#2f3d58', jacket = '#5d7fa6', skin = '#d4a284', hair = '#2a1c12';
      // 后腿、后脚
      shape([[-0.09, 0.95], [0.06, 0.95], [0.03, 0.5], [0.0, 0.1], [-0.1, 0.1], [-0.08, 0.5]], grad(jeans, -0.12, 0.08));
      shape([[-0.12, 0.0], [-0.12, 0.08], [0.02, 0.1], [0.1, 0.06], [0.11, 0.0]], '#d9d7d0');
      // 前腿（略向前迈）、前脚
      shape([[-0.02, 0.95], [0.12, 0.95], [0.12, 0.52], [0.16, 0.1], [0.06, 0.1], [0.02, 0.52]], grad(jeans, -0.02, 0.16));
      shape([[0.03, 0.0], [0.03, 0.08], [0.17, 0.1], [0.25, 0.06], [0.26, 0.0]], '#ecebe6');
      g.fillStyle = '#3b3b3b';
      for (const [x0, x1] of [[-0.12, 0.11], [0.03, 0.26]]) { const a = S(x0, 0.015), c = S(x1, 0); g.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); }
      // 夹克（侧面：背在左，胸在右）
      shape([[-0.06, 1.5], [-0.12, 1.42], [-0.14, 1.2], [-0.13, 0.9], [-0.14, 0.72], [0.14, 0.72], [0.13, 1.0], [0.15, 1.25], [0.13, 1.42], [0.05, 1.5]], grad(jacket, -0.14, 0.15));
      // 拉链和下摆
      g.strokeStyle = 'rgba(20,30,45,0.45)'; g.lineWidth = Math.max(1, 0.008 * k);
      g.beginPath(); g.moveTo(...S(0.13, 1.4)); g.quadraticCurveTo(...S(0.15, 1.05), ...S(0.135, 0.74)); g.stroke();
      g.fillStyle = shade(jacket, -0.25);
      { const a = S(-0.14, 0.78), c = S(0.14, 0.72); g.fillRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); }
      // 手臂：肩→肘→手，前臂微微向前
      shape([[-0.04, 1.46], [0.07, 1.46], [0.08, 1.15], [0.16, 0.92], [0.1, 0.88], [0.0, 1.12], [-0.05, 1.3]], grad(jacket, -0.06, 0.12));
      g.fillStyle = skin;
      g.beginPath(); g.ellipse(...S(0.145, 0.86), 0.04 * k, 0.05 * k, -0.4, 0, 7); g.fill();
      // 脖子、脸（侧脸朝右）
      shape([[-0.03, 1.47], [0.05, 1.47], [0.05, 1.6], [-0.03, 1.6]], shade(skin, -0.15));
      shape([[-0.07, 1.6], [-0.08, 1.7], [-0.02, 1.775], [0.07, 1.77], [0.105, 1.71], [0.115, 1.67], [0.135, 1.64], [0.11, 1.62], [0.105, 1.59], [0.08, 1.56], [0.02, 1.555]], grad(skin, -0.08, 0.13));
      // 头发（后脑和头顶）
      shape([[-0.095, 1.58], [-0.1, 1.7], [-0.05, 1.79], [0.05, 1.795], [0.1, 1.75], [0.07, 1.735], [0.02, 1.7], [-0.01, 1.64], [-0.04, 1.57]], hair);
      // 耳朵、眼、眉
      g.fillStyle = shade(skin, -0.2);
      g.beginPath(); g.ellipse(...S(0.0, 1.66), 0.018 * k, 0.03 * k, 0, 0, 7); g.fill();
      g.fillStyle = '#2b1d16';
      g.beginPath(); g.ellipse(...S(0.085, 1.68), 0.008 * k, 0.006 * k, 0, 0, 7); g.fill();
      g.fillRect(...S(0.07, 1.705), 0.035 * k, 0.006 * k);
      // 迎着展品那一侧的轮廓光
      g.save();
      g.globalCompositeOperation = 'screen';
      g.strokeStyle = 'rgba(255,228,190,0.28)'; g.lineWidth = Math.max(1, 0.012 * k);
      g.beginPath(); g.moveTo(...S(0.13, 1.42)); g.quadraticCurveTo(...S(0.16, 1.2), ...S(0.135, 0.8)); g.stroke();
      g.restore();
      boxes.person = bounds([S(-0.15, 1.8), S(0.27, 0.0)]);
    }

    layout = boxes;
    layout.floor = { x: -mx, y: BL[1], w: W + 2 * mx, h: H + my - BL[1] };
  }

  // ---------------------------------------------------------------- 每帧：晃动、颗粒、暗角
  const vignette = makeCanvas(W, H);
  {
    const g = vignette.getContext('2d');
    const r = Math.hypot(W, H) / 2;
    const vg = g.createRadialGradient(W / 2, H / 2, r * 0.45, W / 2, H / 2, r);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }
  const noise = makeCanvas(128, 128);
  {
    const g = noise.getContext('2d');
    const id = g.createImageData(128, 128);
    const r = rng(seed + 11);
    for (let i = 0; i < id.data.length; i += 4) {
      const v = 128 + r.normal() * 60;
      id.data[i] = id.data[i + 1] = id.data[i + 2] = v; id.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0);
  }
  const noisePattern = out.createPattern(noise, 'repeat');
  const gr = rng(seed + 99);

  const DEFS = [
    ['person', 'demo-person', 'person', 'HUMAN', 0.91],
    ['bench', 'demo-bench', 'bench', 'CHAIR', 0.86],
    ['plant', 'demo-plant', 'potted plant', 'PLANT', 0.82],
    ['lamp', 'demo-lamp', 'floor lamp', 'LAMP', 0.74],
    ['wallArt', 'demo-wall-art', 'painting', 'WALL_ART', 0.77],
    ['floor', 'demo-floor', 'floor', 'FLOOR', 0.9],
  ];

  let time = 0;
  const room = {
    canvas,
    width: W,
    height: H,
    exhibitId: exhibit?.id ?? null,
    artMissing,
    detections: [],
    artBox: null,
    /** 当前晃动参数（调试用） */
    pose: { dx: 0, dy: 0, rot: 0, zoom: 1 },
    update(dt = 0, t) {
      time = t ?? time + dt;
      render(time);
      return room;
    },
    setArtVisible(v) { showArt = !!v; buildBase(); render(time); },
    get artVisible() { return showArt; },
    setSway(v) { sway = !!v; render(time); },
    get swaying() { return sway; },
    dispose() { canvas.width = canvas.height = 1; base.width = base.height = 1; },
  };

  function render(t) {
    const a = sway ? 1 : 0;
    const dx = a * W * 0.009 * (0.6 * Math.sin(0.73 * t) + 0.3 * Math.sin(1.91 * t + 1.3) + 0.1 * Math.sin(4.7 * t + 0.4));
    const dy = a * H * 0.008 * (0.6 * Math.sin(0.61 * t + 2.1) + 0.3 * Math.sin(1.57 * t + 0.2) + 0.1 * Math.sin(5.3 * t + 1.1));
    const rot = a * 0.0105 * (0.7 * Math.sin(0.43 * t + 0.5) + 0.3 * Math.sin(1.33 * t + 2.2));
    const zoom = 1 + a * (0.012 + 0.01 * Math.sin(0.29 * t + 0.7));
    room.pose = { dx, dy, rot, zoom };

    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalCompositeOperation = 'source-over';
    out.globalAlpha = 1;
    out.translate(W / 2 + dx, H / 2 + dy);
    out.rotate(rot);
    out.scale(zoom, zoom);
    out.drawImage(base, -base.width / 2, -base.height / 2);
    out.setTransform(1, 0, 0, 1, 0, 0);
    if (grain) {
      out.globalAlpha = 0.07;
      out.globalCompositeOperation = 'overlay';
      out.translate(-gr() * 128, -gr() * 128);
      out.fillStyle = noisePattern;
      out.fillRect(0, 0, W + 128, H + 128);
      out.setTransform(1, 0, 0, 1, 0, 0);
      out.globalAlpha = 1;
    }
    out.globalCompositeOperation = 'source-over';
    out.drawImage(vignette, 0, 0);

    // 帧坐标的框 → 晃动后的归一化框
    const c = Math.cos(rot) * zoom, s = Math.sin(rot) * zoom;
    const map = (x, y) => {
      const rx = x - W / 2, ry = y - H / 2;
      return [W / 2 + dx + c * rx - s * ry, H / 2 + dy + s * rx + c * ry];
    };
    const toNorm = (b) => {
      const bb = bounds([map(b.x, b.y), map(b.x + b.w, b.y), map(b.x + b.w, b.y + b.h), map(b.x, b.y + b.h)]);
      return clampBox({ x: bb.x / W, y: bb.y / H, w: bb.w / W, h: bb.h / H });
    };
    const dets = [];
    for (const [key, id, label, semantic, score] of DEFS) {
      const b = layout[key];
      if (!b) continue;
      const box = toNorm(b);
      if (box.w < 0.01 || box.h < 0.01) continue;
      dets.push({ id, label, semantic, score, box });
    }
    room.detections = dets;
    room.artBox = layout.art ? toNorm(layout.art) : null;
  }

  buildBase();
  render(0);
  return room;
}
