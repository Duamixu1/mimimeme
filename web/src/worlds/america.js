// 美国 · 1850 年前后新英格兰农舍的冬日客厅，一场「拼布聚会」（quilting bee）。
// 展品：大都会艺术博物馆美国馆《猫纹贴布被》（Cat quilt，约 1850）：白棉底上红绿两色贴布，
// 郁金香、心、小鸟、坐着的小猫、中间一个大圆轮。
// 观众站在客厅里：中间一架绷架上绷着正在缝的这床被子，几位女人围坐着缝，铸铁火炉暖光，
// 编织地毯，油灯，窗外下雪的田野和红谷仓，壁炉台上的钟和陶罐，一只猫睡在火炉边。
import * as THREE from 'three';
import { toon, skyDome, inkAll } from '../core/style.js';
import { part, merge, between, canvasTex, grain, glowPoints, catGeometry, createEmitter, disposeOnce, rng } from './_shared-west.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const cyl = (rt, rb, h, seg = 10, hs = 1, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, hs, open);
const sph = (r, ws = 12, hs = 8, ...rest) => new THREE.SphereGeometry(r, ws, hs, ...rest);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

export const QUILT_RED = '#b8322f';
export const QUILT_GREEN = '#3f7a3a';
const INK_SOFT = { thickness: 0.006, color: '#3a281c' };
const C = {
  red: QUILT_RED, green: QUILT_GREEN, cotton: '#f3ead6', cream: '#efe3c6',
  pine: '#b9874f', pineDark: '#8a5e34', wood: '#6e4a30', woodDark: '#4a3020',
  trim: '#5d7a72', iron: '#2c2a29', brick: '#9a4a36', skin: '#f0c9a6', hair: '#4a3020',
};

// ───────────────────────── 贴布图案（被面和飞出来的布片共用） ─────────────────────────

function heartPath(g) {
  g.beginPath();
  g.moveTo(0, 0.9);
  g.bezierCurveTo(-0.15, 0.7, -1.0, 0.25, -1.0, -0.3);
  g.bezierCurveTo(-1.0, -0.8, -0.35, -1.0, 0, -0.55);
  g.bezierCurveTo(0.35, -1.0, 1.0, -0.8, 1.0, -0.3);
  g.bezierCurveTo(1.0, 0.25, 0.15, 0.7, 0, 0.9);
  g.closePath();
}
function tulipPath(g) {
  // 五瓣扇形郁金香（被子四角的大花），单位尺寸约 [-1,1]，花朝 -y（画布向上）
  g.beginPath();
  g.moveTo(-0.25, 0.75);
  g.quadraticCurveTo(-0.95, 0.35, -1.0, -0.55); g.quadraticCurveTo(-0.7, -0.2, -0.55, 0.05);
  g.quadraticCurveTo(-0.65, -0.6, -0.45, -1.0); g.quadraticCurveTo(-0.25, -0.45, -0.18, -0.1);
  g.quadraticCurveTo(-0.15, -0.75, 0, -1.05); g.quadraticCurveTo(0.15, -0.75, 0.18, -0.1);
  g.quadraticCurveTo(0.25, -0.45, 0.45, -1.0); g.quadraticCurveTo(0.65, -0.6, 0.55, 0.05);
  g.quadraticCurveTo(0.7, -0.2, 1.0, -0.55); g.quadraticCurveTo(0.95, 0.35, 0.25, 0.75);
  g.closePath();
}
function birdPath(g) {
  g.beginPath();
  g.moveTo(0.95, -0.25); g.lineTo(0.62, -0.32);
  g.bezierCurveTo(0.55, -0.62, 0.15, -0.62, 0.1, -0.3);
  g.bezierCurveTo(-0.1, -0.1, -0.45, -0.1, -0.7, -0.35);
  g.lineTo(-1.0, -0.55); g.lineTo(-0.9, -0.15); g.lineTo(-1.0, 0.15);
  g.bezierCurveTo(-0.6, 0.0, -0.4, 0.4, 0.0, 0.42);
  g.bezierCurveTo(0.45, 0.42, 0.62, 0.05, 0.6, -0.12);
  g.closePath();
}
function catPath(g) {
  // 坐着的小猫剪影（被面上的那种），面朝右
  g.beginPath();
  g.moveTo(-0.45, 0.95);
  g.bezierCurveTo(-0.75, 0.6, -0.7, 0.0, -0.3, -0.25);
  g.bezierCurveTo(-0.32, -0.45, -0.3, -0.6, -0.25, -0.72);
  g.lineTo(-0.22, -1.0); g.lineTo(-0.05, -0.8);
  g.lineTo(0.12, -0.82); g.lineTo(0.25, -1.0); g.lineTo(0.28, -0.7);
  g.bezierCurveTo(0.38, -0.5, 0.3, -0.3, 0.2, -0.25);
  g.bezierCurveTo(0.45, 0.05, 0.55, 0.6, 0.35, 0.95);
  g.closePath();
}
function catTailPath(g) {
  g.beginPath();
  g.moveTo(0.3, 0.92); g.bezierCurveTo(0.9, 0.95, 0.95, 0.4, 0.7, 0.2);
  g.lineTo(0.62, 0.3); g.bezierCurveTo(0.8, 0.5, 0.7, 0.8, 0.3, 0.8); g.closePath();
}
function pearPath(g) {
  g.beginPath();
  g.moveTo(0, -1.0);
  g.bezierCurveTo(0.25, -0.95, 0.25, -0.4, 0.45, 0.0);
  g.bezierCurveTo(0.75, 0.55, 0.45, 1.0, 0, 1.0);
  g.bezierCurveTo(-0.45, 1.0, -0.75, 0.55, -0.45, 0.0);
  g.bezierCurveTo(-0.25, -0.4, -0.25, -0.95, 0, -1.0);
  g.closePath();
}
function starFlowerPath(g) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.42 : 1; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  g.closePath();
}
const MOTIFS = { heart: heartPath, tulip: tulipPath, bird: birdPath, cat: catPath, pear: pearPath, star: starFlowerPath };

function motif(g, name, x, y, s, color, { rot = 0, flip = false, sy = 1 } = {}) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(flip ? -s : s, s * sy);
  g.fillStyle = color;
  MOTIFS[name](g); g.fill();
  if (name === 'cat') { catTailPath(g); g.fill(); }
  g.restore();
}

// 「贴布」的针脚：沿形状内缩一圈白色虚线
function stitchOutline(g, name, x, y, s, { rot = 0, flip = false, inset = 0.86, color = 'rgba(255,250,235,0.9)', width = 1.5, dash = [3, 3] } = {}) {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale((flip ? -s : s) * inset, s * inset);
  g.setLineDash(dash.map(d => d / (s * inset))); g.lineWidth = width / (s * inset); g.strokeStyle = color;
  MOTIFS[name](g); g.stroke();
  g.restore();
}

// 树（被子四角附近那种分层下垂的绿树）
function drawTree(g, x, y, s, color, flipY = false) {
  g.save(); g.translate(x, y); g.scale(s, flipY ? -s : s);
  g.fillStyle = color;
  g.fillRect(-0.12, -0.2, 0.24, 1.2);
  for (let k = 0; k < 4; k++) {
    const yy = -0.9 + k * 0.28, w = 0.45 + k * 0.17;
    g.beginPath(); g.moveTo(0, yy - 0.2); g.quadraticCurveTo(w, yy, w * 1.05, yy + 0.28); g.quadraticCurveTo(w * 0.5, yy + 0.08, 0, yy + 0.1);
    g.quadraticCurveTo(-w * 0.5, yy + 0.08, -w * 1.05, yy + 0.28); g.quadraticCurveTo(-w, yy, 0, yy - 0.2); g.fill();
  }
  g.restore();
}

function leaf(g, x, y, len, ang, color) {
  g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = color;
  g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.28, len, 0); g.quadraticCurveTo(len * 0.5, len * 0.28, 0, 0); g.fill();
  g.restore();
}

// 被面：按原作（MMA 美国馆《猫纹贴布被》）的布局画在 538×624 的坐标里
function quiltTexture() {
  const W = 1076, H = 1248;
  return canvasTex(W, H, (g) => {
    const R = rng(1850);
    g.fillStyle = C.cotton; g.fillRect(0, 0, W, H);
    grain(g, W, H, 10, 3);
    // 棉布的经纬
    g.globalAlpha = 0.06; g.fillStyle = '#7a6a50';
    for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
    for (let x = 0; x < W; x += 3) g.fillRect(x, 0, 1, H);
    g.globalAlpha = 1;
    g.save(); g.scale(2, 2);
    const red = C.red, green = C.green;
    // 绗缝线：斜向方格（大部分已经缝好，右下还只有铅笔线）
    g.save();
    g.lineWidth = 0.6;
    for (let k = -700; k < 700; k += 14) {
      for (const dir of [1, -1]) {
        g.beginPath(); g.moveTo(k, 0); g.lineTo(k + dir * 624, 624);
        g.strokeStyle = 'rgba(150,130,100,0.28)'; g.setLineDash([2.2, 1.6]); g.stroke();
      }
    }
    g.restore();
    // 边框
    g.strokeStyle = red; g.lineWidth = 4; g.strokeRect(4, 4, 530, 616);
    // 两侧的波浪藤蔓 + 垂挂的红花
    for (const side of [0, 1]) {
      const x0 = side ? 538 - 62 : 62;
      g.strokeStyle = green; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath();
      for (let y = 95; y <= 530; y += 4) { const x = x0 + Math.sin((y - 95) / 435 * Math.PI * 4) * 22; y === 95 ? g.moveTo(x, y) : g.lineTo(x, y); }
      g.stroke();
      for (let k = 0; k < 8; k++) {
        const y = 118 + k * 54, x = x0 + Math.sin((y - 95) / 435 * Math.PI * 4) * 22;
        const out = (k % 2 ? 1 : -1);
        leaf(g, x, y, 22, out > 0 ? -0.5 : Math.PI + 0.5, green);
        g.strokeStyle = green; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + out * 18, y + 4, x + out * 26, y + 18); g.stroke();
        motif(g, 'tulip', x + out * 27, y + 30, 15, red, { rot: Math.PI + out * 0.15, sy: 1.3 });
      }
    }
    // 四角的大郁金香
    for (const [x, y, up] of [[62, 56, 1], [476, 56, 1], [62, 572, -1], [476, 572, -1]]) {
      g.strokeStyle = green; g.lineWidth = 7; g.beginPath(); g.moveTo(x, y + up * 30); g.lineTo(x, y + up * 50); g.stroke();
      leaf(g, x, y + up * 40, 34, up > 0 ? 0.6 : -0.6, green); leaf(g, x, y + up * 40, 34, up > 0 ? Math.PI - 0.6 : Math.PI + 0.6, green);
      motif(g, 'tulip', x, y, 40, red, { rot: up > 0 ? 0 : Math.PI });
      g.fillStyle = green; g.beginPath(); g.ellipse(x, y + up * 28, 14, 7, 0, 0, Math.PI * 2); g.fill();
    }
    // 上下中间：绿心套红心
    for (const [y, up] of [[78, 1], [548, -1]]) {
      g.save(); g.translate(269, y); g.scale(55, up * 52); heartPath(g); g.restore();
      g.strokeStyle = green; g.lineWidth = 9; g.stroke();
      g.save(); g.translate(269, y + up * 4); g.scale(30, up * 30); heartPath(g); g.restore();
      g.strokeStyle = red; g.lineWidth = 7; g.stroke();
      g.strokeStyle = red; g.lineWidth = 6; g.beginPath(); g.moveTo(269, y - up * 24); g.lineTo(269, y + up * 22); g.stroke();
      motif(g, 'star', 269, y - up * 62, 7, red);
    }
    // 四棵绿树
    drawTree(g, 128, 92, 34, green, true); drawTree(g, 410, 92, 34, green, true);
    drawTree(g, 128, 536, 34, green); drawTree(g, 410, 536, 34, green);
    // 中央大圆轮
    const cx = 269, cy = 312;
    // 圆轮连向四角的斜茎，末端是红心
    for (const [ex, ey] of [[190, 112], [348, 112], [190, 512], [348, 512]]) {
      g.strokeStyle = green; g.lineWidth = 6; g.beginPath(); g.moveTo(cx + (ex - cx) * 0.38, cy + (ey - cy) * 0.38); g.lineTo(ex, ey); g.stroke();
      for (let k = 1; k < 4; k++) { const t = 0.42 + k * 0.15, lx = cx + (ex - cx) * t, ly = cy + (ey - cy) * t; leaf(g, lx, ly, 16, Math.atan2(ey - cy, ex - cx) + (k % 2 ? 0.9 : -0.9), green); }
      motif(g, 'heart', ex, ey + (ey < cy ? -8 : 8), 17, red, { rot: ey < cy ? Math.PI : 0 });
    }
    g.strokeStyle = green; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy, 96, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      g.save(); g.translate(cx, cy); g.rotate(a);
      g.strokeStyle = i % 2 ? green : red; g.lineWidth = i % 2 ? 5 : 7;
      g.beginPath(); g.ellipse(46, 0, 38, i % 2 ? 6 : 9, 0, 0, Math.PI * 2); g.stroke();
      g.restore();
    }
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2 + 0.1;
      g.strokeStyle = i % 2 ? green : red; g.lineWidth = 5;
      g.beginPath(); g.arc(cx + Math.cos(a) * 80, cy + Math.sin(a) * 80, 7, 0, Math.PI * 2); g.stroke();
    }
    g.fillStyle = red; g.beginPath(); g.arc(cx, cy, 9, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.cotton; g.beginPath(); g.arc(cx, cy, 3.5, 0, Math.PI * 2); g.fill();
    // 圆轮四周：小猫、小鸟、心、梨形、小花
    const cats = [[247, 160, green, false], [292, 160, red, true], [404, 282, red, true], [128, 362, red, false], [150, 402, green, false], [178, 432, green, true], [246, 462, red, false], [292, 462, green, true]];
    cats.forEach(([x, y, c, f]) => motif(g, 'cat', x, y, 15, c, { flip: f }));
    for (const [x, y, f] of [[116, 166, false], [404, 166, true], [118, 492, false], [418, 470, true]]) motif(g, 'bird', x, y, 24, green, { flip: f });
    for (const [x, y, r] of [[112, 212, 0.3], [418, 206, -0.3], [118, 412, 0.4], [414, 412, -0.4]]) {
      motif(g, 'heart', x - 9, y, 15, red, { rot: Math.PI + r }); motif(g, 'heart', x + 9, y + 4, 15, red, { rot: Math.PI - r + 0.6 });
    }
    for (const [x, y, c, r] of [[186, 196, red, -0.5], [352, 196, green, 0.5], [184, 428, green, 0.5], [350, 432, red, -0.5], [148, 236, green, -0.9], [390, 236, green, 0.9], [150, 268, red, -1.2], [392, 352, green, 1.2]]) motif(g, 'pear', x, y, 16, c, { rot: r });
    for (let k = 0; k < 22; k++) {
      const x = 100 + R() * 338, y = 110 + R() * 404;
      if (Math.hypot(x - cx, y - cy) < 115) continue;
      motif(g, 'star', x, y, 5 + R() * 2, R() < 0.75 ? red : green, { rot: R() });
    }
    // 贴布的细针脚（在红绿布的边上若隐若现）
    g.restore();
    // 粉笔/铅笔画好的绗缝线（还没缝的部分）
    g.strokeStyle = 'rgba(90,110,150,0.25)'; g.lineWidth = 1;
    for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(538, 1248 - 140, 60 + k * 40, Math.PI, Math.PI * 1.5); g.stroke(); }
  });
}

// 飞出来的布片：形状 + 内缩一圈白色针脚 + 布纹，透明背景
function patchTexture(name, color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const s = name === 'cat' ? 100 : name === 'bird' ? 112 : 104;
    motif(g, name, w / 2, h / 2, s, color);
    // 布纹
    g.save(); g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.12; g.fillStyle = '#000';
    for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    g.globalAlpha = 0.08; for (let x = 0; x < w; x += 3) g.fillRect(x, 0, 1, h);
    g.globalAlpha = 0.25; g.fillStyle = '#fff';
    const R = rng(name.length * 13);
    for (let i = 0; i < 40; i++) g.fillRect(R() * w, R() * h, 2, 2);
    g.restore();
    stitchOutline(g, name, w / 2, h / 2, s, { inset: 0.84, width: 4, dash: [9, 7] });
  });
}

// ───────────────────────── 屋里的贴图 ─────────────────────────

function floorTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(5);
    const n = 7, bw = w / n;
    for (let i = 0; i < n; i++) {
      const c = new THREE.Color(C.pine).offsetHSL((R() - 0.5) * 0.02, (R() - 0.5) * 0.1, (R() - 0.5) * 0.1);
      g.fillStyle = c.getStyle(); g.fillRect(i * bw, 0, bw, h);
      g.strokeStyle = 'rgba(90,55,25,0.25)'; g.lineWidth = 1.5;
      for (let k = 0; k < 5; k++) {
        const x = i * bw + 6 + R() * (bw - 12);
        g.beginPath(); g.moveTo(x, 0);
        for (let y = 0; y <= h; y += 32) g.lineTo(x + Math.sin(y / 60 + k) * 3, y);
        g.stroke();
      }
      if (R() < 0.6) { g.fillStyle = 'rgba(80,45,20,0.45)'; g.beginPath(); g.ellipse(i * bw + bw / 2, R() * h, 4, 7, 0, 0, Math.PI * 2); g.fill(); }
      const cut = R() * h;
      g.fillStyle = 'rgba(50,30,15,0.7)'; g.fillRect(i * bw, cut, bw, 2);
      g.fillStyle = 'rgba(40,25,10,0.8)'; g.fillRect(i * bw, 0, 2.5, h);
      g.fillStyle = '#2a1a10'; for (const y of [cut - 8, cut + 10]) { g.fillRect(i * bw + 6, y, 3, 3); g.fillRect(i * bw + bw - 9, y, 3, 3); }
    }
    grain(g, w, h, 10, 9);
  }, { repeat: [4, 3.5] });
}

// 墙：石灰白墙 + 红绿模版印花饰带（New England 的 stencil）+ 漆过的护墙板
function wallTexture() {
  return canvasTex(512, 640, (g, w, h) => {
    const R = rng(7);
    const Y = m => h - m / 2.5 * h; // 米 → 像素（从地面量）
    g.fillStyle = C.cream; g.fillRect(0, 0, w, h);
    grain(g, w, h, 9, 4);
    // 竖向的花藤印花
    for (const x0 of [w * 0.25, w * 0.75]) {
      g.strokeStyle = 'rgba(63,122,58,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, Y(2.1)); g.lineTo(x0, Y(1.0)); g.stroke();
      for (let y = Y(2.08); y < Y(1.0); y += 56) {
        motif(g, 'tulip', x0, y, 8, 'rgba(184,50,47,0.85)');
        leaf(g, x0, y + 24, 14, 0.5, 'rgba(63,122,58,0.85)'); leaf(g, x0, y + 24, 14, Math.PI - 0.5, 'rgba(63,122,58,0.85)');
      }
    }
    // 顶部饰带：垂花 + 铃形 + 心
    g.fillStyle = C.green; g.fillRect(0, Y(2.5), w, Y(2.42) - Y(2.5));
    for (let i = 0; i < 4; i++) {
      const x = i * w / 4 + w / 8;
      g.strokeStyle = C.green; g.lineWidth = 5;
      g.beginPath(); g.moveTo(x - w / 8, Y(2.36)); g.quadraticCurveTo(x, Y(2.18), x + w / 8, Y(2.36)); g.stroke();
      motif(g, 'pear', x, Y(2.245), 10, C.red, { sy: 0.85 });
      motif(g, 'star', x, Y(2.15), 4, C.red);
      motif(g, 'star', x - w / 8, Y(2.36), 7, C.red);
      leaf(g, x - 24, Y(2.25), 14, 2.6, C.green); leaf(g, x + 24, Y(2.25), 14, 0.5, C.green);
    }
    // 护墙板
    const wain = new THREE.Color(C.trim);
    g.fillStyle = wain.getStyle(); g.fillRect(0, Y(0.92), w, h - Y(0.92));
    for (let x = 0; x < w; x += w / 4) { g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x, Y(0.85), 3, h); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 3, Y(0.85), 2, h); }
    g.fillStyle = new THREE.Color(C.trim).multiplyScalar(0.75).getStyle(); g.fillRect(0, Y(0.95), w, Y(0.85) - Y(0.95));
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, Y(0.95), w, 3);
    g.fillStyle = new THREE.Color(C.trim).multiplyScalar(0.6).getStyle(); g.fillRect(0, Y(0.14), w, h - Y(0.14));
    void R;
  });
}

function rugTexture(rings, seed) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed);
    g.clearRect(0, 0, w, h);
    const pal = rings;
    const n = 22;
    for (let i = 0; i < n; i++) {
      const k = 1 - i / n;
      const rx = (w / 2 - 2) * k, ry = (h / 2 - 2) * k;
      const col = pal[(i + Math.floor(R() * 1.3)) % pal.length];
      g.fillStyle = col; g.beginPath(); g.ellipse(w / 2, h / 2, rx, ry, 0, 0, Math.PI * 2); g.fill();
      // 辫子纹：一圈斜短线
      const steps = Math.max(12, Math.floor(110 * k));
      g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2;
      for (let s = 0; s < steps; s++) {
        const a = s / steps * Math.PI * 2;
        const x1 = w / 2 + Math.cos(a) * rx * 0.985, y1 = h / 2 + Math.sin(a) * ry * 0.985;
        const x2 = w / 2 + Math.cos(a + 0.6 / steps * 6) * rx * 0.93, y2 = h / 2 + Math.sin(a + 0.6 / steps * 6) * ry * 0.93;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      }
    }
    grain(g, w, h, 18, seed);
  });
}

function paintingTexture() {
  // 壁炉上方的民间风景画：农场、山、树
  return canvasTex(384, 256, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.6); sky.addColorStop(0, '#8fb0c8'); sky.addColorStop(1, '#e8dcc0');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6a8a5a'; g.beginPath(); g.moveTo(0, 140); g.quadraticCurveTo(90, 90, 180, 130); g.quadraticCurveTo(280, 80, 384, 120); g.lineTo(384, 256); g.lineTo(0, 256); g.fill();
    g.fillStyle = '#8aa060'; g.fillRect(0, 170, w, 90);
    g.fillStyle = '#efe4cc'; g.fillRect(150, 130, 70, 45); g.fillStyle = '#5a3a2a'; g.beginPath(); g.moveTo(145, 132); g.lineTo(185, 108); g.lineTo(225, 132); g.fill();
    g.fillStyle = '#a8382a'; g.fillRect(250, 140, 60, 38); g.fillStyle = '#4a3a30'; g.beginPath(); g.moveTo(245, 142); g.lineTo(280, 118); g.lineTo(315, 142); g.fill();
    for (const x of [60, 100, 340]) { g.fillStyle = '#4a3a24'; g.fillRect(x - 3, 150, 6, 30); g.fillStyle = '#3f6a3a'; g.beginPath(); g.arc(x, 140, 22, 0, Math.PI * 2); g.fill(); }
    g.strokeStyle = '#d8c8a0'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 210); g.quadraticCurveTo(200, 190, 384, 220); g.stroke();
    grain(g, w, h, 12, 2);
  });
}

function samplerTexture() {
  // 刺绣样本（字母 + 房子 + 心 + 落款年份）
  return canvasTex(256, 320, (g, w, h) => {
    g.fillStyle = '#e9dfc4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = C.green; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
    for (let x = 18; x < w - 18; x += 16) motif(g, 'star', x, 18, 4, C.red);
    g.fillStyle = '#2f3f5f'; g.font = 'bold 22px Georgia, serif'; g.textAlign = 'center';
    g.fillText('A B C D E F G', w / 2, 60); g.fillText('H I J K L M N', w / 2, 88); g.fillText('O P Q R S T U', w / 2, 116);
    g.fillStyle = C.red; g.fillText('V W X Y Z & 1850', w / 2, 144);
    g.fillStyle = '#a8382a'; g.fillRect(90, 190, 76, 52); g.fillStyle = '#4a3a30'; g.beginPath(); g.moveTo(84, 192); g.lineTo(128, 160); g.lineTo(172, 192); g.fill();
    g.fillStyle = '#f0e0b0'; g.fillRect(120, 210, 16, 32);
    motif(g, 'heart', 50, 215, 14, C.red, { rot: Math.PI }); motif(g, 'heart', 206, 215, 14, C.red, { rot: Math.PI });
    for (const x of [40, 216]) { motif(g, 'tulip', x, 262, 14, C.red); leaf(g, x, 278, 14, 0.5, C.green); leaf(g, x, 278, 14, Math.PI - 0.5, C.green); }
    g.fillStyle = '#2f3f5f'; g.font = 'italic 15px Georgia, serif'; g.fillText('Mary Ann her work', w / 2, 290);
  });
}

function dialTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#f2ead8'; g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2a2018'; g.lineWidth = 2; g.stroke();
    g.fillStyle = '#2a2018'; g.font = 'bold 13px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const nums = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    nums.forEach((n, i) => { const a = i / 12 * Math.PI * 2 - Math.PI / 2; g.fillText(n, 64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48); });
    g.strokeStyle = '#2a2018'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 20, 64 + 8); g.stroke(); // 三点半
    g.lineWidth = 2; g.beginPath(); g.moveTo(64, 64); g.lineTo(64, 64 + 36); g.stroke();
  });
}

function clockGlassTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#a8382a'; g.fillRect(40, 60, 48, 36); g.fillStyle = '#3a2a20'; g.beginPath(); g.moveTo(34, 62); g.lineTo(64, 38); g.lineTo(94, 62); g.fill();
    g.fillStyle = '#3f6a3a'; g.beginPath(); g.arc(20, 80, 16, 0, Math.PI * 2); g.arc(108, 76, 18, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c9a050'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  });
}

function crockTexture() {
  // 盐釉灰陶 + 钴蓝花
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#bdb6a6'; g.fillRect(0, 0, w, h);
    grain(g, w, h, 24, 6);
    g.strokeStyle = '#2b4a8a'; g.fillStyle = '#2b4a8a'; g.lineWidth = 4;
    const x = w * 0.75, y = h * 0.5;
    g.beginPath(); g.moveTo(x, y + 30); g.quadraticCurveTo(x - 10, y, x, y - 22); g.stroke();
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * 9, y - 26 + Math.sin(a) * 9, 7, 4, a, 0, Math.PI * 2); g.fill(); }
    leaf(g, x, y + 10, 20, 0.4, '#2b4a8a'); leaf(g, x, y + 4, 20, Math.PI - 0.4, '#2b4a8a');
    g.fillStyle = '#2b4a8a'; g.font = 'bold 18px Georgia'; g.fillText('2', x - 40, y + 8);
  }, { wrap: true });
}

function grilleTexture() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#1a1210'; g.fillRect(0, 0, w, h);
    for (let x = 6; x < w - 4; x += 9) {
      const grd = g.createLinearGradient(0, 8, 0, h - 8);
      grd.addColorStop(0, '#ff9a3a'); grd.addColorStop(1, '#ffd070');
      g.fillStyle = grd; g.fillRect(x, 10, 4, h - 20);
    }
  });
}

function frostTexture() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      const rg = g.createRadialGradient(x, y, 0, x, y, w * 0.55);
      rg.addColorStop(0, 'rgba(255,255,255,0.75)'); rg.addColorStop(0.5, 'rgba(240,246,255,0.25)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, w, h);
    }
    const lg = g.createLinearGradient(0, h, 0, h * 0.7); lg.addColorStop(0, 'rgba(255,255,255,0.6)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);
  });
}

function snowflakeTexture() {
  return canvasTex(32, 32, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.7)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
}

function barnTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#9a3328'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x, 0, 1.5, h); }
    grain(g, w, h, 14, 4);
  }, { wrap: true });
}

// ───────────────────────── 几何：家具、炉子、人 ─────────────────────────

function ladderChair(seat = '#c9a25e', wood = C.wood) {
  const P = [];
  for (const x of [-0.19, 0.19]) {
    P.push(part(cyl(0.02, 0.018, 0.45, 6), wood, { p: [x, 0.225, 0.17] }));
    P.push(part(cyl(0.022, 0.02, 1.02, 6), wood, { p: [x, 0.51, -0.17] }));
    P.push(part(sph(0.028, 6, 5), wood, { p: [x, 1.03, -0.17] }));
  }
  P.push(part(box(0.42, 0.04, 0.4), seat, { p: [0, 0.455, 0] }));
  for (let k = 0; k < 3; k++) P.push(part(box(0.38, 0.06, 0.018), wood, { p: [0, 0.65 + k * 0.13, -0.17], r: [0.06, 0, 0] }));
  for (const z of [0.17, -0.17]) P.push(part(cyl(0.012, 0.012, 0.38, 5), wood, { p: [0, 0.15, z], r: [0, 0, Math.PI / 2] }));
  for (const x of [-0.19, 0.19]) P.push(part(cyl(0.012, 0.012, 0.34, 5), wood, { p: [x, 0.13, 0], r: [Math.PI / 2, 0, 0] }));
  return merge(P);
}

function rockingChair() {
  const P = [];
  const wood = '#5a3a24';
  for (const x of [-0.21, 0.21]) {
    P.push(part(cyl(0.02, 0.02, 0.42, 6), wood, { p: [x, 0.27, 0.18] }));
    P.push(part(cyl(0.022, 0.022, 1.1, 6), wood, { p: [x, 0.6, -0.18], r: [-0.12, 0, 0] }));
    const rk = new THREE.CatmullRomCurve3([V(x, 0.1, -0.42), V(x, 0.02, -0.15), V(x, 0.02, 0.15), V(x, 0.1, 0.42)]);
    P.push(part(new THREE.TubeGeometry(rk, 12, 0.02, 5), wood));
    P.push(part(cyl(0.02, 0.02, 0.06, 5), wood, { p: [x, 0.05, 0.18] }));
    P.push(part(cyl(0.02, 0.02, 0.06, 5), wood, { p: [x, 0.05, -0.18] }));
    P.push(part(cyl(0.018, 0.018, 0.36, 6), wood, { p: [x, 0.66, 0.02], r: [Math.PI / 2, 0, 0] }));
  }
  P.push(part(box(0.46, 0.05, 0.44), '#c9a25e', { p: [0, 0.46, 0] }));
  P.push(part(box(0.5, 0.08, 0.05), wood, { p: [0, 1.12, -0.25] }));
  for (let k = 0; k < 6; k++) P.push(part(cyl(0.01, 0.01, 0.62, 4), wood, { p: [-0.15 + k * 0.06, 0.8, -0.215], r: [-0.12, 0, 0] }));
  // 搭在椅背上的一块红绿小被
  P.push(part(box(0.44, 0.5, 0.02), C.red, { p: [0, 0.82, -0.24], r: [-0.12, 0, 0] }));
  P.push(part(box(0.44, 0.06, 0.025), C.green, { p: [0, 0.62, -0.215], r: [-0.12, 0, 0] }));
  return merge(P);
}

// 坐着的 1850 年代妇人：长裙、围裙、白领子、中分发髻（或白帽）
function seatedWoman(mat, o) {
  const dress = o.dress, apron = o.apron || '#efe8d8';
  const root = new THREE.Group();
  const L = [];
  L.push(part(cyl(0.17, 0.4, 0.62, 16), dress, { p: [0, 0.31, 0.08], s: [1, 1, 1.12] }));
  L.push(part(sph(1, 12, 8), dress, { p: [0, 0.52, 0.16], s: [0.21, 0.09, 0.26] }));
  L.push(part(box(0.32, 0.46, 0.02), apron, { p: [0, 0.3, 0.42], r: [-0.42, 0, 0] }));
  L.push(part(box(0.3, 0.02, 0.24), apron, { p: [0, 0.57, 0.24] }));
  for (const x of [-0.08, 0.08]) L.push(part(sph(1, 8, 6), '#1e1814', { p: [x, 0.03, 0.5], s: [0.045, 0.03, 0.08] }));
  root.add(new THREE.Mesh(merge(L), mat));
  const upper = new THREE.Group();
  upper.position.set(0, 0.6, 0.02);
  root.add(upper);
  const U = [];
  U.push(part(cyl(0.15, 0.13, 0.36, 14), dress, { p: [0, 0.18, 0], s: [1, 1, 0.78] }));
  U.push(part(sph(1, 12, 8), dress, { p: [0, 0.34, 0], s: [0.175, 0.08, 0.13] }));
  U.push(part(box(0.18, 0.2, 0.02), apron, { p: [0, 0.14, 0.1], r: [-0.05, 0, 0] }));
  U.push(part(cyl(0.125, 0.125, 0.025, 16), '#f8f4ea', { p: [0, 0.39, 0.01], s: [1, 1, 0.85] }));
  U.push(part(cyl(0.04, 0.045, 0.09, 8), C.skin, { p: [0, 0.44, 0] }));
  U.push(part(sph(0.095, 14, 10), C.skin, { p: [0, 0.555, 0.01], s: [0.92, 1.05, 0.98] }));
  // 眼睛和脸颊（民间画式的点点）
  for (const x of [-0.032, 0.032]) {
    U.push(part(sph(0.011, 6, 4), '#2a1a12', { p: [x, 0.565, 0.088] }));
    U.push(part(sph(0.018, 6, 4), '#e89a8a', { p: [x * 1.55, 0.528, 0.078], s: [1, 0.7, 0.4] }));
  }
  U.push(part(sph(0.012, 5, 4), '#e0a888', { p: [0, 0.548, 0.098] }));
  if (o.cap) {
    U.push(part(new THREE.SphereGeometry(0.112, 14, 10, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.62), '#f6f2e8', { p: [0, 0.575, -0.01] }));
    U.push(part(new THREE.TorusGeometry(0.1, 0.018, 5, 18), '#f6f2e8', { p: [0, 0.6, 0.02], r: [Math.PI / 2 - 0.5, 0, 0] }));
    U.push(part(new THREE.SphereGeometry(0.103, 14, 10, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.55), '#c8c0b8', { p: [0, 0.563, -0.004] }));
  } else {
    U.push(part(new THREE.SphereGeometry(0.104, 14, 10, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.6), o.hair || C.hair, { p: [0, 0.565, -0.005] }));
    U.push(part(sph(0.052, 10, 8), o.hair || C.hair, { p: [0, 0.54, -0.1] }));
    U.push(part(box(0.006, 0.004, 0.09), '#f0c9a6', { p: [0, 0.665, 0.04], r: [0.5, 0, 0] }));
  }
  upper.add(new THREE.Mesh(merge(U), mat));
  const arms = {};
  for (const side of ['L', 'R']) {
    const cfg = o['arm' + side] || {};
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(side === 'L' ? 0.165 : -0.165, 0.33, 0);
    const A = [];
    A.push(part(cyl(0.045, 0.038, 0.27, 8), dress, { p: [0, -0.135, 0] }));
    const e = cfg.elbow ?? 0.9;
    const d = V(0, -Math.cos(e), Math.sin(e));
    const el = V(0, -0.26, 0), hd = el.clone().addScaledVector(d, 0.24);
    A.push(part(sph(0.04, 8, 6), dress, { p: el }));
    A.push(between(l => cyl(0.036, 0.03, l, 8), dress, el, hd));
    A.push(part(cyl(0.034, 0.034, 0.03, 8), '#f8f4ea', { p: el.clone().addScaledVector(d, 0.22), dir: d }));
    A.push(part(sph(0.032, 8, 6), C.skin, { p: hd.clone().addScaledVector(d, 0.02), s: [0.8, 1.1, 1] }));
    if (cfg.item === 'needle') A.push(between(l => cyl(0.002, 0.002, l, 3), '#d8d8e0', hd.clone().addScaledVector(d, 0.03), hd.clone().addScaledVector(d, 0.03).add(V(0, 0.06, 0.02))));
    if (cfg.item === 'knit') {
      A.push(between(l => cyl(0.004, 0.004, l, 4), '#c8b080', hd, hd.clone().add(V(0.12, 0.1, 0.06))));
      A.push(part(box(0.12, 0.1, 0.02), C.red, { p: hd.clone().add(V(0.06, -0.04, 0.03)), r: [0.3, 0, 0.2] }));
    }
    pivot.add(new THREE.Mesh(merge(A), mat));
    const r = cfg.rot || [0, 0, 0];
    pivot.rotation.set(r[0], r[1], r[2]);
    pivot.userData.base = pivot.rotation.clone();
    upper.add(pivot);
    arms[side] = pivot;
  }
  return { root, upper, armL: arms.L, armR: arms.R };
}

function boxStove() {
  const P = [];
  const iron = C.iron, ironHi = '#45403c';
  // 正面朝 +X（靠左墙放，炉门对着屋里）
  for (const [x, z] of [[-0.22, -0.36], [0.22, -0.36], [-0.22, 0.36], [0.22, 0.36]]) {
    P.push(part(cyl(0.035, 0.025, 0.2, 6), iron, { p: [x, 0.1, z] }));
    P.push(part(sph(0.04, 6, 4), iron, { p: [x * 1.05, 0.02, z * 1.04], s: [1, 0.5, 1] }));
  }
  P.push(part(box(0.5, 0.48, 0.82), iron, { p: [0, 0.45, 0] }));
  P.push(part(box(0.56, 0.035, 0.88), ironHi, { p: [0, 0.21, 0] }));
  P.push(part(box(0.58, 0.045, 0.9), ironHi, { p: [0, 0.71, 0] }));
  for (const z of [0.12, 0.3]) P.push(part(cyl(0.08, 0.08, 0.02, 14), '#3a3633', { p: [0.12, 0.74, z] }));
  P.push(part(box(0.4, 0.26, 0.42), iron, { p: [-0.05, 0.86, -0.2] }));
  P.push(part(box(0.44, 0.03, 0.46), ironHi, { p: [-0.05, 1.0, -0.2] }));
  P.push(part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0.02), new THREE.Vector2(0.08, 0.08), new THREE.Vector2(0.04, 0.14), new THREE.Vector2(0.05, 0.17), new THREE.Vector2(0, 0.2)], 10), ironHi, { p: [-0.12, 1.015, -0.05] }));
  // 炉门框、铰链、门把手
  P.push(part(box(0.03, 0.3, 0.42), ironHi, { p: [0.255, 0.45, 0.05] }));
  P.push(part(cyl(0.012, 0.012, 0.12, 6), '#b89060', { p: [0.29, 0.45, 0.24], r: [0, 0, Math.PI / 2] }));
  // 烟囱管：上升再拐进壁炉胸墙
  P.push(part(cyl(0.075, 0.075, 1.24, 12), iron, { p: [0.0, 1.34, -0.36] }));
  P.push(part(cyl(0.085, 0.085, 0.03, 12), ironHi, { p: [0.0, 1.0, -0.36] }));
  P.push(part(cyl(0.08, 0.08, 0.02, 12), ironHi, { p: [0.0, 1.45, -0.36] }));
  P.push(part(sph(0.078, 10, 8), iron, { p: [0.0, 1.96, -0.36] }));
  P.push(part(cyl(0.075, 0.075, 0.36, 12), iron, { p: [-0.18, 1.96, -0.36], r: [0, 0, Math.PI / 2] }));
  P.push(part(cyl(0.11, 0.11, 0.03, 12), ironHi, { p: [-0.33, 1.96, -0.36], r: [0, 0, Math.PI / 2] }));
  // 炉子上的铜水壶
  P.push(part(sph(0.12, 12, 9), '#b4673a', { p: [0.1, 0.83, 0.24], s: [1, 0.75, 1] }));
  P.push(part(cyl(0.06, 0.08, 0.04, 10), '#b4673a', { p: [0.1, 0.92, 0.24] }));
  P.push(between(l => cyl(0.014, 0.022, l, 6), '#b4673a', [0.16, 0.82, 0.33], [0.26, 0.92, 0.42]));
  P.push(part(new THREE.TorusGeometry(0.07, 0.008, 5, 12, Math.PI), '#2a2420', { p: [0.1, 0.94, 0.24] }));
  return merge(P);
}

// ───────────────────────── 场景 ─────────────────────────

export function buildWorld({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const group = new THREE.Group();
  group.name = 'world:america';
  const updaters = [];
  const R = rng(1850);
  const m4 = new THREE.Matrix4(), s1 = V(1, 1, 1), q0 = new THREE.Quaternion();
  const qy = a => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0));

  const RW = 4, RD = 3.5, RH = 2.5; // 房间：x ±4，z ±3.5，高 2.5
  const paint = toon('#ffffff', { vertexColors: true });
  const people = toon('#ffffff', { vertexColors: true });

  // ── 灯光（4 盏）：天光、窗外的雪光、火炉、油灯
  const hemi = new THREE.HemisphereLight('#dfe6f2', '#8a6a4a', 0.95);
  const snowLight = new THREE.DirectionalLight('#e4ecf8', 1.3);
  snowLight.position.set(1.5, 5, -9); snowLight.target.position.set(0, 0, 0);
  const stoveLight = new THREE.PointLight('#ff8a3a', 4, 6, 1.4);
  stoveLight.position.set(-2.6, 0.55, -0.6);
  const lampLight = new THREE.PointLight('#ffc070', 3.5, 7, 1.3);
  lampLight.position.set(1.35, 1.2, -1.75);
  group.add(hemi, snowLight, snowLight.target, stoveLight, lampLight);

  // ── 屋子：地板、墙（带窗洞和门洞）、天花、梁
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RD * 2), toon('#ffffff', { map: floorTexture() }));
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const wallTex = wallTexture();
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(1 / 2, 1 / 2.5);
  const wallMat = toon('#ffffff', { map: wallTex });
  const windows = []; // { center: Vector3, normal, axis }
  const makeWall = (len, holes, pos, ry) => {
    const sh = new THREE.Shape();
    sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(len / 2, RH); sh.lineTo(-len / 2, RH); sh.closePath();
    for (const h of holes) {
      const p = new THREE.Path();
      p.moveTo(h.x - h.w / 2, h.y0); p.lineTo(h.x - h.w / 2, h.y1); p.lineTo(h.x + h.w / 2, h.y1); p.lineTo(h.x + h.w / 2, h.y0); p.closePath();
      sh.holes.push(p);
    }
    const g = new THREE.ShapeGeometry(sh);
    // uv 用米，贴图 repeat 负责换算
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + len / 2 + (pos.x + pos.z) * 0.37, uv.getY(i));
    const m = new THREE.Mesh(g, wallMat);
    m.position.copy(pos); m.rotation.y = ry;
    group.add(m);
    return m;
  };
  const WIN = { w: 0.95, y0: 0.82, y1: 2.2 };
  // 后墙（两扇窗）、右墙（窗 + 门）、前墙（一扇窗）、左墙（壁炉胸墙挡住一部分）
  makeWall(RW * 2, [{ x: -1.6, w: WIN.w, y0: WIN.y0, y1: WIN.y1 }, { x: 1.9, w: WIN.w, y0: WIN.y0, y1: WIN.y1 }], V(0, 0, -RD), 0);
  makeWall(RD * 2, [{ x: -1.0, w: WIN.w, y0: WIN.y0, y1: WIN.y1 }], V(RW, 0, 0), -Math.PI / 2);
  makeWall(RW * 2, [{ x: 1.8, w: WIN.w, y0: WIN.y0, y1: WIN.y1 }, { x: -1.6, w: 0.95, y0: 0, y1: 2.0 }], V(0, 0, RD), Math.PI);
  makeWall(RD * 2, [], V(-RW, 0, 0), Math.PI / 2);
  windows.push({ c: V(-1.6, 0, -RD), n: V(0, 0, 1), a: V(1, 0, 0) }, { c: V(1.9, 0, -RD), n: V(0, 0, 1), a: V(1, 0, 0) },
    { c: V(RW, 0, -1.0), n: V(-1, 0, 0), a: V(0, 0, -1) }, { c: V(-1.8, 0, RD), n: V(0, 0, -1), a: V(-1, 0, 0) });
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(RW * 2, RD * 2), toon('#ece4d2'));
  ceil.rotation.x = Math.PI / 2; ceil.position.y = RH;
  group.add(ceil);
  const S = []; // 合并的静态木作、家具
  for (const z of [-2.45, -0.85, 0.75, 2.35]) S.push(part(box(RW * 2, 0.18, 0.17), C.woodDark, { p: [0, RH - 0.09, z] }));
  S.push(part(box(0.22, 0.2, RD * 2), C.woodDark, { p: [0.3, RH - 0.1, 0] }));
  // 窗：窗框、窗台、上下推拉窗格（12/12）、窗外积雪
  const glassGeo = [];
  for (const w of windows) {
    const T = 0.24; // 墙厚
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), w.n);
    const at = (lx, ly, lz) => V(lx, ly, lz).applyQuaternion(q).add(w.c);
    const add = (g, color, lx, ly, lz) => S.push(part(g, color, { p: at(lx, ly, lz), q }));
    const cy = (WIN.y0 + WIN.y1) / 2, hh = WIN.y1 - WIN.y0;
    // 洞口四周（墙厚）
    add(box(0.05, hh, T), C.cream, -WIN.w / 2 - 0.025, cy, -T / 2);
    add(box(0.05, hh, T), C.cream, WIN.w / 2 + 0.025, cy, -T / 2);
    add(box(WIN.w + 0.1, 0.05, T), C.cream, 0, WIN.y1 + 0.025, -T / 2);
    // 窗台（深，猫能趴）+ 窗套
    add(box(WIN.w + 0.24, 0.045, T + 0.12), C.trim, 0, WIN.y0 - 0.0, -T / 2 + 0.06);
    add(box(WIN.w + 0.14, 0.12, 0.03), C.trim, 0, WIN.y0 - 0.08, 0.02);
    for (const s of [-1, 1]) add(box(0.09, hh + 0.12, 0.03), C.trim, s * (WIN.w / 2 + 0.045), cy + 0.03, 0.015);
    add(box(WIN.w + 0.28, 0.1, 0.035), C.trim, 0, WIN.y1 + 0.06, 0.017);
    // 窗扇：12 格 + 12 格
    const sz = -T * 0.55;
    const sashW = WIN.w - 0.02, sashH = hh / 2;
    for (const k of [0, 1]) {
      const y0 = WIN.y0 + k * sashH, yc = y0 + sashH / 2;
      const z = sz + (k ? -0.03 : 0.0);
      add(box(sashW, 0.04, 0.035), '#f2ece0', 0, y0 + 0.02, z); add(box(sashW, 0.04, 0.035), '#f2ece0', 0, y0 + sashH - 0.02, z);
      for (const s of [-1, 1]) add(box(0.04, sashH, 0.035), '#f2ece0', s * (sashW / 2 - 0.02), yc, z);
      for (let i = 1; i < 3; i++) add(box(0.016, sashH, 0.025), '#f2ece0', -sashW / 2 + i * sashW / 3, yc, z);
      for (let j = 1; j < 4; j++) add(box(sashW, 0.016, 0.025), '#f2ece0', 0, y0 + j * sashH / 4, z);
      const gg = new THREE.PlaneGeometry(sashW, sashH);
      gg.applyQuaternion(q); gg.translate(...at(0, yc, z - 0.005).toArray());
      glassGeo.push(gg);
    }
    // 外窗台上的积雪
    add(box(WIN.w + 0.1, 0.06, 0.16), '#f6f8fc', 0, WIN.y0 + 0.01, -T - 0.08);
  }
  const glass = new THREE.Mesh(mergeRaw(glassGeo), new THREE.MeshBasicMaterial({ map: frostTexture(), transparent: true, opacity: 0.55, depthWrite: false, color: '#f4f8ff' }));
  glass.renderOrder = 2;
  group.add(glass);
  // 前墙的门（木板门、铁铰链、门闩），在观众身后
  {
    const x = 1.6, z = RD - 0.05;
    S.push(part(box(0.95, 2.0, 0.05), '#6a4a30', { p: [x, 1.0, z] }));
    for (let k = 0; k < 5; k++) S.push(part(box(0.008, 2.0, 0.06), '#4a3020', { p: [x - 0.475 + k * 0.19, 1.0, z - 0.005] }));
    for (const y of [0.3, 1.7]) S.push(part(box(0.6, 0.05, 0.065), '#1e1c1a', { p: [x - 0.15, y, z - 0.01] }));
    S.push(part(box(0.16, 0.04, 0.06), '#1e1c1a', { p: [x + 0.36, 1.05, z - 0.02] }));
    for (const s2 of [-1, 1]) S.push(part(box(0.09, 2.1, 0.04), C.trim, { p: [x + s2 * 0.52, 1.05, z - 0.03] }));
    S.push(part(box(1.13, 0.1, 0.04), C.trim, { p: [x, 2.05, z - 0.03] }));
  }
  // 门边的挂钉横条：红斗篷、软帽、篮子
  S.push(part(box(0.03, 0.08, 1.9), C.trim, { p: [RW - 0.02, 1.62, 2.3] }));
  for (let k = 0; k < 4; k++) S.push(part(cyl(0.012, 0.016, 0.09, 6), C.wood, { p: [RW - 0.07, 1.62, 1.6 + k * 0.45], r: [0, 0, Math.PI / 2] }));
  S.push(part(cyl(0.05, 0.3, 0.9, 12, 1, true), '#8a2a22', { p: [RW - 0.2, 1.2, 1.6], s: [0.55, 1, 1] }));
  S.push(part(sph(0.14, 10, 8), '#8a2a22', { p: [RW - 0.14, 1.6, 1.6], s: [0.6, 0.6, 0.9] }));
  S.push(part(sph(0.13, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#e8dcc0', { p: [RW - 0.13, 1.5, 2.05], s: [0.7, 1.2, 1] }));
  S.push(part(cyl(0.16, 0.13, 0.16, 12), '#b08a50', { p: [RW - 0.2, 1.47, 2.95] }));
  S.push(part(new THREE.TorusGeometry(0.15, 0.012, 5, 14, Math.PI), '#8a6a3a', { p: [RW - 0.2, 1.55, 2.95], r: [0, Math.PI / 2, 0] }));

  // ── 壁炉胸墙、壁炉台、炉膛、砖炉床
  const CB = { x0: -RW, x1: -3.42, z0: -1.85, z1: 0.65 };
  const cbx = (CB.x0 + CB.x1) / 2, cbz = (CB.z0 + CB.z1) / 2;
  {
    const brick = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#d8cbb0'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
        const x = c * 32 + (r % 2) * 16, y = r * 16;
        g.fillStyle = new THREE.Color(C.brick).offsetHSL(0, 0, (Math.sin(r * 7 + c * 3) * 0.06)).getStyle();
        g.fillRect(x + 1, y + 1, 30, 14);
      }
    }, { repeat: [3, 2] });
    // 胸墙正面（带炉膛洞口）
    const sh = new THREE.Shape();
    const len = CB.z1 - CB.z0;
    sh.moveTo(-len / 2, 0); sh.lineTo(len / 2, 0); sh.lineTo(len / 2, RH); sh.lineTo(-len / 2, RH); sh.closePath();
    const hole = new THREE.Path(); hole.moveTo(-0.5, 0); hole.lineTo(-0.5, 0.95); hole.lineTo(0.5, 0.95); hole.lineTo(0.5, 0); hole.closePath();
    sh.holes.push(hole);
    const fg = new THREE.ShapeGeometry(sh);
    const front = new THREE.Mesh(fg, toon('#ffffff', { map: wallTex }));
    front.position.set(CB.x1, 0, cbz); front.rotation.y = Math.PI / 2;
    group.add(front);
    for (const z of [CB.z0, CB.z1]) S.push(part(box(CB.x1 - CB.x0, RH, 0.02), C.cream, { p: [cbx, RH / 2, z] }));
    // 炉膛：砖
    const fb = new THREE.Mesh(box(0.5, 0.95, 1.0), [toon('#ffffff', { map: brick }), toon('#ffffff', { map: brick }), toon('#2a1a12'), toon('#ffffff', { map: brick }), toon('#ffffff', { map: brick }), toon('#ffffff', { map: brick })]);
    fb.geometry.scale(-1, 1, 1); // 翻面：从里面看
    fb.position.set(CB.x1 - 0.25, 0.475, cbz);
    group.add(fb);
    // 炉床（砖）
    const hearth = new THREE.Mesh(box(1.1, 0.04, 1.7), toon('#ffffff', { map: brick }));
    hearth.position.set(CB.x1 + 0.5, 0.02, cbz);
    group.add(hearth);
    // 壁炉台：台面、檐板、两侧壁柱
    S.push(part(box(0.24, 0.05, 1.9), C.trim, { p: [CB.x1 + 0.1, 1.32, cbz] }));
    S.push(part(box(0.04, 0.32, 1.6), C.trim, { p: [CB.x1 + 0.02, 1.13, cbz] }));
    for (const s of [-1, 1]) S.push(part(box(0.06, 1.3, 0.14), C.trim, { p: [CB.x1 + 0.03, 0.65, cbz + s * 0.65] }));
    S.push(part(box(0.05, 0.06, 1.42), C.trim, { p: [CB.x1 + 0.025, 0.98, cbz] }));
  }
  // 壁炉台上方的风景画
  const painting = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.52), toon('#ffffff', { map: paintingTexture() }));
  painting.position.set(CB.x1 + 0.02, 1.85, cbz + 0.28); painting.rotation.y = Math.PI / 2;
  group.add(painting);
  S.push(part(box(0.04, 0.6, 0.86), '#b08a40', { p: [CB.x1 + 0.005, 1.85, cbz + 0.28] }));
  // 壁炉台上的钟（槽位 america.mantel-clock）、陶罐、红陶壶、烛台
  const MT = { x: CB.x1 + 0.1, y: 1.345 };
  const clock = new THREE.Group();
  clock.name = 'mantel-clock';
  clock.userData.slot = 'america.mantel-clock';
  {
    const K = [];
    const wd = '#6a3a22';
    K.push(part(box(0.13, 0.5, 0.32), wd, { p: [0, 0.25, 0] }));
    K.push(part(box(0.15, 0.03, 0.36), wd, { p: [0, 0.015, 0] }));
    for (const s of [-1, 1]) {
      K.push(part(cyl(0.018, 0.018, 0.46, 8), '#c9a050', { p: [0.06, 0.25, s * 0.15] }));
      K.push(part(new THREE.TorusGeometry(0.06, 0.018, 6, 10, Math.PI), wd, { p: [0, 0.54, s * 0.08], r: [0, Math.PI / 2, 0] }));
    }
    K.push(part(sph(0.025, 8, 6), '#c9a050', { p: [0, 0.6, 0] }));
    clock.add(new THREE.Mesh(merge(K), paint));
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), toon('#ffffff', { map: dialTexture() }));
    dial.position.set(0.067, 0.37, 0); dial.rotation.y = Math.PI / 2;
    const glassP = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.18), toon('#ffffff', { map: clockGlassTexture() }));
    glassP.position.set(0.067, 0.14, 0); glassP.rotation.y = Math.PI / 2;
    clock.add(dial, glassP);
    clock.position.set(MT.x, MT.y, cbz);
    group.add(clock);
  }
  const crockGeo = new THREE.LatheGeometry([new THREE.Vector2(0.0, 0), new THREE.Vector2(0.09, 0.0), new THREE.Vector2(0.11, 0.06), new THREE.Vector2(0.115, 0.17), new THREE.Vector2(0.09, 0.26), new THREE.Vector2(0.08, 0.28), new THREE.Vector2(0.085, 0.3), new THREE.Vector2(0.0, 0.3)], 16);
  const crocks = new THREE.InstancedMesh(crockGeo, toon('#ffffff', { map: crockTexture() }), 3);
  [[cbz - 0.78, 1.0], [cbz + 0.5, 0.85], [cbz + 0.72, 0.7]].forEach(([z, s], i) => crocks.setMatrixAt(i, m4.compose(V(MT.x, MT.y, z), qy(Math.PI * 0.5 + i), V(s, s, s))));
  group.add(crocks);
  S.push(part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0), new THREE.Vector2(0.085, 0.08), new THREE.Vector2(0.06, 0.18), new THREE.Vector2(0.05, 0.22), new THREE.Vector2(0.065, 0.25)], 12), '#a8552e', { p: [MT.x, MT.y, cbz - 0.58] }));
  for (const z of [cbz - 0.24, cbz + 0.26]) {
    S.push(part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.05, 0), new THREE.Vector2(0.05, 0.015), new THREE.Vector2(0.015, 0.03), new THREE.Vector2(0.012, 0.15), new THREE.Vector2(0.025, 0.17), new THREE.Vector2(0.02, 0.18)], 10), '#c9a050', { p: [MT.x, MT.y, z] }));
    S.push(part(cyl(0.012, 0.012, 0.16, 8), '#f4ecd8', { p: [MT.x, MT.y + 0.26, z] }));
  }
  // 挂在梁下的干草药
  for (let k = 0; k < (low ? 3 : 6); k++) {
    const x = -3.4 + k * 0.32, z = -2.45;
    S.push(part(cyl(0.004, 0.004, 0.16, 3), '#8a7a5a', { p: [x, RH - 0.26, z] }));
    S.push(part(cyl(0.022, 0.022, 0.03, 6), '#c8b080', { p: [x, RH - 0.35, z] }));
    S.push(part(new THREE.ConeGeometry(0.075, 0.3, 7, 1, true), ['#7a8a4a', '#9a7a4a', '#6a7a3a'][k % 3], { p: [x, RH - 0.5, z] }));
    S.push(part(sph(0.07, 7, 5), ['#6a7a3a', '#8a6a3a', '#5a6a2a'][k % 3], { p: [x, RH - 0.63, z], s: [1, 0.55, 1] }));
  }

  // ── 铸铁火炉（槽位 america.stove）
  const stove = new THREE.Group();
  stove.name = 'box-stove';
  stove.userData.slot = 'america.stove';
  const grille = new THREE.MeshBasicMaterial({ map: grilleTexture(), color: '#ffffff' });
  {
    const st = new THREE.Mesh(boxStove(), toon('#ffffff', { vertexColors: true }));
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.22), grille);
    door.position.set(0.272, 0.45, 0.05); door.rotation.y = Math.PI / 2;
    stove.add(st, door);
    inkAll(st, INK_SOFT);
    stove.position.set(-3.08, 0.04, -0.6);
    group.add(stove);
  }
  // 柴箱
  S.push(part(box(0.5, 0.35, 0.4), '#7a5232', { p: [-3.5, 0.175, 1.15] }));
  for (let k = 0; k < 6; k++) S.push(part(cyl(0.05, 0.05, 0.45, 6), '#8a6a4a', { p: [-3.62 + (k % 3) * 0.12, 0.37 + Math.floor(k / 3) * 0.08, 1.15], r: [Math.PI / 2, 0, 0.1 * k] }));

  // ── 编织地毯：绷架下的大椭圆毯、火炉前的小圆毯
  const bigRug = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.8), toon('#ffffff', { map: rugTexture(['#8a3a2a', '#2f3f5f', '#6a6a3a', '#c99a50', '#5a3a2a', '#9a6a5a', '#3f5a4a', '#e0d0b0'], 3), alphaTest: 0.5 }));
  bigRug.rotation.x = -Math.PI / 2; bigRug.position.set(-0.2, 0.006, -0.7);
  const smallRug = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), toon('#ffffff', { map: rugTexture(['#b8322f', '#3f7a3a', '#e0d0b0', '#5a3a2a', '#c99a50'], 8), alphaTest: 0.5 }));
  smallRug.rotation.x = -Math.PI / 2; smallRug.position.set(-2.38, 0.007, -0.55);
  group.add(bigRug, smallRug);

  // ── 绷架和正在缝的猫纹被（槽位 america.quilt-frame）
  const Q = V(-0.2, 0, -0.7), QY = 0.74, QW = 1.9, QD = 2.2;
  const frame = new THREE.Group();
  frame.name = 'quilting-frame';
  frame.userData.slot = 'america.quilt-frame';
  {
    const F = [];
    const wd = '#8a6038';
    for (const s of [-1, 1]) {
      // 卷被子的长杆（沿 x）+ 卷起的被边
      F.push(part(cyl(0.035, 0.035, 2.75, 10), wd, { p: [0, QY - 0.01, s * (QD / 2 + 0.07)], r: [0, 0, Math.PI / 2] }));
      F.push(part(cyl(0.065, 0.065, QW + 0.02, 14), '#efe6d2', { p: [0, QY - 0.01, s * (QD / 2 + 0.07)], r: [0, 0, Math.PI / 2] }));
      // 两端的撑木（沿 z）
      F.push(part(box(0.07, 0.03, QD + 0.5), wd, { p: [s * 1.3, QY - 0.03, 0] }));
      // 角上的木夹
      for (const t of [-1, 1]) {
        F.push(part(box(0.1, 0.09, 0.1), '#5a3a22', { p: [s * 1.3, QY - 0.02, t * (QD / 2 + 0.07)] }));
        F.push(part(cyl(0.012, 0.012, 0.16, 6), '#5a3a22', { p: [s * 1.3, QY - 0.06, t * (QD / 2 + 0.07)] }));
        // 支架腿
        F.push(between(l => cyl(0.022, 0.026, l, 6), wd, [s * 1.3, QY - 0.04, t * (QD / 2 + 0.07)], [s * 1.36, 0, t * (QD / 2 + 0.25)]));
      }
      F.push(part(box(0.05, 0.05, QD + 0.4), wd, { p: [s * 1.34, 0.15, 0] }));
    }
    // 被子下面的衬布垂边（从侧面看得到被子有厚度）
    F.push(part(box(QW + 0.02, 0.025, QD), '#efe6d2', { p: [0, QY - 0.016, 0] }));
    // 被子上：针线盒、剪刀、线轴、顶针
    F.push(part(cyl(0.025, 0.025, 0.035, 10), '#c9b080', { p: [0.55, QY + 0.018, 0.62] }));
    F.push(part(cyl(0.028, 0.028, 0.01, 10), '#7a2a24', { p: [0.55, QY + 0.04, 0.62] }));
    F.push(part(cyl(0.022, 0.022, 0.035, 10), '#c9b080', { p: [-0.62, QY + 0.018, -0.7] }));
    F.push(part(cyl(0.024, 0.024, 0.02, 10), '#2f3f5f', { p: [-0.62, QY + 0.025, -0.7] }));
    F.push(part(box(0.1, 0.006, 0.014), '#9a9aa8', { p: [0.4, QY + 0.006, 0.7], r: [0, 0.4, 0] }));
    F.push(part(box(0.1, 0.006, 0.014), '#9a9aa8', { p: [0.42, QY + 0.006, 0.71], r: [0, -0.2, 0] }));
    F.push(part(cyl(0.012, 0.01, 0.018, 8), '#c0c0c8', { p: [0.1, QY + 0.009, -0.75] }));
    frame.add(new THREE.Mesh(merge(F), paint));
    const qMat = toon('#ffffff', { map: quiltTexture() });
    qMat.map.anisotropy = 8;
    const quilt = new THREE.Mesh(new THREE.PlaneGeometry(QW, QD), qMat);
    quilt.rotation.x = -Math.PI / 2; quilt.position.y = QY;
    quilt.name = 'cat-quilt';
    frame.add(quilt);
    frame.position.copy(Q);
    group.add(frame);
  }

  // ── 椅子和围坐缝被子的人
  const chairGeo = ladderChair();
  const chairSpots = [
    { p: V(Q.x - 0.55, 0, Q.z - 1.62), ry: 0 },       // 远侧左
    { p: V(Q.x + 0.5, 0, Q.z - 1.62), ry: 0 },        // 远侧右
    { p: V(Q.x - 1.72, 0, Q.z - 0.15), ry: Math.PI / 2 }, // 左端
    { p: V(Q.x + 1.75, 0, Q.z + 0.2), ry: -Math.PI / 2 }, // 右端（空椅子，猫可以去）
    { p: V(2.9, 0, 2.6), ry: -2.4 },                  // 角落
  ];
  const chairs = new THREE.InstancedMesh(chairGeo, paint, chairSpots.length);
  chairSpots.forEach((c, i) => chairs.setMatrixAt(i, m4.compose(c.p, qy(c.ry), s1)));
  group.add(chairs);
  const figs = [];
  const sewAnim = (f, t, ph, lean) => {
    const k = Math.sin(t * 2.6 + ph);
    f.armR.rotation.x = f.armR.userData.base.x - 0.28 * Math.max(0, k);
    f.armR.rotation.y = f.armR.userData.base.y + 0.06 * Math.sin(t * 1.3 + ph);
    f.upper.rotation.x = lean + 0.04 * Math.sin(t * 0.7 + ph);
    f.upper.rotation.y = 0.05 * Math.sin(t * 0.31 + ph);
  };
  const addWoman = (o, c, anim, ph) => {
    const f = seatedWoman(people, o);
    f.root.position.copy(c.p).add(V(0, 0, 0).applyQuaternion(qy(c.ry)));
    f.root.rotation.y = c.ry;
    group.add(f.root);
    inkAll(f.root, INK_SOFT);
    figs.push({ f, update: t => anim(f, t, ph) });
    return f;
  };
  const sewer = (dress, extra = {}) => ({ dress, armR: { rot: [-1.2, 0.12, 0], elbow: 0.4, item: 'needle' }, armL: { rot: [-1.05, -0.22, 0], elbow: 0.45 }, ...extra });
  addWoman(sewer('#5a3a2a'), chairSpots[0], (f, t, ph) => sewAnim(f, t, ph, 0.32), 0);
  addWoman(sewer('#2f3f5f', { hair: '#7a5030', apron: '#e8e0f0' }), chairSpots[1], (f, t, ph) => sewAnim(f, t, ph, 0.3), 1.7);
  if (!low) addWoman(sewer('#5a2f45', { hair: '#2a1a12' }), chairSpots[2], (f, t, ph) => sewAnim(f, t, ph, 0.34), 3.1);
  // 摇椅上织毛线的老奶奶
  const rocker = new THREE.Group();
  const RK = { p: V(-2.55, 0, 0.95), ry: 1.12 };
  rocker.position.copy(RK.p); rocker.rotation.y = RK.ry;
  const rockMesh = new THREE.Mesh(rockingChair(), paint);
  rocker.add(rockMesh);
  group.add(rocker);
  let granny = null;
  if (!low) {
    granny = seatedWoman(people, { dress: '#3a3a3a', apron: '#efe8d8', cap: true, armR: { rot: [-0.75, 0.42, 0], elbow: 1.5, item: 'knit' }, armL: { rot: [-0.75, -0.42, 0], elbow: 1.5 } });
    granny.root.position.set(0, 0.02, 0.02);
    inkAll(granny.root, INK_SOFT);
    rockMesh.add(granny.root);
    // 地上的毛线球
    S.push(part(sph(0.07, 10, 8), C.red, { p: [RK.p.x + 0.45, 0.07, RK.p.z - 0.35] }));
    S.push(between(l => cyl(0.004, 0.004, l, 3), C.red, [RK.p.x + 0.45, 0.1, RK.p.z - 0.35], [RK.p.x + 0.25, 0.65, RK.p.z - 0.15]));
  }
  updaters.push((dt, t) => {
    rockMesh.rotation.x = 0.06 * Math.sin(t * 1.1);
    if (granny) {
      const k = Math.sin(t * 4.2);
      granny.armR.rotation.x = granny.armR.userData.base.x + 0.06 * k;
      granny.armL.rotation.x = granny.armL.userData.base.x - 0.06 * k;
      granny.upper.rotation.x = -0.05 + 0.02 * Math.sin(t * 1.1);
    }
  });
  // 空椅子上的针线篮
  S.push(part(cyl(0.16, 0.13, 0.13, 14, 1, true), '#a8844a', { p: [Q.x + 2.05, 0.065, Q.z + 0.75] }));
  S.push(part(cyl(0.13, 0.13, 0.01, 14), '#a8844a', { p: [Q.x + 2.05, 0.005, Q.z + 0.75] }));
  for (let k = 0; k < 5; k++) S.push(part(box(0.12, 0.03, 0.1), [C.red, C.green, '#e8dcc0', C.red, '#c99a50'][k], { p: [Q.x + 2.0 + (k % 2) * 0.06, 0.12 + k * 0.012, Q.z + 0.72 + (k % 3) * 0.03], r: [0.2 * k, k, 0.1] }));

  // ── 油灯（立在小圆桌上）
  {
    const T = [];
    T.push(part(cyl(0.3, 0.3, 0.025, 18), '#7a4a2a', { p: [0, 0.72, 0] }));
    T.push(part(cyl(0.03, 0.04, 0.62, 8), '#7a4a2a', { p: [0, 0.4, 0] }));
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; T.push(between(l => cyl(0.018, 0.022, l, 5), '#7a4a2a', [0, 0.16, 0], [Math.cos(a) * 0.25, 0.01, Math.sin(a) * 0.25])); }
    T.push(part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.07, 0), new THREE.Vector2(0.05, 0.03), new THREE.Vector2(0.02, 0.12), new THREE.Vector2(0.06, 0.16), new THREE.Vector2(0.07, 0.22), new THREE.Vector2(0.03, 0.27), new THREE.Vector2(0.015, 0.29)], 12), '#c9a050', { p: [0, 0.735, 0] }));
    T.push(part(cyl(0.004, 0.004, 0.05, 4), '#3a3020', { p: [0, 1.05, 0] }));
    // 摊在小桌上的碎布
    T.push(part(box(0.16, 0.006, 0.12), C.red, { p: [0.14, 0.737, 0.08], r: [0, 0.4, 0] }));
    T.push(part(box(0.14, 0.006, 0.1), C.green, { p: [0.1, 0.741, -0.12], r: [0, -0.3, 0] }));
    T.push(part(box(0.12, 0.007, 0.12), '#e8dcc0', { p: [-0.14, 0.738, 0.1], r: [0, 0.8, 0] }));
    const tbl = new THREE.Mesh(merge(T), paint);
    tbl.position.set(1.35, 0, -1.75);
    group.add(tbl);
  }
  const flameGeo = new THREE.SphereGeometry(1, 10, 8);
  flameGeo.scale(0.6, 1.4, 0.6);
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ffcf6a', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  const flamePos = [V(1.35, 1.09, -1.75), V(MT.x, MT.y + 0.36, cbz - 0.24), V(MT.x, MT.y + 0.36, cbz + 0.26)];
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, flamePos.length);
  group.add(flames);
  const glows = glowPoints([
    { position: flamePos[0], size: 0.9, color: '#ffc070', intensity: 0.9 },
    { position: flamePos[1], size: 0.45, color: '#ffc070', intensity: 0.8 },
    { position: flamePos[2], size: 0.45, color: '#ffc070', intensity: 0.8 },
    { position: V(-2.79, 0.49, -0.55), size: 0.9, color: '#ff8a3a', intensity: 0.9 },
  ], { flicker: 0.15 });
  group.add(glows);

  // ── 墙上的刺绣样本、碗柜、纺车、前墙的木箱
  const sampler = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52), toon('#ffffff', { map: samplerTexture() }));
  sampler.position.set(0.15, 1.55, -RD + 0.03);
  group.add(sampler);
  S.push(part(box(0.5, 0.6, 0.03), '#3a2414', { p: [0.15, 1.55, -RD + 0.012] }));
  {
    // 碗柜（右墙）：下柜 + 开放搁板 + 盘子
    const x = RW - 0.25, z = 0.55;
    S.push(part(box(0.5, 0.85, 1.2), '#8a3a2a', { p: [x, 0.425, z] }));
    S.push(part(box(0.54, 0.04, 1.26), '#6a2a1e', { p: [x, 0.87, z] }));
    for (const s of [-1, 1]) S.push(part(box(0.02, 0.6, 0.5), '#6a2a1e', { p: [x - 0.26, 0.45, z + s * 0.3] }));
    for (const s of [-1, 1]) S.push(part(box(0.3, 1.2, 0.04), '#8a3a2a', { p: [x + 0.08, 1.48, z + s * 0.6] }));
    for (const y of [1.25, 1.62, 2.0]) S.push(part(box(0.3, 0.03, 1.2), '#8a3a2a', { p: [x + 0.08, y, z] }));
    S.push(part(box(0.32, 0.1, 1.28), '#6a2a1e', { p: [x + 0.08, 2.12, z] }));
  }
  const plateN = 12;
  const plates = new THREE.InstancedMesh(merge([part(cyl(0.11, 0.1, 0.015, 16), '#ffffff', { r: [0, 0, Math.PI / 2] }), part(cyl(0.07, 0.07, 0.018, 16), '#ffffff', { r: [0, 0, Math.PI / 2] })]), toon('#ffffff', { vertexColors: true }), plateN);
  for (let k = 0; k < plateN; k++) {
    const row = Math.floor(k / 4), col = k % 4;
    plates.setMatrixAt(k, m4.compose(V(RW - 0.12, 1.37 + row * 0.37, 0.12 + col * 0.29), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.12)), s1));
    plates.setColorAt(k, new THREE.Color(['#e8e4dc', '#3f5f9a', '#b06a3a', '#e8e4dc'][(k + row) % 4]));
  }
  group.add(plates);
  {
    // 纺车
    const W = [];
    const wd = '#7a5232';
    const cx = 2.95, cz = -2.75, wy = 0.78, wr = 0.42;
    W.push(part(box(1.0, 0.07, 0.22), wd, { p: [cx, 0.42, cz], r: [0, 0, -0.12] }));
    for (const [dx, dz] of [[-0.4, -0.08], [-0.4, 0.08], [0.42, 0]]) W.push(between(l => cyl(0.02, 0.022, l, 6), wd, [cx + dx, 0.42 + (dx < 0 ? 0.04 : -0.05), cz + dz], [cx + dx * 1.2, 0, cz + dz * 2]));
    for (const dz of [-0.06, 0.06]) W.push(between(l => cyl(0.018, 0.018, l, 6), wd, [cx + 0.25, 0.4, cz + dz], [cx + 0.25, wy, cz + dz]));
    W.push(part(new THREE.TorusGeometry(wr, 0.022, 6, 32), wd, { p: [cx + 0.25, wy, cz] }));
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; W.push(between(l => cyl(0.008, 0.008, l, 4), wd, [cx + 0.25, wy, cz], [cx + 0.25 + Math.cos(a) * wr, wy + Math.sin(a) * wr, cz])); }
    W.push(part(cyl(0.04, 0.04, 0.1, 8), wd, { p: [cx + 0.25, wy, cz], r: [Math.PI / 2, 0, 0] }));
    W.push(between(l => cyl(0.014, 0.014, l, 5), wd, [cx - 0.4, 0.46, cz], [cx - 0.4, 0.95, cz]));
    W.push(part(sph(0.06, 8, 6), '#e8dcc0', { p: [cx - 0.4, 0.98, cz], s: [1, 1.6, 1] }));
    S.push(...W);
  }
  S.push(part(box(1.1, 0.5, 0.48), '#3f5a6a', { p: [-1.8, 0.25, RD - 0.28] }));
  S.push(part(box(1.14, 0.04, 0.52), '#2f4a5a', { p: [-1.8, 0.52, RD - 0.28] }));
  S.push(part(box(0.9, 0.03, 0.4), '#e8dcc0', { p: [-1.8, 0.555, RD - 0.3] }));
  // 踢脚线
  S.push(part(box(RW * 2, 0.12, 0.03), '#4a5e58', { p: [0, 0.06, -RD + 0.015] }));
  S.push(part(box(0.03, 0.12, RD * 2), '#4a5e58', { p: [-RW + 0.015, 0.06, 0] }));
  S.push(part(box(0.03, 0.12, RD * 2), '#4a5e58', { p: [RW - 0.015, 0.06, 0] }));

  group.add(new THREE.Mesh(merge(S), paint));

  // ── 火炉边睡觉的猫（装饰）
  const sleeper = new THREE.Mesh(catGeometry('curl', { base: '#d08a48', dark: '#8a4a22', light: '#f2dcc0', stripes: true }), toon('#ffffff', { vertexColors: true }));
  sleeper.position.set(-2.72, 0.042, 0.06); sleeper.rotation.y = -0.2;
  sleeper.scale.setScalar(1.2);
  group.add(sleeper);

  // ── 窗外：下雪的田野、红谷仓、石墙、栅栏、光秃的树、松树、远山、邻居家
  const outside = new THREE.Group();
  outside.name = 'outside';
  group.add(outside);
  const sky = skyDome([[0, '#7f8ca4'], [0.3, '#aab3c4'], [0.45, '#d4d2d6'], [0.5, '#ead8c8'], [0.52, '#d8dce4'], [1, '#c8ced8']], 39);
  outside.add(sky);
  const snowGround = new THREE.Mesh(new THREE.CircleGeometry(38.5, 48).rotateX(-Math.PI / 2), toon('#f2f5fa'));
  snowGround.position.y = -0.3;
  outside.add(snowGround);
  {
    // 远山 + 树林带
    const g = new THREE.CylinderGeometry(37.5, 37.5, 1, 96, 1, true);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const top = new THREE.Color('#7a8494'), bot = new THREE.Color('#a8b0bc');
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) > 0, a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, up ? 3.2 + 2.2 * Math.sin(a * 2 + 0.6) + 0.9 * Math.sin(a * 9) + 0.35 * Math.sin(a * 31) : -0.5);
      const c = up ? top : bot; col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: true }));
    outside.add(hills);
  }
  const O = [];
  {
    // 红谷仓
    const bx = 7.5, bz = -25, bw = 7, bd = 9, bh = 4.2;
    const barnMat = toon('#ffffff', { map: barnTexture() });
    barnMat.map.repeat.set(3, 1);
    const barn = new THREE.Mesh(box(bw, bh, bd), barnMat);
    barn.position.set(bx, -0.3 + bh / 2, bz); barn.rotation.y = -0.25;
    outside.add(barn);
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-bw / 2 - 0.3, 0); roofShape.lineTo(0, 2.6); roofShape.lineTo(bw / 2 + 0.3, 0); roofShape.closePath();
    const gable = new THREE.ExtrudeGeometry(roofShape, { depth: bd - 0.02, bevelEnabled: false });
    gable.translate(0, 0, -(bd - 0.02) / 2);
    O.push(part(gable, '#9a3328', { p: [bx, -0.3 + bh, bz], r: [0, -0.25, 0], s: [0.93, 1, 1] }));
    // 屋顶（积雪）
    const rl = Math.hypot(bw / 2 + 0.4, 2.6);
    const ra = Math.atan2(2.6, bw / 2 + 0.4);
    const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.25, 0));
    for (const s of [-1, 1]) {
      const off = V(s * (bw / 4 + 0.1), bh + 1.33, 0).applyQuaternion(rq);
      O.push(part(box(rl + 0.2, 0.14, bd + 0.5), '#f4f6fa', { p: [bx + off.x, -0.3 + off.y, bz + off.z], q: rq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -s * ra))) }));
    }
    // 大门 + 白色斜撑
    const fq = rq.clone();
    const fp = (lx, ly, lz) => V(lx, ly, lz).applyQuaternion(fq).add(V(bx, -0.3, bz));
    O.push(part(box(2.4, 3.0, 0.08), '#7a2a20', { p: fp(0, 1.5, bd / 2 + 0.03), q: fq }));
    O.push(part(box(2.5, 0.12, 0.1), '#f0ece4', { p: fp(0, 3.0, bd / 2 + 0.06), q: fq }));
    for (const s of [-1, 1]) {
      O.push(part(box(0.12, 3.0, 0.1), '#f0ece4', { p: fp(s * 1.2, 1.5, bd / 2 + 0.06), q: fq }));
      O.push(part(box(0.1, 3.4, 0.1), '#f0ece4', { p: fp(s * 0.6, 1.5, bd / 2 + 0.07), q: fq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * 0.37))) }));
    }
    O.push(part(box(0.9, 0.9, 0.08), '#f0ece4', { p: fp(0, 4.9, bd / 2 + 0.02), q: fq }));
    O.push(part(box(0.7, 0.7, 0.09), '#5a2018', { p: fp(0, 4.9, bd / 2 + 0.03), q: fq }));
    // 屋脊上的小通风塔
    O.push(part(box(0.9, 0.9, 0.9), '#9a3328', { p: fp(0, bh + 2.9, 0), q: fq }));
    O.push(part(new THREE.ConeGeometry(0.85, 0.7, 4), '#f4f6fa', { p: fp(0, bh + 3.7, 0), q: fq.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 4, 0))) }));
    // 雪堆
    O.push(part(sph(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#f4f6fa', { p: fp(-2.2, -0.05, bd / 2 + 0.6), s: [1.4, 0.4, 0.8] }));
    // 邻居家的白房子（左窗外）
    const hx = -9, hz = -24;
    O.push(part(box(6, 3.6, 5), '#ece8e0', { p: [hx, 1.5, hz] }));
    const hs = new THREE.Shape(); hs.moveTo(-3.2, 0); hs.lineTo(0, 2.2); hs.lineTo(3.2, 0); hs.closePath();
    const hg = new THREE.ExtrudeGeometry(hs, { depth: 5.3, bevelEnabled: false }); hg.translate(0, 0, -2.65);
    O.push(part(hg, '#5a5050', { p: [hx, 3.3, hz] }));
    O.push(part(box(0.7, 1.6, 0.7), '#8a4a3a', { p: [hx + 1.2, 5.2, hz] }));
    for (const dx of [-1.8, 0, 1.8]) O.push(part(box(0.7, 1.0, 0.05), '#3a3a40', { p: [hx + dx, 2.0, hz + 2.53] }));
    // 石墙（新英格兰的乱石墙）
    for (let k = 0; k < (low ? 30 : 70); k++) {
      const t = k / (low ? 30 : 70);
      const x = -18 + t * 38, z = -13 - Math.sin(t * 2.2) * 1.6;
      O.push(part(new THREE.DodecahedronGeometry(0.24 + R() * 0.12, 0), R() < 0.5 ? '#7a7a80' : '#9a9aa0', { p: [x, -0.2 + R() * 0.2, z], r: [R() * 3, R() * 3, R() * 3], s: [1.5, 0.7, 1] }));
      if (k % 2 === 0) O.push(part(sph(0.32, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), '#f4f6fa', { p: [x, 0.02, z], s: [1.8, 0.35, 1] }));
    }
    // 之字形的木栅栏
    for (let k = 0; k < 14; k++) {
      const x0 = -4 + k * 1.6, z0 = -19 + (k % 2) * 0.6, x1 = x0 + 1.6, z1 = -19 + ((k + 1) % 2) * 0.6;
      for (let r = 0; r < 4; r++) O.push(between(l => cyl(0.05, 0.05, l, 5), '#6a5a4a', [x0, 0.0 + r * 0.25, z0], [x1, 0.05 + r * 0.25, z1]));
    }
  }
  // 光秃的树（枫树、榆树）：递归分枝
  const treeParts = [];
  const branch = (a, dir, len, r, depth) => {
    const b = a.clone().addScaledVector(dir, len);
    treeParts.push(between(l => cyl(r * 0.7, r, l, 5), '#4a4038', a, b));
    if (depth <= 0) return;
    const n = depth > 2 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const nd = dir.clone().add(V((R() - 0.5) * 1.3, 0.25 + R() * 0.3, (R() - 0.5) * 1.3)).normalize();
      branch(b, nd, len * (0.62 + R() * 0.15), r * 0.62, depth - 1);
    }
  };
  for (const [x, z, h] of [[-4.5, -15, 2.6], [2.0, -21, 2.2], [13, -17, 2.8], [-14, -20, 2.4], [-2, -29, 2.4], [16, -28, 2.6]].slice(0, low ? 3 : 6)) branch(V(x, -0.3, z), V(0, 1, 0), h, 0.22, low ? 3 : 4);
  O.push(...treeParts);
  // 松树
  const pineGeo = merge([
    part(cyl(0.12, 0.16, 1.2, 6), '#4a3a2a', { p: [0, 0.6, 0] }),
    ...[0, 1, 2, 3].map(k => part(new THREE.ConeGeometry(1.5 - k * 0.32, 1.6, 8), '#2f4a36', { p: [0, 1.4 + k * 0.85, 0] })),
    ...[0, 1, 2].map(k => part(new THREE.ConeGeometry(1.2 - k * 0.32, 0.5, 8), '#eef2f8', { p: [0, 1.95 + k * 0.85, 0] })),
    part(new THREE.ConeGeometry(0.3, 0.5, 8), '#eef2f8', { p: [0, 4.35, 0] }),
  ]);
  const pineSpots = [[-7, -15], [-12, -13], [-17, -20], [12.5, -22], [16, -18], [-5, -30], [9, -31], [-20, -28], [20, -26], [2, -34], [-11, -33], [13, -9]];
  const pines = new THREE.InstancedMesh(pineGeo, toon('#ffffff', { vertexColors: true }), low ? 6 : pineSpots.length);
  for (let i = 0; i < pines.count; i++) { const s = 0.9 + R() * 0.8; pines.setMatrixAt(i, m4.compose(V(pineSpots[i][0], -0.3, pineSpots[i][1]), qy(R() * 6), V(s, s, s))); }
  outside.add(pines);
  outside.add(new THREE.Mesh(merge(O), toon('#ffffff', { vertexColors: true })));
  // 雪花
  const flakeN = low ? 500 : 1400;
  const fp3 = new Float32Array(flakeN * 3), fv = new Float32Array(flakeN);
  for (let i = 0; i < flakeN; i++) {
    const u = R();
    let x, z;
    if (u < 0.7) { x = (R() - 0.5) * 36; z = -RD - 0.5 - Math.pow(R(), 1.6) * 24; }
    else if (u < 0.85) { x = RW + 0.5 + R() * 14; z = (R() - 0.5) * 16; }
    else { x = (R() - 0.5) * 18; z = RD + 0.5 + R() * 12; }
    fp3.set([x, R() * 9 - 0.3, z], i * 3);
    fv[i] = 0.5 + R() * 0.6;
  }
  const flakeGeo = new THREE.BufferGeometry();
  flakeGeo.setAttribute('position', new THREE.BufferAttribute(fp3, 3));
  const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({ size: 0.07, map: snowflakeTexture(), transparent: true, depthWrite: false, color: '#ffffff', opacity: 0.95 }));
  flakes.frustumCulled = false;
  outside.add(flakes);
  updaters.push((dt, t) => {
    const p = flakeGeo.attributes.position;
    for (let i = 0; i < flakeN; i++) {
      let y = p.getY(i) - fv[i] * dt;
      if (y < -0.3) y += 9;
      p.setY(i, y);
      p.setX(i, p.getX(i) + Math.sin(t * 0.8 + i) * 0.05 * dt);
    }
    p.needsUpdate = true;
  });

  // ── 每帧
  const fq = new THREE.Quaternion(), fs = V(1, 1, 1);
  function update(dt, t) {
    const k = 0.85 + 0.15 * Math.sin(t * 11) * Math.sin(t * 6.3 + 1);
    stoveLight.intensity = 4 * k;
    grille.color.setScalar(0.85 + 0.15 * k);
    lampLight.intensity = 3.5 * (0.96 + 0.04 * Math.sin(t * 7));
    flamePos.forEach((p, i) => {
      const s = (i ? 0.012 : 0.016) * (0.9 + 0.12 * Math.sin(t * 13 + i * 3));
      fs.set(s, s * (1 + 0.15 * Math.sin(t * 9 + i)), s);
      fq.setFromEuler(new THREE.Euler(Math.sin(t * 5 + i) * 0.1, 0, Math.cos(t * 4 + i) * 0.1));
      flames.setMatrixAt(i, m4.compose(p, fq, fs));
    });
    flames.instanceMatrix.needsUpdate = true;
    glows.update(t);
    figs.forEach(f => f.update(t));
    sleeper.scale.y = 1.2 * (1 + 0.03 * Math.sin(t * 1.4));
    updaters.forEach(u => u(dt, t));
  }
  update(0, 0);

  const spawn = { position: V(0.85, 1.6, 2.3), target: V(-0.6, 0.8, -1.25) };
  const catSpots = [
    { id: 'quilt', label: '绷架上的被子', position: V(Q.x + 0.25, QY + 0.005, Q.z + 0.35), state: 'sit' },
    { id: 'stove', label: '火炉边的地毯', position: V(-2.3, 0.012, -0.45), state: 'sleep' },
    { id: 'chair', label: '空椅子', position: V(chairSpots[3].p.x, 0.475, chairSpots[3].p.z), state: 'groom' },
    { id: 'window', label: '窗台', position: V(1.9, WIN.y0 + 0.025, -RD + 0.06), state: 'look' },
    { id: 'rug', label: '编织地毯', position: V(0.6, 0.008, 0.7), state: 'idle' },
  ];
  const hotspots = [
    { id: 'quilt', label: '猫纹贴布被', position: V(Q.x, QY + 0.25, Q.z) },
    { id: 'bee', label: '拼布聚会', position: V(Q.x, 1.45, Q.z - 1.62) },
    { id: 'stove', label: '铸铁火炉', position: V(-3.08, 1.25, -0.6) },
    { id: 'window', label: '窗外', position: V(1.9, 1.75, -RD) },
  ];

  return {
    group,
    background: new THREE.Color('#c8ced8'),
    fog: new THREE.Fog('#d6dbe3', 14, 60),
    spawn,
    catSpots,
    hotspots,
    update,
    dispose() { disposeOnce(group); },
  };
}

function mergeRaw(list) {
  return merge(list.map(g => part(g, '#ffffff')));
}

// ───────────────────────── 放出来的道具：贴布块 ─────────────────────────
// 红郁金香、红心、绿鸟、红绿小布猫：双面薄片，边上一圈白色针脚，像布片一样旋转飘落

export function buildReleaseProps() {
  const geo = new THREE.PlaneGeometry(0.28, 0.28, 8, 8);
  const textures = {};
  const tex = (name, color) => (textures[name + color] ??= patchTexture(name, color));
  // 布片的微微起伏：在顶点着色器里按 uv 做一个波
  const clothMat = (name, color) => {
    const m = toon('#ffffff', { map: tex(name, color), side: THREE.DoubleSide, alphaTest: 0.4, transparent: true });
    const uniforms = { uTime: { value: 0 }, uPhase: { value: Math.random() * 10 } };
    m.userData.cloth = uniforms;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uniforms.uTime; sh.uniforms.uPhase = uniforms.uPhase;
      sh.vertexShader = 'uniform float uTime; uniform float uPhase;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
        float wv = sin(uv.x * 4.0 + uTime * 5.0 + uPhase) * 0.5 + sin(uv.y * 3.0 + uTime * 3.7 + uPhase * 1.3) * 0.5;
        transformed.z += wv * 0.022 + (uv.x - 0.5) * (uv.x - 0.5) * 0.06;`);
    };
    m.customProgramCacheKey = () => 'huozhan-cloth';
    return m;
  };
  const kind = (name, color, count, scale) => ({
    count, mode: 'flutter', speed: [1.4, 2.4], life: [5, 7], spinY: 2.2, scale, up: 1.4, spread: 0.7,
    create: () => { const m = clothMat(name, color); const o = new THREE.Mesh(geo, m); return { object: o, materials: [m] }; },
  });
  const kinds = [
    kind('tulip', QUILT_RED, 3, [0.9, 1.2]),
    kind('heart', QUILT_RED, 3, [0.7, 1.0]),
    kind('bird', QUILT_GREEN, 2, [0.9, 1.15]),
    kind('cat', QUILT_RED, 2, [0.85, 1.1]),
    kind('cat', QUILT_GREEN, 2, [0.85, 1.1]),
  ];
  const em = createEmitter(kinds, { maxAlive: 72 });
  return {
    group: em.group,
    emit(origin, dir) { em.emit(origin, dir); },
    update(dt, t) {
      em.update(dt, t);
      em.group.children.forEach(o => { const u = o.material?.userData?.cloth; if (u) u.uTime.value = t; });
    },
    dispose() { em.dispose(); geo.dispose(); Object.values(textures).forEach(t => t.dispose()); },
    get floorY() { return em.floorY; },
    set floorY(v) { em.floorY = v; },
  };
}
