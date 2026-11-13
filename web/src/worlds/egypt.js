// 埃及 · 布巴斯提斯芭丝特神庙，节庆的黄昏到入夜。
// 展品：盖尔-安德森猫（大英博物馆 EA 64391，约前 600 年），芭丝特女神的青铜化身。
// 观众站在神庙庭院里，面朝内殿：纸草束柱、台座上的芭丝特坐猫巨像、摆满小青铜猫还愿像的供桌、
// 油灯和火盆、庭院里的真猫、左手边柱廊外的运河和节庆小船、对岸的棕榈和房子、初现的星空。
// 希罗多德《历史》2.60：人们乘船沿河来赴芭丝特的节日，女人摇响板、男人吹笛，其余的人唱歌拍手。
import * as THREE from 'three';
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js';
import { metal, skyDome } from '../core/style.js';
import {
  part, merge, between, canvasTex, grain, envTexture, glowPoints, catGeometry, createEmitter, disposeOnce, rng,
} from './_shared-west.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const cyl = (rt, rb, h, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);
const sph = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

// 颜色：石灰岩、红赭、埃及蓝、金、绿
const C = {
  lime: '#d9c49b', limeShade: '#b9a27a', limeDark: '#8f7a58',
  red: '#a8422a', ochre: '#c98a3a', blue: '#2458a8', blueDeep: '#18306c', turq: '#3a9a9a',
  gold: '#e2b44a', green: '#3d7a4c', black: '#1a1410', linen: '#f0e8d4',
  skinM: '#8e4a2b', skinF: '#b97f4f', wig: '#16110e',
  bronze: '#6b5636', clay: '#9a5a36',
};

// ───────────────────────── 程序化贴图 ─────────────────────────

function drawGlyph(g, type, x, y, s, col) {
  g.save(); g.translate(x, y); g.scale(s / 10, s / 10);
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 1.3; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath();
  switch (type) {
    case 'ankh': g.ellipse(0, -2.6, 2, 2.6, 0, 0, Math.PI * 2); g.stroke(); g.fillRect(-3.8, 0, 7.6, 1.3); g.fillRect(-0.7, 0, 1.4, 5.2); break;
    case 'eye':
      g.ellipse(0, -1, 4, 1.7, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(0, -1, 1.1, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(-0.8, 0.8); g.lineTo(-1.3, 4); g.moveTo(1, 0.8); g.quadraticCurveTo(4, 3.5, 2, 4.6); g.moveTo(-4, -3.6); g.lineTo(4, -3.9); g.stroke(); break;
    case 'cat':
      g.moveTo(-2.8, 5); g.quadraticCurveTo(-3.8, 0.5, -1.2, -0.8); g.lineTo(0.4, -2.8); g.lineTo(0.5, -5); g.lineTo(1.4, -3.7);
      g.lineTo(2.5, -5); g.lineTo(2.7, -2.6); g.quadraticCurveTo(2.6, -1.3, 1.5, -1.1); g.lineTo(2, 5); g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-2.6, 4.6); g.quadraticCurveTo(-5.4, 4.6, -4.8, 1.8); g.stroke(); break;
    case 'water': for (let i = 0; i <= 8; i++) { const xx = -5 + i * 1.25, yy = i % 2 ? -0.9 : 0.9; i ? g.lineTo(xx, yy) : g.moveTo(xx, yy); } g.stroke(); break;
    case 'reed': g.moveTo(0, 5); g.quadraticCurveTo(2.6, 0, 0, -5); g.quadraticCurveTo(-1.4, 0, 0, 5); g.fill(); break;
    case 'sun': g.arc(0, 0, 3.4, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, 0.9, 0, Math.PI * 2); g.fill(); break;
    case 'bird':
      g.moveTo(-4.5, 0.5); g.quadraticCurveTo(-1, -3, 2, -2); g.lineTo(2.8, -4); g.lineTo(4.6, -3.4); g.lineTo(3.4, -2);
      g.quadraticCurveTo(3, 1, 0, 2); g.lineTo(-0.8, 5); g.lineTo(-1.6, 2.2); g.closePath(); g.fill(); break;
    case 'bread': g.arc(0, 2, 4, Math.PI, 0); g.closePath(); g.fill(); break;
    case 'djed': g.fillRect(-1.1, -5, 2.2, 10); for (let i = 0; i < 4; i++) g.fillRect(-3.4, -4.6 + i * 1.6, 6.8, 0.8); break;
    case 'snake': g.moveTo(-5, 3); g.bezierCurveTo(-2, -1, 0, 5, 3, 1); g.lineTo(4.4, -2.4); g.stroke(); break;
    case 'basket': g.arc(0, -1, 4, 0, Math.PI); g.closePath(); g.fill(); break;
    case 'was': g.fillRect(-0.6, -4, 1.2, 9); g.moveTo(-0.6, -4); g.lineTo(2.6, -5); g.lineTo(2.2, -3.6); g.closePath(); g.fill(); break;
    default: break;
  }
  g.restore();
}
const GLYPHS = ['ankh', 'eye', 'cat', 'water', 'reed', 'sun', 'bird', 'bread', 'djed', 'snake', 'basket', 'was', 'cat', 'ankh'];

function glyphColumn(g, x, y0, y1, w, R, col = C.blue) {
  g.strokeStyle = 'rgba(60,40,20,0.55)'; g.lineWidth = 1;
  g.beginPath(); g.moveTo(x - w / 2, y0); g.lineTo(x - w / 2, y1); g.moveTo(x + w / 2, y0); g.lineTo(x + w / 2, y1); g.stroke();
  const s = w * 0.78;
  for (let y = y0 + s * 0.7; y < y1 - s * 0.5; y += s * 1.15) {
    const type = GLYPHS[Math.floor(R() * GLYPHS.length)];
    drawGlyph(g, type, x, y, s, R() < 0.25 ? C.red : col);
  }
}

// 侧面的人像浮雕（埃及画法：头侧面、肩正面）。x,y 为脚底中心，h 为身高像素
function drawFigure(g, x, y, h, o = {}) {
  const { dir = 1, skin = C.skinM, kilt = C.linen, dress = null, head = 'wig', arms = 'offer', carry = null } = o;
  const out = 'rgba(50,28,14,0.9)';
  g.save(); g.translate(x, y); g.scale(dir * h / 100, h / 100);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const poly = (pts, fill, stroke = true) => {
    g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, -b) : g.moveTo(a, -b))); g.closePath();
    g.fillStyle = fill; g.fill(); if (stroke) { g.lineWidth = 1.1; g.strokeStyle = out; g.stroke(); }
  };
  const limb = (pts, w = 6) => {
    g.beginPath(); pts.forEach(([a, b], i) => (i ? g.lineTo(a, -b) : g.moveTo(a, -b)));
    g.lineWidth = w + 1.6; g.strokeStyle = out; g.stroke(); g.lineWidth = w; g.strokeStyle = skin; g.stroke();
  };
  // 腿
  if (!dress) { limb([[-3, 50], [-10, 4]]); limb([[3, 50], [12, 4]]); }
  poly([[-15, 0], [-3, 0], [-5, 4], [-14, 4]], skin); poly([[6, 0], [19, 0], [17, 4], [7, 4]], skin);
  if (dress) poly([[-9, 76], [9, 76], [13, 5], [-13, 5]], dress);
  else { poly([[-9, 58], [10, 58], [15, 35], [-11, 37]], kilt); poly([[3, 56], [10, 56], [15, 36], [7, 36]], '#e3d8bf'); }
  // 躯干
  poly([[-12, 81], [13, 81], [8, 58], [-7, 58]], dress ? dress : skin);
  if (dress) poly([[-12, 81], [13, 81], [11, 76], [-10, 76]], skin);
  poly([[-10, 81], [12, 81], [10, 74], [-8, 74]], C.blue);
  g.fillStyle = C.gold; g.fillRect(-9, -79, 20, 1.6); g.fillStyle = C.red; g.fillRect(-8.5, -76.5, 18, 1.4);
  // 手臂
  if (arms === 'offer') { limb([[10, 78], [24, 72], [32, 74]], 5.5); limb([[-9, 78], [16, 70], [28, 70]], 5.5); }
  else if (arms === 'sistrum') { limb([[10, 78], [19, 66], [25, 80]], 5.5); limb([[-9, 78], [-12, 52]], 5.5); }
  else if (arms === 'adore') { limb([[10, 78], [22, 82], [26, 95]], 5.5); limb([[-8, 78], [16, 84], [20, 96]], 5.5); }
  else if (arms === 'staff') { limb([[10, 78], [20, 66], [26, 70]], 5.5); limb([[-9, 78], [-11, 52]], 5.5); }
  else { limb([[10, 78], [13, 52]], 5.5); limb([[-9, 78], [-12, 52]], 5.5); }
  // 头
  poly([[-2, 81], [4, 81], [4, 87], [-2, 87]], skin, false);
  if (head === 'cat') {
    poly([[-4, 95], [-1, 107], [3, 97]], '#c99a3e'); poly([[3, 97], [7, 108], [9, 95]], '#c99a3e');
    g.beginPath(); g.arc(2, -91, 7.5, 0, Math.PI * 2); g.fillStyle = '#c99a3e'; g.fill(); g.strokeStyle = out; g.lineWidth = 1.1; g.stroke();
    g.beginPath(); g.ellipse(9, -88, 3.4, 2.6, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = C.black; g.beginPath(); g.ellipse(5.5, -92.5, 1.6, 0.9, -0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.gold; g.beginPath(); g.arc(-2, -89, 1.6, 0, Math.PI * 2); g.fill();
  } else {
    g.beginPath(); g.arc(2, -91, 6.5, 0, Math.PI * 2); g.fillStyle = skin; g.fill(); g.strokeStyle = out; g.lineWidth = 1.1; g.stroke();
    poly([[8, 93], [11.5, 89.5], [8, 88]], skin, false);
    g.fillStyle = C.black; g.beginPath(); g.ellipse(5, -92.5, 1.6, 0.8, 0, 0, Math.PI * 2); g.fill();
    if (head === 'nemes') {
      poly([[-9, 100], [7, 100], [9, 94], [2, 93], [3, 82], [-11, 80]], C.blue);
      g.strokeStyle = C.gold; g.lineWidth = 1.4; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(-9 + i * 0.4, -98 + i * 3); g.lineTo(5 - i * 0.3, -98 + i * 1.2); g.stroke(); }
      poly([[5, 100], [8, 105], [9, 99]], C.gold);
    } else if (head === 'wig') {
      poly([[-7, 99], [6, 99], [7, 94], [1, 92], [1, 83], [-9, 81]], C.wig);
    } else if (head === 'long') {
      poly([[-7, 99], [6, 99], [7, 94], [1, 92], [2, 70], [-10, 70]], C.wig);
      g.fillStyle = C.red; g.fillRect(-7, -97, 13, 1.6);
    }
  }
  // 手里的东西
  if (carry === 'jar') { poly([[28, 76], [36, 76], [38, 84], [33, 90], [27, 84]], C.red); }
  else if (carry === 'lotus') { poly([[30, 78], [34, 92], [38, 78]], '#f2d6e2'); g.strokeStyle = C.green; g.lineWidth = 1.2; g.beginPath(); g.moveTo(34, -78); g.lineTo(30, -70); g.stroke(); }
  else if (carry === 'tray') { poly([[20, 72], [40, 72], [40, 70], [20, 70]], C.gold); poly([[22, 72], [27, 80], [32, 72]], '#b88444'); poly([[31, 72], [35, 79], [39, 72]], '#f2d6e2'); }
  else if (carry === 'sistrum') { g.strokeStyle = C.gold; g.lineWidth = 2; g.beginPath(); g.moveTo(25, -80); g.lineTo(25, -88); g.stroke(); g.beginPath(); g.ellipse(25, -95, 3.5, 6, 0, 0, Math.PI * 2); g.stroke(); }
  else if (carry === 'was') { g.strokeStyle = C.blueDeep; g.lineWidth = 2.2; g.beginPath(); g.moveTo(26, -2); g.lineTo(26, -98); g.lineTo(31, -101); g.stroke(); drawGlyph(g, 'ankh', 13, 50, 8, C.gold); }
  g.restore();
}

function stoneBase(g, w, h, seed = 3, base = C.lime) {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  grain(g, w, h, 16, seed);
}

function floorTexture(repeat) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(11);
    const n = 4, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = 0.9 + R() * 0.14;
      const c = new THREE.Color('#c8ad80').multiplyScalar(k);
      g.fillStyle = c.getStyle(); g.fillRect(i * s, j * s, s, s);
    }
    grain(g, w, h, 20, 5);
    g.fillStyle = 'rgba(90,70,45,0.18)';
    for (let i = 0; i < 260; i++) g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 2);
    g.strokeStyle = 'rgba(80,60,38,0.6)'; g.lineWidth = 2.5;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
  }, { repeat });
}

function columnTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(21);
    stoneBase(g, w, h, 4, '#dcc79d');
    const Y = v => (1 - v) * h;
    const lobes = 8;
    // 纸草茎之间的凹缝
    g.strokeStyle = 'rgba(90,70,40,0.35)'; g.lineWidth = 3;
    for (let k = 0; k < lobes; k++) { const x = (k + 0.5) / lobes * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    // 柱脚的叶鞘三角
    for (let k = 0; k < lobes * 2; k++) {
      const x0 = k / (lobes * 2) * w, x1 = (k + 1) / (lobes * 2) * w;
      g.beginPath(); g.moveTo(x0, Y(0.025)); g.lineTo((x0 + x1) / 2, Y(0.16)); g.lineTo(x1, Y(0.025)); g.closePath();
      g.fillStyle = k % 2 ? C.green : C.blue; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 2; g.stroke();
    }
    g.fillStyle = C.red; g.fillRect(0, Y(0.025), w, 6);
    // 柱身两列铭文
    for (const u of [0.25, 0.75]) {
      g.fillStyle = 'rgba(240,226,190,0.6)'; g.fillRect(u * w - 18, Y(0.64), 36, Y(0.2) - Y(0.64));
      glyphColumn(g, u * w, Y(0.64), Y(0.2), 34, R, C.blue);
    }
    // 捆扎带
    const bands = [C.red, C.black, C.blue, C.gold, C.blue, C.black, C.red, C.gold, C.green, C.red];
    const b0 = 0.69, b1 = 0.79, bh = (b1 - b0) / bands.length;
    bands.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, Y(b0 + (i + 1) * bh), w, Y(b0) - Y(bh) + 1); });
    // 柱头的萼片
    for (let k = 0; k < lobes * 2; k++) {
      const x0 = k / (lobes * 2) * w, x1 = (k + 1) / (lobes * 2) * w;
      g.beginPath(); g.moveTo(x0, Y(0.79)); g.quadraticCurveTo((x0 + x1) / 2, Y(0.98), x1, Y(0.79)); g.closePath();
      g.fillStyle = k % 2 ? C.green : C.blue; g.fill(); g.strokeStyle = C.gold; g.lineWidth = 3; g.stroke();
      g.beginPath(); g.moveTo((x0 + x1) / 2, Y(0.8)); g.lineTo((x0 + x1) / 2, Y(0.92)); g.strokeStyle = C.red; g.lineWidth = 2; g.stroke();
    }
    g.fillStyle = C.gold; g.fillRect(0, 0, w, Y(0.975));
    g.fillStyle = C.red; g.fillRect(0, Y(0.975), w, 4);
  });
}

// 墙面浮雕：献祭的队伍、铭文、上下的装饰带
function reliefTexture() {
  return canvasTex(1024, 768, (g, w, h) => {
    const R = rng(31);
    stoneBase(g, w, h, 8);
    // 墙脚色带
    const dado = [[C.red, 14], [C.black, 4], [C.blue, 10], [C.gold, 6], [C.black, 4]];
    let y = h;
    for (const [c, t] of dado) { y -= t * 1.4; g.fillStyle = c; g.fillRect(0, y, w, t * 1.4); }
    // 顶部 kheker 饰带
    g.fillStyle = C.blue; g.fillRect(0, 0, w, 18);
    for (let x = 0; x < w; x += 22) {
      g.fillStyle = [C.green, C.red, C.blue][(x / 22) % 3 | 0];
      g.beginPath(); g.moveTo(x + 4, 60); g.lineTo(x + 4, 30); g.quadraticCurveTo(x + 11, 16, x + 18, 30); g.lineTo(x + 18, 60); g.closePath(); g.fill();
      g.fillStyle = C.gold; g.fillRect(x + 6, 40, 10, 4);
    }
    g.fillStyle = C.red; g.fillRect(0, 60, w, 6);
    // 两层献祭队伍
    const reg = [[350, 0.38 * h], [h - 50, 0.38 * h]];
    reg.forEach(([gy, fh], ri) => {
      g.fillStyle = 'rgba(60,40,20,0.5)'; g.fillRect(0, gy + 2, w, 3);
      for (let i = 0; i < 6; i++) {
        const x = 90 + i * 165 + (ri ? 40 : 0);
        const kind = (i + ri) % 3;
        drawFigure(g, x, gy, fh * 0.92, {
          skin: kind === 1 ? C.skinF : C.skinM,
          dress: kind === 1 ? C.linen : null,
          head: kind === 1 ? 'long' : 'wig',
          arms: kind === 2 ? 'sistrum' : 'offer',
          carry: ['tray', 'lotus', 'sistrum', 'jar', 'tray', 'lotus'][i],
        });
        glyphColumn(g, x + 62, gy - fh * 0.95, gy - fh * 0.35, 26, R);
      }
    });
    // 后半段：芭丝特（猫头女神）受献
    g.globalAlpha = 1;
  }, { wrap: true });
}

// 内殿正面：门楣上的有翼日轮、两侧国王向芭丝特献祭、铭文、顶部饰带
function facadeTexture() {
  return canvasTex(1024, 512, (g, w, h) => {
    const R = rng(41);
    stoneBase(g, w, h, 12);
    const doorL = 512 - 96, doorR = 512 + 96, doorTop = h - 312;
    // 墙脚
    g.fillStyle = C.red; g.fillRect(0, h - 20, w, 20); g.fillStyle = C.blue; g.fillRect(0, h - 30, w, 10); g.fillStyle = C.gold; g.fillRect(0, h - 34, w, 4);
    // 顶部饰带
    for (let x = 0; x < w; x += 16) {
      g.fillStyle = [C.green, C.red, C.blue][(x / 16) % 3 | 0];
      g.beginPath(); g.moveTo(x + 2, 40); g.lineTo(x + 2, 18); g.quadraticCurveTo(x + 8, 6, x + 14, 18); g.lineTo(x + 14, 40); g.closePath(); g.fill();
    }
    g.fillStyle = C.blue; g.fillRect(0, 40, w, 6);
    // 门框和铭文
    g.fillStyle = '#e6d3a8'; g.fillRect(doorL - 46, doorTop - 90, (doorR - doorL) + 92, h - doorTop + 90);
    g.strokeStyle = 'rgba(60,40,20,0.6)'; g.lineWidth = 2; g.strokeRect(doorL - 46, doorTop - 90, (doorR - doorL) + 92, h - doorTop + 90);
    glyphColumn(g, doorL - 23, doorTop - 10, h - 40, 36, R);
    glyphColumn(g, doorR + 23, doorTop - 10, h - 40, 36, R);
    // 有翼日轮
    const cx = 512, cy = doorTop - 48;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        g.fillStyle = [C.blue, C.green, C.red, C.gold][k];
        g.beginPath(); g.moveTo(cx + s * 22, cy - 14 + k * 7); g.quadraticCurveTo(cx + s * 120, cy - 30 + k * 9, cx + s * 175, cy - 10 + k * 7);
        g.lineTo(cx + s * 170, cy - 3 + k * 7); g.quadraticCurveTo(cx + s * 110, cy - 16 + k * 9, cx + s * 22, cy - 6 + k * 7); g.closePath(); g.fill();
      }
    }
    g.fillStyle = C.red; g.beginPath(); g.arc(cx, cy - 4, 20, 0, Math.PI * 2); g.fill(); g.strokeStyle = C.gold; g.lineWidth = 3; g.stroke();
    for (const s of [-1, 1]) { g.fillStyle = C.gold; g.beginPath(); g.ellipse(cx + s * 24, cy + 8, 4, 11, 0, 0, Math.PI * 2); g.fill(); }
    // 两侧大场面：国王向猫头的芭丝特献祭（芭丝特靠门、面朝外）
    for (const s of [-1, 1]) {
      const bx = 512 + s * 230, kx = 512 + s * 390;
      drawFigure(g, bx, h - 40, 300, { dir: s, skin: C.skinF, dress: C.red, head: 'cat', arms: 'staff', carry: 'was' });
      drawFigure(g, kx, h - 40, 290, { dir: -s, skin: C.skinM, head: 'nemes', arms: 'offer', carry: 'tray' });
      // 两人之间的铭文
      for (let k = 0; k < 3; k++) glyphColumn(g, 512 + s * (300 + k * 26), 70, 170, 24, R);
      glyphColumn(g, 512 + s * 470, 70, h - 50, 30, R);
      // 王名圈
      g.strokeStyle = C.red; g.lineWidth = 3; g.beginPath(); g.ellipse(512 + s * 330, 220, 16, 46, 0, 0, Math.PI * 2); g.stroke();
      for (let k = 0; k < 3; k++) drawGlyph(g, GLYPHS[(k * 3 + (s > 0 ? 1 : 0)) % GLYPHS.length], 512 + s * 330, 190 + k * 30, 22, C.blue);
    }
    // 门洞本身会被挖空，这里画暗一点防止边缘漏色
    g.fillStyle = '#2a1a10'; g.fillRect(doorL, doorTop, doorR - doorL, h - doorTop);
  });
}

function bandTexture(colors, { vertical = false, size = 64 } = {}) {
  return canvasTex(vertical ? 4 : size, vertical ? size : 4, (g, w, h) => {
    const n = colors.length;
    colors.forEach((c, i) => { g.fillStyle = c; if (vertical) g.fillRect(0, i / n * h, w, h / n + 1); else g.fillRect(i / n * w, 0, w / n + 1, h); });
  }, { wrap: true });
}

function friezeTexture() {
  return canvasTex(512, 64, (g, w, h) => {
    const R = rng(51);
    stoneBase(g, w, h, 14);
    g.fillStyle = C.blue; g.fillRect(0, 0, w, 7); g.fillStyle = C.red; g.fillRect(0, h - 8, w, 8);
    g.fillStyle = C.gold; g.fillRect(0, 7, w, 3);
    for (let x = 14; x < w; x += 26) drawGlyph(g, GLYPHS[Math.floor(R() * GLYPHS.length)], x, 36, 30, R() < 0.3 ? C.red : C.blue);
  }, { wrap: true });
}

function starCeilingTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#1b2a66'; g.fillRect(0, 0, w, h);
    grain(g, w, h, 10, 2);
    g.fillStyle = '#e8c35a';
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = (i + 0.5 + (j % 2) * 0.5) * w / 4, y = (j + 0.5) * h / 4, r = 11;
      g.beginPath();
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.38 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.closePath(); g.fill();
    }
  }, { wrap: true });
}

function pedestalTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(61);
    stoneBase(g, w, h, 15, '#dfcca4');
    g.fillStyle = C.blue; g.fillRect(0, 0, w, 16); g.fillStyle = C.gold; g.fillRect(0, 16, w, 5); g.fillStyle = C.red; g.fillRect(0, 21, w, 6);
    g.fillStyle = C.red; g.fillRect(0, h - 18, w, 18); g.fillStyle = C.blue; g.fillRect(0, h - 26, w, 8);
    for (let x = 30; x < w; x += 49) glyphColumn(g, x, 40, h - 34, 34, R);
    // 中间一只坐猫
    g.fillStyle = 'rgba(240,226,190,0.9)'; g.fillRect(w / 2 - 34, 46, 68, h - 90);
    drawGlyph(g, 'cat', w / 2, h / 2 + 4, 66, C.blueDeep);
  });
}

function altarTexture() {
  return canvasTex(512, 160, (g, w, h) => {
    const R = rng(71);
    stoneBase(g, w, h, 17, '#ddc9a0');
    g.fillStyle = C.red; g.fillRect(0, h - 14, w, 14); g.fillStyle = C.blue; g.fillRect(0, 0, w, 10);
    // 「hotep」供桌符号 + 面包 + 罐
    for (let i = 0; i < 5; i++) {
      const x = 52 + i * 102;
      g.fillStyle = '#c99a50'; g.fillRect(x - 34, 100, 68, 12);
      drawGlyph(g, 'bread', x, 82, 34, '#b06a2a');
      drawGlyph(g, i % 2 ? 'ankh' : 'cat', x, 46, 34, C.blue);
    }
    for (let x = 0; x < w; x += 102) { g.fillStyle = 'rgba(60,40,20,0.5)'; g.fillRect(x, 10, 2, h - 24); }
    void R;
  });
}

function interiorTexture() {
  return canvasTex(256, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#2a1408'); grd.addColorStop(0.45, '#8a4a1c'); grd.addColorStop(0.8, '#d88a3a'); grd.addColorStop(1, '#a8642a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // 深处的柱子和小神龛（naos），被灯照亮
    g.fillStyle = 'rgba(60,30,12,0.75)';
    g.fillRect(14, 60, 34, h - 60); g.fillRect(w - 48, 60, 34, h - 60);
    g.fillStyle = '#4a240e'; g.fillRect(w / 2 - 44, h - 300, 88, 270);
    g.fillStyle = '#6a3414'; g.fillRect(w / 2 - 54, h - 316, 108, 22);
    g.fillStyle = '#c99040'; g.fillRect(w / 2 - 30, h - 270, 60, 4);
    for (const x of [w / 2 - 88, w / 2 + 88]) {
      const rg = g.createRadialGradient(x, h - 130, 0, x, h - 130, 90);
      rg.addColorStop(0, 'rgba(255,230,160,1)'); rg.addColorStop(0.15, 'rgba(255,170,80,0.7)'); rg.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = rg; g.fillRect(x - 90, h - 220, 180, 180);
    }
    const rg = g.createRadialGradient(w / 2, h - 200, 0, w / 2, h - 200, 220);
    rg.addColorStop(0, 'rgba(255,200,120,0.45)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
}

function frondTexture() {
  return canvasTex(64, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    // 实心的羽状叶轮廓（锯齿边），远看不会因为 mipmap 变透明
    g.beginPath(); g.moveTo(w / 2, h);
    for (let y = h; y >= 0; y -= 8) {
      const k = y / h, half = (w / 2 - 2) * Math.sin(Math.PI * Math.min(1, (1 - k) * 1.1 + 0.05)) ** 0.6;
      g.lineTo(w / 2 + half, y); g.lineTo(w / 2 + half * 0.7, y - 4);
    }
    for (let y = 0; y <= h; y += 8) {
      const k = y / h, half = (w / 2 - 2) * Math.sin(Math.PI * Math.min(1, (1 - k) * 1.1 + 0.05)) ** 0.6;
      g.lineTo(w / 2 - half * 0.7, y - 4); g.lineTo(w / 2 - half, y);
    }
    g.closePath(); g.fillStyle = '#5b7a34'; g.fill();
    g.strokeStyle = 'rgba(30,50,15,0.55)'; g.lineWidth = 1.5;
    for (let y = 6; y < h; y += 7) { g.beginPath(); g.moveTo(w / 2, y + 6); g.lineTo(4, y); g.moveTo(w / 2, y + 6); g.lineTo(w - 4, y); g.stroke(); }
    g.strokeStyle = '#8a8a4a'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 0); g.stroke();
  });
}

function trunkTexture() {
  return canvasTex(32, 128, (g, w, h) => {
    g.fillStyle = '#6a5038'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = '#4a3624'; g.fillRect(0, y, w, 3); g.fillStyle = '#7d6044'; g.fillRect(0, y + 3, w, 1); }
  }, { wrap: true });
}

function rippleTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
    const R = rng(81);
    for (let i = 0; i < 140; i++) {
      const y = R() * h, x = R() * w, l = 20 + R() * 70;
      g.strokeStyle = R() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(40,40,40,0.3)';
      g.lineWidth = 1 + R() * 1.5;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke();
    }
  }, { wrap: true, repeat: [3, 10] });
}

function hullTexture() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#b89a52'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) { g.fillStyle = y % 6 ? 'rgba(90,70,30,0.25)' : 'rgba(230,210,140,0.25)'; g.fillRect(0, y, w, 1); }
    for (let x = 6; x < w; x += 18) { g.fillStyle = '#6a4a22'; g.fillRect(x, 0, 4, h); g.fillStyle = C.red; g.fillRect(x + 4, 0, 1, h); }
  });
}

function glowSpriteTexture(inner = 'rgba(255,190,110,1)', outer = 'rgba(255,120,60,0)') {
  return canvasTex(128, 128, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    rg.addColorStop(0, inner); rg.addColorStop(0.4, 'rgba(240,140,80,0.35)'); rg.addColorStop(1, outer);
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
}

function starTexture() {
  return canvasTex(32, 32, (g, w, h) => {
    const rg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(255,250,230,0.6)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
  });
}

// ───────────────────────── 几何 ─────────────────────────

// 纸草束柱：8 根茎捆成的柱身 + 闭合花苞柱头，uv：u 绕一圈，v 自下而上
function papyrusColumnGeometry(H = 5.7, R0 = 0.46, radial = 40, rows = 44) {
  const prof = [[0, 0.86], [0.03, 1.0], [0.08, 1.07], [0.14, 1.04], [0.68, 0.9], [0.695, 0.94], [0.785, 0.94], [0.8, 0.9], [0.85, 1.14], [0.9, 1.22], [0.95, 1.08], [1.0, 0.64]];
  const rAt = v => {
    for (let i = 1; i < prof.length; i++) if (v <= prof[i][0]) {
      const [a, ra] = prof[i - 1], [b, rb] = prof[i];
      const k = (v - a) / (b - a), s = (1 - Math.cos(k * Math.PI)) / 2;
      return ra + (rb - ra) * s;
    }
    return prof[prof.length - 1][1];
  };
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const band = v > 0.69 && v < 0.79;
    const lobeAmp = band ? 0.015 : 0.06;
    for (let j = 0; j <= radial; j++) {
      const th = j / radial * Math.PI * 2;
      const r = R0 * rAt(v) * (1 + lobeAmp * Math.cos(8 * th));
      pos.push(r * Math.cos(th), v * H, r * Math.sin(th));
      uv.push(j / radial, v);
    }
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// 盖尔-安德森猫的造型（单位：猫高约 1，面朝 +Z，原点在底板下面中心），青铜 + 金饰合成一个顶点色网格
function bastetGeometry({ lowpoly = false, bronze = C.bronze, gold = '#e9bd55' } = {}) {
  const s = lowpoly ? 0.55 : 1.5;
  const S = (r, a = 16, b = 12) => sph(r, Math.max(6, Math.round(a * s)), Math.max(5, Math.round(b * s)));
  const P = [];
  P.push(part(box(0.42, 0.06, 0.62), bronze, { p: [0, 0.03, 0.0] }));
  P.push(part(S(1), bronze, { p: [0, 0.24, -0.08], s: [0.155, 0.2, 0.22] }));            // 后腿和臀
  for (const x of [-0.1, 0.1]) P.push(part(S(1, 10, 8), bronze, { p: [x, 0.085, 0.07], s: [0.045, 0.03, 0.09] }));
  P.push(part(cyl(0.085, 0.13, 0.42, Math.round(16 * s)), bronze, { p: [0, 0.42, -0.02], r: [0.1, 0, 0] })); // 身体
  P.push(part(S(1), bronze, { p: [0, 0.57, 0.04], s: [0.095, 0.13, 0.1] }));           // 胸
  for (const x of [-0.05, 0.05]) {
    P.push(between(l => cyl(0.03, 0.025, l, Math.round(10 * s)), bronze, [x, 0.58, 0.06], [x, 0.08, 0.14]));
    P.push(part(S(1, 10, 8), bronze, { p: [x, 0.085, 0.17], s: [0.038, 0.026, 0.06] }));
  }
  P.push(between(l => cyl(0.058, 0.075, l, Math.round(14 * s)), bronze, [0, 0.62, 0.02], [0, 0.77, 0.05]));
  P.push(part(S(0.088), bronze, { p: [0, 0.812, 0.055], s: [0.88, 0.9, 1.06] }));       // 头
  P.push(part(S(0.045, 12, 9), bronze, { p: [0, 0.776, 0.128], s: [0.88, 0.72, 1.0] }));  // 口鼻
  P.push(part(S(0.03, 10, 8), bronze, { p: [0, 0.805, 0.125], s: [0.8, 0.7, 1.4] }));     // 鼻梁
  for (const sg of [-1, 1]) {
    P.push(part(new THREE.ConeGeometry(0.044, 0.15, 4), bronze, { p: [sg * 0.048, 0.91, 0.04], r: [-0.12, 0, -sg * 0.14], s: [1, 1, 0.5] }));
  }
  const tail = new THREE.CatmullRomCurve3([V(0, 0.09, -0.27), V(0.12, 0.075, -0.2), V(0.17, 0.075, 0.0), V(0.13, 0.075, 0.16), V(0.07, 0.075, 0.23)]);
  P.push(part(new THREE.TubeGeometry(tail, Math.round(16 * s), 0.024, Math.round(8 * s)), bronze));
  // 金饰：耳环、鼻环、额头和胸前的圣甲虫、项圈、眼睛
  for (const sg of [-1, 1]) {
    P.push(part(new THREE.TorusGeometry(0.022, 0.0065, 6, 14), gold, { p: [sg * 0.082, 0.86, 0.055], r: [0, Math.PI / 2, 0] }));
    P.push(part(S(0.014, 8, 6), gold, { p: [sg * 0.034, 0.825, 0.132], s: [1, 0.7, 0.6] }));
  }
  P.push(part(new THREE.TorusGeometry(0.012, 0.0035, 6, 12), gold, { p: [0, 0.752, 0.168], r: [1.25, 0, 0] }));
  P.push(part(S(1, 10, 8), gold, { p: [0, 0.888, 0.075], s: [0.022, 0.012, 0.032] }));
  P.push(part(new THREE.TorusGeometry(0.075, 0.007, 6, 24), gold, { p: [0, 0.68, 0.04], r: [Math.PI / 2 - 0.25, 0, 0] }));
  P.push(part(S(1, 10, 8), gold, { p: [0, 0.6, 0.138], s: [0.03, 0.036, 0.012] }));
  return merge(P);
}

// 还愿小猫像：极简低面数版本（一次要摆上百个）
function votiveGeometry() {
  const b = '#5d4b30', gd = '#d9ad48';
  return merge([
    part(box(0.36, 0.05, 0.5), b, { p: [0, 0.025, 0] }),
    part(sph(1, 7, 5), b, { p: [0, 0.22, -0.07], s: [0.15, 0.2, 0.21] }),
    part(cyl(0.085, 0.125, 0.45, 6), b, { p: [0, 0.43, -0.01], r: [0.1, 0, 0] }),
    part(sph(1, 6, 4), b, { p: [0, 0.58, 0.04], s: [0.09, 0.12, 0.1] }),
    part(box(0.05, 0.5, 0.05), b, { p: [-0.05, 0.32, 0.12] }),
    part(box(0.05, 0.5, 0.05), b, { p: [0.05, 0.32, 0.12] }),
    part(cyl(0.06, 0.075, 0.16, 6), b, { p: [0, 0.7, 0.04] }),
    part(sph(0.088, 7, 5), b, { p: [0, 0.8, 0.06] }),
    part(sph(0.045, 5, 4), b, { p: [0, 0.77, 0.13] }),
    part(new THREE.ConeGeometry(0.045, 0.13, 3), b, { p: [-0.05, 0.9, 0.05], r: [0, 0, 0.18] }),
    part(new THREE.ConeGeometry(0.045, 0.13, 3), b, { p: [0.05, 0.9, 0.05], r: [0, 0, -0.18] }),
    part(box(0.05, 0.04, 0.4), b, { p: [0.15, 0.07, 0.0] }),
    part(sph(0.02, 4, 3), gd, { p: [0.082, 0.86, 0.055] }),
    part(sph(0.02, 4, 3), gd, { p: [-0.082, 0.86, 0.055] }),
    part(sph(0.025, 4, 3), gd, { p: [0, 0.6, 0.135] }),
  ]);
}

function frustumBox(wb, wt, h, db, dt) {
  const g = box(1, 1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setX(i, p.getX(i) * (top ? wt : wb));
    p.setZ(i, p.getZ(i) * (top ? dt : db));
    p.setY(i, (p.getY(i) + 0.5) * h);
  }
  g.computeVertexNormals();
  return g;
}

// 圆盘里 xMin < x < xMax 的那一片（地面、水面、对岸都限制在半径 40 m 内）
function diskBand(xMin, xMax, r, segs = 48) {
  const sh = new THREE.Shape();
  const a0 = Math.acos(Math.max(-1, Math.min(1, xMax / r))), a1 = Math.acos(Math.max(-1, Math.min(1, xMin / r)));
  // 上半弧 a0→a1，下半弧 -a1→-a0
  for (let i = 0; i <= segs; i++) { const a = a0 + (a1 - a0) * i / segs; const x = r * Math.cos(a), y = r * Math.sin(a); i ? sh.lineTo(x, y) : sh.moveTo(x, y); }
  for (let i = 0; i <= segs; i++) { const a = -a1 + (a1 - a0) * i / segs; sh.lineTo(r * Math.cos(a), r * Math.sin(a)); }
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2);
  return g;
}

// 纸草船：两头翘起
function hullGeometry(L = 6.4, W = 1.45, D = 0.5) {
  return new ParametricGeometry((u, v, t) => {
    const s = u * 2 - 1;
    const taper = Math.pow(Math.max(0, 1 - s * s), 0.6);
    const halfW = W / 2 * taper + 0.035;
    const a = Math.PI * v;
    const rise = 0.85 * Math.pow(Math.abs(s), 2.4);
    t.set(-halfW * Math.cos(a), rise - D * Math.sin(a) * (0.25 + 0.75 * taper), s * L / 2);
  }, 30, 10);
}

// ───────────────────────── 人物（简化的剪影式人形） ─────────────────────────

function armGeometry(skin, elbow, item) {
  const P = [];
  P.push(part(cyl(0.046, 0.037, 0.3, 8), skin, { p: [0, -0.15, 0] }));
  P.push(part(sph(0.04, 8, 6), skin, { p: [0, -0.29, 0] }));
  const d = V(0, -Math.cos(elbow), Math.sin(elbow));
  const e = V(0, -0.29, 0);
  const h = e.clone().addScaledVector(d, 0.25);
  P.push(between(l => cyl(0.035, 0.029, l, 8), skin, e, h));
  P.push(part(sph(0.037, 8, 6), skin, { p: h, s: [0.8, 1.15, 1] }));
  P.push(part(cyl(0.037, 0.037, 0.035, 8), C.gold, { p: e.clone().addScaledVector(d, 0.2), dir: d }));
  if (item) P.push(...item(h, d));
  return merge(P);
}

const ITEMS = {
  sistrum: (h, d) => {
    const top = h.clone().addScaledVector(d, 0.2), loop = h.clone().addScaledVector(d, 0.3);
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    return [
      between(l => cyl(0.012, 0.014, l, 6), C.gold, h.clone().addScaledVector(d, -0.04), top),
      part(new THREE.TorusGeometry(0.05, 0.008, 6, 14), C.gold, { p: loop, q, s: [0.8, 1.4, 1] }),
      ...[-0.03, 0, 0.03].map(o => part(cyl(0.004, 0.004, 0.1, 4), C.gold, { p: loop.clone().addScaledVector(d, o), q: q.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2))) })),
    ];
  },
  drum: (h) => [part(cyl(0.17, 0.17, 0.045, 18), '#d8bf86', { p: h.clone().add(V(0.05, 0.02, 0.06)), r: [0, 0, Math.PI / 2] }), part(new THREE.TorusGeometry(0.17, 0.012, 5, 18), C.red, { p: h.clone().add(V(0.05, 0.02, 0.06)), r: [0, Math.PI / 2, 0] })],
  lotus: (h) => {
    const top = h.clone().add(V(0, 0.32, 0.04));
    return [between(l => cyl(0.006, 0.006, l, 4), C.green, h, top), ...lotusParts(top, 0.07)];
  },
  censer: (h, d) => {
    const end = h.clone().addScaledVector(d, 0.42);
    return [between(l => cyl(0.012, 0.012, l, 6), C.gold, h, end), part(cyl(0.04, 0.025, 0.05, 8), C.gold, { p: end.clone().add(V(0, 0.02, 0)) }), part(sph(0.025, 6, 5), '#ff9040', { p: end.clone().add(V(0, 0.05, 0)) })];
  },
  tray: (h) => [part(cyl(0.16, 0.16, 0.015, 14), C.gold, { p: h.clone().add(V(0, 0.03, 0.08)) }), part(new THREE.ConeGeometry(0.05, 0.1, 8), '#b07a3e', { p: h.clone().add(V(-0.05, 0.08, 0.08)) }), ...lotusParts(h.clone().add(V(0.06, 0.06, 0.1)), 0.05)],
  oar: (h) => [between(l => cyl(0.02, 0.02, l, 6), '#6a4a2a', h.clone().add(V(0, 0.5, 0.1)), h.clone().add(V(0, -1.5, -0.6))), part(box(0.03, 0.5, 0.18), '#6a4a2a', { p: h.clone().add(V(0, -1.45, -0.58)), r: [0.36, 0, 0] })],
  votive: (h) => [part(box(0.07, 0.22, 0.1), C.bronze, { p: h.clone().add(V(0, 0.1, 0.05)) })],
  jar: (h) => [part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.08, 0.03), new THREE.Vector2(0.11, 0.15), new THREE.Vector2(0.06, 0.3), new THREE.Vector2(0.07, 0.34)], 8), C.red, { p: h.clone().add(V(0, -0.02, 0.06)) })],
};

function lotusParts(c, r) {
  const P = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    P.push(part(sph(1, 6, 5), i % 2 ? '#fff0f4' : '#dce8ff', { p: c.clone().add(V(Math.cos(a) * r * 0.45, r * 0.5, Math.sin(a) * r * 0.45)), r: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5], s: [r * 0.28, r * 0.8, r * 0.18] }));
  }
  P.push(part(sph(r * 0.3, 6, 5), C.gold, { p: c.clone().add(V(0, r * 0.4, 0)) }));
  return P;
}

// o: { female, skin, pose: 'stand'|'kneel', dress, wig: 'long'|'short'|'none', armL/armR: { elbow, item, rot:[x,y,z] } }
function egyptFigure(mat, o) {
  const root = new THREE.Group();
  const female = !!o.female;
  const skin = o.skin || (female ? C.skinF : C.skinM);
  const linen = o.dress || C.linen;
  const L = [];
  let hipY;
  if (o.pose === 'kneel') {
    hipY = 0.5;
    for (const x of [-0.08, 0.08]) {
      L.push(between(l => cyl(0.06, 0.05, l, 8), skin, [x, 0.07, 0.3], [x, 0.06, -0.14]));
      L.push(between(l => cyl(0.085, 0.065, l, 8), female ? linen : skin, [x, 0.42, -0.08], [x, 0.11, 0.3]));
      L.push(part(box(0.08, 0.04, 0.16), skin, { p: [x, 0.03, -0.2], r: [0.6, 0, 0] }));
    }
    L.push(part(sph(1, 10, 8), linen, { p: [0, 0.38, -0.05], s: [0.2, 0.16, 0.2] }));
  } else {
    hipY = 0.92;
    for (const x of [-0.075, 0.075]) {
      L.push(part(cyl(0.062, 0.05, 0.86, 8), skin, { p: [x, 0.47, 0] }));
      L.push(part(box(0.08, 0.045, 0.22), skin, { p: [x, 0.022, 0.05] }));
    }
    if (female) L.push(part(cyl(0.165, 0.2, 0.78, 12), linen, { p: [0, 0.53, 0], s: [1, 1, 0.78] }));
    else {
      L.push(part(cyl(0.16, 0.2, 0.38, 12), linen, { p: [0, 0.74, 0], s: [1, 1, 0.8] }));
      L.push(part(box(0.12, 0.34, 0.04), '#e2d6bb', { p: [0, 0.72, 0.15], r: [0.12, 0, 0] }));
    }
  }
  root.add(new THREE.Mesh(merge(L), mat));
  const upper = new THREE.Group();
  upper.position.y = hipY;
  root.add(upper);
  const U = [];
  if (female) {
    U.push(part(cyl(0.135, 0.165, 0.42, 12), linen, { p: [0, 0.21, 0], s: [1, 1, 0.75] }));
    U.push(part(cyl(0.17, 0.14, 0.1, 12), skin, { p: [0, 0.45, 0], s: [1, 1, 0.68] }));
  } else {
    U.push(part(cyl(0.19, 0.145, 0.5, 12), skin, { p: [0, 0.24, 0], s: [1, 1, 0.62] }));
    U.push(part(cyl(0.165, 0.165, 0.06, 12), o.sash || C.red, { p: [0, 0.01, 0], s: [1, 1, 0.8] }));
  }
  U.push(part(cyl(0.2, 0.2, 0.025, 14), C.blue, { p: [0, 0.49, 0.005], s: [1, 1, 0.72] }));
  U.push(part(cyl(0.165, 0.165, 0.03, 14), C.gold, { p: [0, 0.502, 0.005], s: [1, 1, 0.72] }));
  U.push(part(cyl(0.05, 0.055, 0.12, 8), skin, { p: [0, 0.56, 0] }));
  U.push(part(sph(0.1, 12, 10), skin, { p: [0, 0.68, 0.01], s: [0.88, 1.08, 1] }));
  U.push(part(new THREE.ConeGeometry(0.018, 0.05, 5), skin, { p: [0, 0.67, 0.105], r: [Math.PI / 2, 0, 0] }));
  const wig = o.wig ?? (female ? 'long' : 'short');
  if (wig !== 'none') {
    U.push(part(new THREE.SphereGeometry(0.122, 14, 10, Math.PI / 2 + 0.9, Math.PI * 2 - 1.8, 0, Math.PI * 0.62), C.wig, { p: [0, 0.7, -0.012] }));
    if (wig === 'long') {
      U.push(part(sph(1, 12, 8), C.wig, { p: [0, 0.6, -0.055], s: [0.14, 0.17, 0.085] }));
      for (const x of [-0.1, 0.1]) U.push(part(sph(1, 8, 6), C.wig, { p: [x, 0.55, 0.035], s: [0.04, 0.13, 0.04] }));
      U.push(part(new THREE.TorusGeometry(0.115, 0.012, 5, 16), o.band || C.red, { p: [0, 0.73, 0], r: [Math.PI / 2, 0, 0] }));
      if (o.flower) U.push(...lotusParts(V(0, 0.76, 0.1), 0.05));
    }
  }
  upper.add(new THREE.Mesh(merge(U), mat));
  const arms = {};
  for (const side of ['L', 'R']) {
    const cfg = o['arm' + side] || {};
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(side === 'L' ? 0.2 : -0.2, 0.45, 0);
    pivot.add(new THREE.Mesh(armGeometry(skin, cfg.elbow ?? 0.15, cfg.item ? ITEMS[cfg.item] : null), mat));
    const r = cfg.rot || [0, 0, side === 'L' ? 0.08 : -0.08];
    pivot.rotation.set(r[0], r[1], r[2]);
    pivot.userData.base = pivot.rotation.clone();
    upper.add(pivot);
    arms[side] = pivot;
  }
  root.userData.base = { y: 0 };
  return { root, upper, armL: arms.L, armR: arms.R };
}

// 每种角色的循环动作
const ANIMS = {
  adore: (f, t, ph) => { f.upper.rotation.x = 0.18 + 0.16 * Math.max(0, Math.sin(t * 0.7 + ph)); f.armL.rotation.x = f.armL.userData.base.x + 0.08 * Math.sin(t * 0.7 + ph); f.armR.rotation.x = f.armR.userData.base.x + 0.08 * Math.sin(t * 0.7 + ph); },
  sistrum: (f, t, ph) => {
    f.armR.rotation.z = f.armR.userData.base.z + 0.13 * Math.sin(t * 15 + ph);
    f.armR.rotation.x = f.armR.userData.base.x + 0.05 * Math.sin(t * 2.2 + ph);
    f.root.rotation.z = 0.04 * Math.sin(t * 2.2 + ph);
    f.upper.rotation.y = 0.15 * Math.sin(t * 1.1 + ph);
    f.root.position.y = f.root.userData.y + 0.02 * Math.abs(Math.sin(t * 2.2 + ph));
  },
  clap: (f, t, ph) => {
    const c = Math.pow(Math.abs(Math.sin(t * Math.PI * 1.25 + ph)), 0.6);
    f.armL.rotation.y = f.armL.userData.base.y - 0.35 + 0.42 * c;
    f.armR.rotation.y = f.armR.userData.base.y + 0.35 - 0.42 * c;
    f.root.position.y = f.root.userData.y + 0.03 * Math.abs(Math.sin(t * Math.PI * 1.25 + ph));
    f.upper.rotation.z = 0.05 * Math.sin(t * 1.25 + ph);
  },
  dance: (f, t, ph) => {
    f.root.rotation.y = f.root.userData.ry + 0.6 * Math.sin(t * 0.9 + ph);
    f.upper.rotation.z = 0.12 * Math.sin(t * 1.8 + ph);
    f.upper.rotation.x = 0.06 * Math.sin(t * 3.6 + ph);
    f.armL.rotation.z = f.armL.userData.base.z + 0.25 * Math.sin(t * 1.8 + ph);
    f.armR.rotation.z = f.armR.userData.base.z + 0.25 * Math.sin(t * 1.8 + ph + 1);
    f.root.position.y = f.root.userData.y + 0.05 * Math.abs(Math.sin(t * 1.8 + ph));
  },
  drum: (f, t, ph) => {
    const b = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2.5 + ph)), 3);
    f.armR.rotation.x = f.armR.userData.base.x + 0.35 * b;
    f.upper.rotation.z = 0.04 * Math.sin(t * 1.25 + ph);
  },
  censer: (f, t, ph) => { f.armR.rotation.x = f.armR.userData.base.x + 0.12 * Math.sin(t * 1.2 + ph); f.upper.rotation.x = 0.06 + 0.05 * Math.sin(t * 0.6 + ph); },
  pluck: (f, t, ph) => {
    f.armL.rotation.x = f.armL.userData.base.x + 0.12 * Math.sin(t * 3.1 + ph);
    f.armR.rotation.x = f.armR.userData.base.x + 0.12 * Math.sin(t * 2.3 + ph + 1);
    f.armR.rotation.y = f.armR.userData.base.y + 0.1 * Math.sin(t * 1.7 + ph);
    f.upper.rotation.z = 0.05 * Math.sin(t * 0.9 + ph);
  },
  carry: (f, t, ph) => { f.upper.rotation.z = 0.035 * Math.sin(t * 2 + ph); f.root.position.y = f.root.userData.y + 0.015 * Math.abs(Math.sin(t * 2 + ph)); },
  idle: (f, t, ph) => { f.upper.rotation.z = 0.03 * Math.sin(t * 0.8 + ph); f.upper.rotation.y = 0.12 * Math.sin(t * 0.37 + ph); },
  row: (f, t, ph) => { f.armR.rotation.x = f.armR.userData.base.x + 0.3 * Math.sin(t * 1.1 + ph); f.armL.rotation.x = f.armL.userData.base.x + 0.3 * Math.sin(t * 1.1 + ph); f.upper.rotation.x = 0.1 + 0.12 * Math.sin(t * 1.1 + ph); },
};

const ROLES = {
  offerer: { o: { pose: 'kneel', female: false, wig: 'short', armL: { rot: [-2.3, 0, 0.35], elbow: 0.5 }, armR: { rot: [-2.3, 0, -0.35], elbow: 0.5 } }, anim: 'adore' },
  sistrum: { o: { female: true, flower: true, armR: { rot: [-2.5, 0, -0.2], elbow: 0.25, item: 'sistrum' }, armL: { rot: [-0.3, 0, 0.25], elbow: 0.6 } }, anim: 'sistrum' },
  clapperF: { o: { female: true, flower: true, band: C.blue, armL: { rot: [-1.15, 0, 0], elbow: 1.0 }, armR: { rot: [-1.15, 0, 0], elbow: 1.0 } }, anim: 'clap' },
  clapperM: { o: { female: false, armL: { rot: [-1.1, 0, 0], elbow: 1.0 }, armR: { rot: [-1.1, 0, 0], elbow: 1.0 } }, anim: 'clap' },
  dancer: { o: { female: true, dress: '#efe2c8', band: C.gold, flower: true, armL: { rot: [0, 0, 2.5], elbow: -0.3 }, armR: { rot: [0, 0, -2.5], elbow: -0.3 } }, anim: 'dance' },
  drummer: { o: { female: true, armL: { rot: [-1.6, 0, 0.6], elbow: 1.2, item: 'drum' }, armR: { rot: [-1.0, 0, -0.1], elbow: 0.9 } }, anim: 'drum' },
  priest: { o: { female: false, wig: 'none', sash: C.gold, armR: { rot: [-1.2, 0, -0.05], elbow: 0.2, item: 'censer' }, armL: { rot: [-0.9, 0, 0.1], elbow: 1.1 } }, anim: 'censer' },
  pilgrim: { o: { female: false, armR: { rot: [-0.9, 0, -0.1], elbow: 1.0, item: 'votive' }, armL: { rot: [-0.7, 0, 0.1], elbow: 1.4, item: 'lotus' } }, anim: 'idle' },
  pilgrimF: { o: { female: true, flower: true, armL: { rot: [-1.0, 0, 0.1], elbow: 1.2, item: 'tray' }, armR: { rot: [-1.0, 0, -0.1], elbow: 1.2 } }, anim: 'idle' },
  harpist: { o: { pose: 'kneel', female: false, wig: 'none', armL: { rot: [-1.0, 0, 0.1], elbow: 0.5 }, armR: { rot: [-1.2, 0, -0.1], elbow: 0.7 } }, anim: 'pluck' },
  bearer: { o: { female: false, armL: { rot: [-2.6, 0, 0.3], elbow: 0.9, item: 'jar' }, armR: { rot: [-0.2, 0, -0.1], elbow: 0.3 } }, anim: 'carry' },
  boatClap: { o: { pose: 'kneel', female: true, flower: true, armL: { rot: [-1.15, 0, 0], elbow: 1.0 }, armR: { rot: [-1.15, 0, 0], elbow: 1.0 } }, anim: 'clap' },
  steer: { o: { female: false, armR: { rot: [-0.6, 0, -0.2], elbow: 0.6, item: 'oar' }, armL: { rot: [-0.7, 0, 0.3], elbow: 0.6 } }, anim: 'row' },
};

function placeFigure(mat, role, x, z, ry, y = 0, ph = 0) {
  const R = ROLES[role];
  const f = egyptFigure(mat, R.o);
  f.root.position.set(x, y, z);
  f.root.rotation.y = ry;
  f.root.userData.y = y;
  f.root.userData.ry = ry;
  const anim = ANIMS[R.anim];
  return { ...f, update: t => anim(f, t, ph) };
}

// ───────────────────────── 场景 ─────────────────────────

export function buildWorld({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const group = new THREE.Group();
  group.name = 'world:egypt';
  const updaters = [];
  const R = rng(2024);

  // 环境反射（给青铜和金）：西边地平线的晚霞 + 火光
  const env = envTexture(
    [[0, '#1c2350'], [0.3, '#4a4a7a'], [0.45, '#c07a68'], [0.5, '#ffcc88'], [0.56, '#7a5236'], [1, '#2a1c12']],
    [{ u: 0.0, v: 0.47, r: 0.12, color: 'rgba(255,190,110,0.95)' }, { u: 1.0, v: 0.47, r: 0.12, color: 'rgba(255,190,110,0.95)' },
      { u: 0.25, v: 0.56, r: 0.05, color: 'rgba(255,160,70,1)' }, { u: 0.7, v: 0.58, r: 0.05, color: 'rgba(255,170,80,1)' }, { u: 0.5, v: 0.55, r: 0.04, color: 'rgba(255,170,80,0.9)' }],
  );

  // ── 材质
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const people = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0 });
  const bronze = metal('#ffffff', { vertexColors: true, roughness: 0.34, metalness: 0.86, envMap: env, envMapIntensity: 1.35 });
  const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture([16.2 / 5.6, 30 / 5.6]), roughness: 0.92 });
  const platTex = floorTexture([18 / 5.6, 9 / 5.6]);
  const platMat = new THREE.MeshStandardMaterial({ map: platTex, roughness: 0.92 });
  const colTex = columnTexture();
  const colMat = new THREE.MeshStandardMaterial({ map: colTex, roughness: 0.85 });
  const reliefMat = new THREE.MeshStandardMaterial({ map: reliefTexture(), roughness: 0.9 });
  reliefMat.map.repeat.set(2, 1);
  const friezeMat = new THREE.MeshStandardMaterial({ map: friezeTexture(), roughness: 0.9 });
  const starMat = new THREE.MeshStandardMaterial({ map: starCeilingTexture(), roughness: 0.9 });
  const facadeTex = facadeTexture();
  facadeTex.repeat.set(1 / 18.4, 1 / 9.2); facadeTex.offset.set(0.5, 0);
  const facadeMat = new THREE.MeshStandardMaterial({ map: facadeTex, roughness: 0.9 });

  // ── 天空：黄昏 → 入夜（两层天穹交叉淡入）+ 星星 + 西边的余晖
  const duskSky = skyDome([[0, '#1d2558'], [0.22, '#3d4482'], [0.38, '#8a6292'], [0.46, '#e2906a'], [0.5, '#f8c88a'], [0.53, '#a87656'], [1, '#2a1d18']], 39);
  const nightSky = skyDome([[0, '#04071a'], [0.28, '#0d1838'], [0.43, '#262c58'], [0.5, '#52425e'], [0.53, '#251e2c'], [1, '#100c0e']], 38.6);
  nightSky.material.transparent = true; nightSky.material.opacity = 0; nightSky.renderOrder = -9;
  group.add(duskSky, nightSky);
  const starCount = low ? 260 : 700;
  const sp = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const a = R() * Math.PI * 2, e = 0.12 + Math.pow(R(), 0.8) * 1.4;
    const r = 38.3;
    sp.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, map: starTexture(), transparent: true, opacity: 0.2, depthWrite: false, fog: false, color: '#fff6e0' }));
  stars.renderOrder = -8;
  group.add(stars);
  const afterglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowSpriteTexture('rgba(255,200,120,1)', 'rgba(255,110,60,0)'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.85 }));
  afterglow.position.set(-36, 2.5, -4); afterglow.scale.set(46, 18, 1); afterglow.renderOrder = -7;
  group.add(afterglow);

  // ── 灯光（4 盏）：天光、落日、火盆、内殿门口
  const hemi = new THREE.HemisphereLight('#7a78b0', '#5a3a22', 0.78);
  const sun = new THREE.DirectionalLight('#ff9456', 1.45);
  sun.position.set(-30, 7, -6);
  sun.target.position.set(0, 0, -2);
  const fire = new THREE.PointLight('#ff9040', 32, 26, 1.3);
  fire.position.set(0, 1.9, -4.6);
  const shrineLight = new THREE.PointLight('#ffb060', 22, 14, 1.3);
  shrineLight.position.set(0, 5.2, -5.6);
  group.add(hemi, sun, sun.target, fire, shrineLight);

  // ── 地面：庭院、内殿台基、码头台阶、运河、对岸、远山
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 30), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(1.5, 0, -1.5);
  group.add(floor);
  const groundFar = new THREE.Mesh(diskBand(-6.6, 39.5, 39.5), new THREE.MeshStandardMaterial({ color: '#7a6448', roughness: 1 }));
  groundFar.position.y = -0.02;
  group.add(groundFar);
  const struct = [];
  // 台基
  struct.push(part(box(17.6, 2.0, 9.2), C.limeShade, { p: [0, -0.4, -11.2] }));
  for (let k = 0; k < 3; k++) struct.push(part(box(8, 0.2 * (k + 1), 0.32), k % 2 ? C.lime : '#cdb68c', { p: [0, 0.1 * (k + 1), -6.6 + 0.32 * (2 - k) + 0.16 + 0.0] }));
  // 码头台阶
  for (let k = 0; k < 4; k++) struct.push(part(box(0.4 * (k + 1), 1.4, 17.8), k % 2 ? '#c4ad84' : '#b29a72', { p: [-6.6 - 0.2 * (k + 1), -0.7 - 0.21 * (k + 1), 2.3] }));
  struct.push(part(box(3.4, 1.8, 2.4), C.limeShade, { p: [-7.9, -0.6, 12.6] }));
  // 对岸的泥岸
  struct.push(part(box(0.6, 1.0, 64), '#5a4632', { p: [-22, -0.8, 0] }));
  const plat = new THREE.Mesh(new THREE.PlaneGeometry(17.6, 9.2), platMat);
  plat.rotation.x = -Math.PI / 2; plat.position.set(0, 0.605, -11.2);
  group.add(plat);
  // 运河
  const ripple = rippleTexture();
  const water = new THREE.Mesh(diskBand(-22.3, -6.6, 39.2), new THREE.MeshStandardMaterial({ color: '#25445a', roughness: 0.08, metalness: 0.75, envMap: env, envMapIntensity: 1.6, map: ripple }));
  water.position.y = -0.82;
  group.add(water);
  updaters.push((dt, t) => { ripple.offset.y = t * 0.012; ripple.offset.x = Math.sin(t * 0.2) * 0.02; });
  const bank = new THREE.Mesh(diskBand(-39.5, -22, 39.5), new THREE.MeshStandardMaterial({ color: '#4a5a32', roughness: 1 }));
  bank.position.y = -0.3;
  group.add(bank);
  // 远山（沙漠的崖线），用顶点色做上亮下暗
  {
    const g = new THREE.CylinderGeometry(37.8, 37.8, 1, 96, 1, true);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const top = new THREE.Color('#8a6a7a'), bot = new THREE.Color('#3a2a32');
    for (let i = 0; i < p.count; i++) {
      const up = p.getY(i) > 0;
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const hgt = up ? 2.2 + 1.6 * Math.sin(a * 3 + 1) * Math.sin(a * 7) + 1.2 * Math.sin(a * 13) * 0.5 : -1;
      p.setY(i, hgt);
      const c = up ? top : bot; col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const hills = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    hills.renderOrder = -6;
    group.add(hills);
  }

  // ── 柱子：右侧一排、左侧两排（外侧通向码头）
  const colH = 5.7, colZ = [8.2, 4.6, 1.0, -2.6, -6.0];
  const colPos = [];
  for (const z of colZ) { colPos.push([5.4, z], [-5.4, z]); }
  const colGeo = papyrusColumnGeometry(colH, 0.46, low ? 24 : 32, low ? 28 : 36);
  const shafts = new THREE.InstancedMesh(colGeo, colMat, colPos.length);
  const plinths = new THREE.InstancedMesh(merge([part(cyl(0.74, 0.78, 0.22, 24), C.limeShade, { p: [0, 0.11, 0] })]), paint, colPos.length);
  const abaci = new THREE.InstancedMesh(merge([part(box(0.72, 0.36, 0.72), C.lime, { p: [0, 0.18, 0] }), part(box(0.74, 0.06, 0.74), C.blue, { p: [0, 0.03, 0] })]), paint, colPos.length);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s4 = new THREE.Vector3(1, 1, 1);
  colPos.forEach(([x, z], i) => {
    q4.setFromEuler(new THREE.Euler(0, R() * Math.PI, 0));
    shafts.setMatrixAt(i, m4.compose(V(x, 0.2, z), q4, s4));
    plinths.setMatrixAt(i, m4.compose(V(x, 0, z), new THREE.Quaternion(), s4));
    abaci.setMatrixAt(i, m4.compose(V(x, 0.2 + colH, z), new THREE.Quaternion(), s4));
  });
  group.add(shafts, plinths, abaci);
  const topY = 0.2 + colH + 0.36; // 额枋底
  // 额枋、屋顶、星空天花
  const zMin = -7.0, zMax = 11.2, zLen = zMax - zMin, zMid = (zMin + zMax) / 2;
  const archGeo = box(0.8, 0.8, zLen);
  const friezeT = friezeMat.map; friezeT.repeat.set(zLen / 3.2, 1);
  for (const x of [5.4, -5.4]) {
    const a = new THREE.Mesh(archGeo, friezeMat);
    a.position.set(x, topY + 0.4, zMid);
    group.add(a);
  }
  struct.push(part(box(4.2, 0.45, zLen), C.lime, { p: [7.3, topY + 1.02, zMid] }));
  // 檐口：蓝红色带
  struct.push(part(box(0.12, 0.12, zLen), C.blue, { p: [5.0, topY + 1.3, zMid] }));
  struct.push(part(box(1.0, 0.2, zLen), C.lime, { p: [-5.4, topY + 0.9, zMid] }));
  const ceilGeo = new THREE.PlaneGeometry(1, 1);
  for (const [x, w] of [[7.3, 3.8]]) {
    const c = new THREE.Mesh(ceilGeo, starMat);
    c.rotation.x = Math.PI / 2; c.scale.set(w, zLen, 1);
    c.position.set(x, topY + 0.79, zMid);
    group.add(c);
  }
  starMat.map.repeat.set(1.6, zLen / 2.4);
  // 右墙（有浮雕）
  const wall = new THREE.Mesh(box(0.6, topY + 1.25, zLen + 1.2), [reliefMat, reliefMat, paint, paint, reliefMat, reliefMat]);
  wall.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(wall.geometry.attributes.position.count * 3).fill(0.75), 3));
  wall.position.set(9.6, (topY + 1.25) / 2, zMid);
  group.add(wall);
  // ── 内殿正面：带门洞的墙、门洞里的灯光、檐口、圆凸线脚
  const FW = 18.4, FH = 9.2, DW = 3.4, DH = 5.6, FZ = -11.8, FY = 0.6;
  {
    const sh = new THREE.Shape();
    sh.moveTo(-FW / 2, 0); sh.lineTo(FW / 2, 0); sh.lineTo(FW / 2, FH); sh.lineTo(-FW / 2, FH); sh.closePath();
    const hole = new THREE.Path();
    hole.moveTo(-DW / 2, 0); hole.lineTo(-DW / 2, DH); hole.lineTo(DW / 2, DH); hole.lineTo(DW / 2, 0); hole.closePath();
    sh.holes.push(hole);
    const fg = new THREE.ShapeGeometry(sh);
    const face = new THREE.Mesh(fg, facadeMat);
    face.position.set(0, FY, FZ);
    group.add(face);
    const D = 1.4, zc = FZ - D / 2 - 0.01;
    struct.push(part(box((FW - DW) / 2, FH, D), C.limeShade, { p: [-(FW + DW) / 4, FY + FH / 2, zc] }));
    struct.push(part(box((FW - DW) / 2, FH, D), C.limeShade, { p: [(FW + DW) / 4, FY + FH / 2, zc] }));
    struct.push(part(box(DW, FH - DH, D), C.limeShade, { p: [0, FY + DH + (FH - DH) / 2, zc] }));
    // 檐口（凹弧）
    const prof = new THREE.Shape();
    prof.moveTo(0, 0); prof.lineTo(0.08, 0); prof.quadraticCurveTo(0.1, 0.8, 0.8, 1.05); prof.lineTo(0.8, 1.2); prof.lineTo(0, 1.2); prof.closePath();
    const cg = new THREE.ExtrudeGeometry(prof, { depth: FW + 1.2, bevelEnabled: false, curveSegments: 8 });
    cg.rotateY(-Math.PI / 2); cg.translate((FW + 1.2) / 2, 0, 0);
    const cornTex = bandTexture([C.blue, C.gold, C.green, C.gold, C.red, C.gold], { vertical: true, size: 96 });
    cornTex.repeat.set(1, 1 / 1.2);
    const corn = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: cornTex, roughness: 0.85 }));
    corn.position.set(0, FY + FH, FZ - 0.02);
    group.add(corn);
    struct.push(part(box(FW + 1.2, 0.4, 2.4), C.lime, { p: [0, FY + FH + 1.4, FZ - 0.55] }));
    const torusTex = bandTexture([C.red, C.lime, C.blue, C.lime], { size: 64 });
    torusTex.repeat.set(FW / 0.5, 1);
    const tmat = new THREE.MeshStandardMaterial({ map: torusTex, roughness: 0.8 });
    const tH = new THREE.Mesh(cyl(0.13, 0.13, FW, 10), tmat);
    tH.rotation.z = Math.PI / 2; tH.position.set(0, FY + FH - 0.05, FZ + 0.05);
    group.add(tH);
    // 门洞里：暖光的深处
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(DW + 0.4, DH + 0.2), new THREE.MeshBasicMaterial({ map: interiorTexture(), fog: false }));
    inner.position.set(0, FY + (DH + 0.2) / 2, FZ - D - 0.2);
    group.add(inner);
    // 门洞两侧的台基延伸（门槛）
    struct.push(part(box(DW + 0.2, 0.08, D + 0.3), C.limeDark, { p: [0, FY + 0.04, FZ - D / 2] }));
  }

  // ── 背后的塔门（入口）和旗杆
  {
    const pyTex = reliefTexture();
    pyTex.repeat.set(1, 1);
    const pyMat = new THREE.MeshStandardMaterial({ map: pyTex, roughness: 0.9 });
    for (const s of [-1, 1]) {
      const tower = new THREE.Mesh(frustumBox(7.4, 6.4, 11.5, 2.8, 2.0), pyMat);
      tower.position.set(s * 5.8, 0, 12.6);
      group.add(tower);
    }
    struct.push(part(box(4.4, 7.6, 2.2), C.limeShade, { p: [0, 3.8, 12.6] }));
    struct.push(part(box(2.6, 5.6, 0.2), '#3a2414', { p: [0, 2.8, 11.45] }));
    struct.push(part(box(4.8, 0.7, 2.6), C.blue, { p: [0, 7.9, 12.6] }));
    for (const x of [-7.6, -4.0, 4.0, 7.6]) struct.push(part(cyl(0.11, 0.16, 15.5, 6), '#7a5a36', { p: [x, 7.75, 11.25] }));
  }
  const pennantGeo = new THREE.PlaneGeometry(0.5, 2.6, 1, 8);
  pennantGeo.translate(0, -1.3, 0);
  const pennantBase = pennantGeo.attributes.position.array.slice();
  const pennants = new THREE.InstancedMesh(pennantGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: 0.9 }), 4);
  [-7.6, -4.0, 4.0, 7.6].forEach((x, i) => {
    pennants.setMatrixAt(i, m4.compose(V(x + 0.25, 15.3, 11.25), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), s4));
    pennants.setColorAt(i, new THREE.Color(i % 2 ? C.red : '#e8dcc0'));
  });
  group.add(pennants);
  updaters.push((dt, t) => {
    const p = pennantGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = pennantBase[i * 3 + 1];
      const k = -y / 2.6;
      p.setZ(i, Math.sin(t * 2.4 + k * 4) * 0.35 * k);
      p.setX(i, pennantBase[i * 3] + k * 0.9);
    }
    p.needsUpdate = true;
    pennantGeo.computeVertexNormals();
  });

  // ── 芭丝特神像（槽位 egypt.bastet）：台座 + 放大的盖尔-安德森猫
  const statueGeo = bastetGeometry();
  const bastet = new THREE.Group();
  bastet.name = 'bastet-statue';
  bastet.userData.slot = 'egypt.bastet';
  {
    const pedMat = new THREE.MeshStandardMaterial({ map: pedestalTexture(), roughness: 0.85 });
    const ped = new THREE.Mesh(box(1.9, 1.3, 2.4), pedMat);
    ped.position.y = 0.65;
    const cap = new THREE.Mesh(merge([part(box(2.1, 0.12, 2.6), C.lime, { p: [0, 1.36, 0] }), part(box(2.05, 0.1, 2.55), C.blue, { p: [0, 0.05, 0] })]), paint);
    const cat = new THREE.Mesh(statueGeo, bronze);
    cat.scale.setScalar(3.8);
    cat.position.y = 1.42;
    bastet.add(ped, cap, cat);
    bastet.position.set(0, 0.6, -9.0);
    group.add(bastet);
  }
  // 台阶两侧的两尊小一些的猫像
  const sideStatues = new THREE.InstancedMesh(statueGeo, bronze, 2);
  const sidePeds = new THREE.InstancedMesh(merge([part(box(0.9, 1.0, 1.1), C.lime, { p: [0, 0.5, 0] }), part(box(1.0, 0.1, 1.2), C.blue, { p: [0, 1.0, 0] }), part(box(0.95, 0.12, 1.15), C.red, { p: [0, 0.06, 0] })]), paint, 2);
  [-1, 1].forEach((s, i) => {
    sidePeds.setMatrixAt(i, m4.compose(V(s * 4.9, 0.6, -7.4), new THREE.Quaternion(), s4));
    sideStatues.setMatrixAt(i, m4.compose(V(s * 4.9, 1.65, -7.4), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -s * 0.25, 0)), V(1.15, 1.15, 1.15)));
  });
  group.add(sideStatues, sidePeds);

  // ── 供桌（槽位 egypt.offering-table）+ 还愿像、莲花、面包、罐子、油灯
  const altar = new THREE.Group();
  altar.name = 'offering-table';
  altar.userData.slot = 'egypt.offering-table';
  const ALT = V(0, 0, -4.0);
  {
    const am = new THREE.MeshStandardMaterial({ map: altarTexture(), roughness: 0.85 });
    const base = new THREE.Mesh(box(2.3, 0.74, 0.8), [paint, paint, paint, paint, am, am]);
    base.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(base.geometry.attributes.position.count * 3).fill(0.82), 3));
    base.position.y = 0.37;
    const top = new THREE.Mesh(merge([part(box(2.6, 0.11, 1.05), '#d6c39a', { p: [0, 0.795, 0] }), part(box(2.62, 0.03, 1.07), C.blue, { p: [0, 0.75, 0] })]), paint);
    altar.add(base, top);
    altar.position.copy(ALT);
    group.add(altar);
  }
  const TOP = 0.85;
  // 还愿小猫：供桌上 + 台阶上一排排
  const votiveSpots = [];
  for (let i = 0; i < 9; i++) votiveSpots.push([ALT.x - 1.15 + i * 0.2, TOP, ALT.z - 0.36, 0.2 + R() * 0.1]);
  for (let i = 0; i < 5; i++) votiveSpots.push([ALT.x - 1.05 + i * 0.17, TOP, ALT.z - 0.12, 0.13 + R() * 0.05]);
  const stepRows = low ? 1 : 3;
  for (let k = 0; k < stepRows; k++) {
    const y = 0.2 * (k + 1), z = -6.6 + 0.32 * (2 - k) + 0.16;
    for (let x = -3.8; x <= 3.8; x += low ? 0.5 : 0.3) {
      if (Math.abs(x) < 1.0) continue;
      votiveSpots.push([x + (R() - 0.5) * 0.08, y, z + (R() - 0.5) * 0.06, 0.14 + R() * 0.12]);
    }
  }
  // 台基前沿
  for (let x = -8.2; x <= 8.2; x += low ? 1.2 : 0.7) { if (Math.abs(x) < 4.3) continue; votiveSpots.push([x, 0.6, -6.75, 0.16 + R() * 0.1]); }
  const votives = new THREE.InstancedMesh(votiveGeometry(), bronze, votiveSpots.length);
  votiveSpots.forEach(([x, y, z, s], i) => votives.setMatrixAt(i, m4.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (R() - 0.5) * 0.5, 0)), V(s, s, s))));
  group.add(votives);
  // 莲花（插在罐子里 + 散放在桌上）、面包、罐子
  const lotusGeo = merge([...lotusParts(V(0, 0, 0), 0.11), part(cyl(0.008, 0.008, 0.3, 4), C.green, { p: [0, -0.15, 0] })]);
  const jarGeo = merge([part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.07, 0.02), new THREE.Vector2(0.1, 0.12), new THREE.Vector2(0.08, 0.24), new THREE.Vector2(0.045, 0.3), new THREE.Vector2(0.06, 0.33)], 10), '#ffffff')]);
  const breadGeo = merge([part(new THREE.ConeGeometry(0.06, 0.16, 8), '#b07a3e', { p: [0, 0.08, 0] }), part(sph(0.05, 8, 6), '#c48a4a', { p: [0.1, 0.03, 0.02], s: [1.3, 0.6, 1] })]);
  const jarSpots = [[-0.95, 0.22], [0.98, 0.25], [-0.3, 0.3], [0.35, -0.1]];
  const jars = new THREE.InstancedMesh(jarGeo, paint, jarSpots.length + 6);
  const lotusI = new THREE.InstancedMesh(lotusGeo, paint, jarSpots.length * 3 + 10);
  let li = 0, ji = 0;
  const jarCols = ['#3a8fa0', '#a8442a', '#2a5aa8', '#c98a3a', '#3a8fa0', '#a8442a', '#c98a3a', '#2a5aa8', '#a8442a', '#3a8fa0'];
  jarSpots.forEach(([dx, dz]) => {
    const p = V(ALT.x + dx, TOP, ALT.z + dz);
    jars.setMatrixAt(ji, m4.compose(p, new THREE.Quaternion(), s4)); jars.setColorAt(ji, new THREE.Color(jarCols[ji])); ji++;
    for (let k = 0; k < 3; k++) {
      lotusI.setMatrixAt(li++, m4.compose(p.clone().add(V((k - 1) * 0.07, 0.44 + (k % 2) * 0.06, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (k - 1) * 0.35)), s4));
    }
  });
  // 地上的大罐（酒、啤酒）
  for (const [x, z] of [[-1.6, -3.5], [1.55, -3.3], [-1.75, -4.4], [3.6, -5.6], [-3.4, -5.7], [1.8, -4.7]]) {
    const s = 1.6 + R() * 0.8;
    jars.setMatrixAt(ji, m4.compose(V(x, 0, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), V(s, s, s))); jars.setColorAt(ji, new THREE.Color(jarCols[ji])); ji++;
  }
  for (let k = 0; k < 10; k++) {
    const p = V(ALT.x - 1.0 + R() * 1.4, TOP + 0.02, ALT.z + 0.1 + R() * 0.3);
    lotusI.setMatrixAt(li++, m4.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, R() * 6, 0)), V(0.8, 0.8, 0.8)));
  }
  lotusI.count = li;
  const breads = new THREE.InstancedMesh(breadGeo, paint, 8);
  for (let k = 0; k < 8; k++) breads.setMatrixAt(k, m4.compose(V(ALT.x - 0.65 + (k % 4) * 0.2, TOP, ALT.z + 0.15 + Math.floor(k / 4) * 0.18), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), s4));
  group.add(jars, lotusI, breads);
  // 地上撒的花瓣
  const petalN = low ? 40 : 110;
  const petals = new THREE.InstancedMesh(new THREE.CircleGeometry(0.035, 5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }), petalN);
  for (let k = 0; k < petalN; k++) {
    const a = R() * Math.PI * 2, r = 0.6 + Math.pow(R(), 0.7) * 3.2;
    petals.setMatrixAt(k, m4.compose(V(ALT.x + Math.cos(a) * r * 1.3, 0.005 + R() * 0.004, ALT.z + 0.8 + Math.sin(a) * r * 0.8), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), V(1, 1, 1.6)));
    petals.setColorAt(k, new THREE.Color(['#f2d0dc', '#c6d6f4', '#f4ead8', '#e8b85a'][k % 4]));
  }
  group.add(petals);

  // ── 火盆和油灯
  const brazierGeo = merge([
    ...[0, 1, 2].map(k => { const a = k / 3 * Math.PI * 2; return between(l => cyl(0.025, 0.03, l, 6), '#5a4a30', [Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32], [Math.cos(a) * 0.12, 1.2, Math.sin(a) * 0.12]); }),
    part(new THREE.LatheGeometry([new THREE.Vector2(0.05, 0), new THREE.Vector2(0.3, 0.06), new THREE.Vector2(0.42, 0.22), new THREE.Vector2(0.44, 0.25)], 14), '#6a5434', { p: [0, 1.12, 0] }),
    part(new THREE.SphereGeometry(0.34, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#ff7a2a', { p: [0, 1.28, 0], s: [1, 0.25, 1] }),
  ]);
  const braziers = new THREE.InstancedMesh(brazierGeo, bronze, 2);
  const BZ = [V(-2.3, 0, -4.6), V(2.3, 0, -4.6)];
  BZ.forEach((p, i) => braziers.setMatrixAt(i, m4.compose(p, new THREE.Quaternion(), s4)));
  group.add(braziers);
  const lampGeo = merge([part(new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.06, 0.005), new THREE.Vector2(0.075, 0.035), new THREE.Vector2(0.065, 0.04)], 10), C.clay), part(box(0.04, 0.02, 0.06), C.clay, { p: [0, 0.03, 0.07] })]);
  const lampSpots = [];
  for (let x = -8.2; x <= 8.2; x += low ? 1.8 : 0.9) { if (Math.abs(x) < 4.2) continue; lampSpots.push(V(x + 0.35, 0.6, -6.7)); }
  for (const x of [-3.9, 3.9]) for (let k = 0; k < 3; k++) lampSpots.push(V(x, 0.2 * (k + 1), -6.6 + 0.32 * (2 - k) + 0.16));
  for (const [x, z] of [[-1.0, -0.38], [-0.5, -0.4], [0.2, -0.38], [0.85, -0.36], [-0.15, 0.3]]) lampSpots.push(V(ALT.x + x, TOP, ALT.z + z));
  for (const s of [-1, 1]) for (const dz of [-1.1, 1.1]) lampSpots.push(V(s * 0.85, 2.0, -9.0 + dz));
  for (const z of colZ) { lampSpots.push(V(5.4 - 0.62, 0.22, z)); lampSpots.push(V(-5.4 + 0.62, 0.22, z)); }
  if (!low) for (let z = 9.5; z > -6; z -= 2.2) lampSpots.push(V(-6.5, 0.0, z + 0.4));
  const lamps = new THREE.InstancedMesh(lampGeo, paint, lampSpots.length);
  lampSpots.forEach((p, i) => lamps.setMatrixAt(i, m4.compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6, 0)), s4)));
  group.add(lamps);
  // 火焰：灯焰 + 火盆的大火苗
  const flameGeo = (() => {
    const g = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.35, 0.1), new THREE.Vector2(0.5, 0.3), new THREE.Vector2(0.42, 0.62), new THREE.Vector2(0.2, 0.95), new THREE.Vector2(0, 1.3)], 12);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    const c0 = new THREE.Color('#fff0b0'), c1 = new THREE.Color('#ff9a30'), c2 = new THREE.Color('#b8300a'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) / 1.3; if (k < 0.45) c.copy(c0).lerp(c1, k / 0.45); else c.copy(c1).lerp(c2, (k - 0.45) / 0.55); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  })();
  const flameList = [];
  lampSpots.forEach(p => flameList.push({ p: p.clone().add(V(0, 0.04, 0.07)), s: 0.05 }));
  BZ.forEach(p => { for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; flameList.push({ p: p.clone().add(V(Math.cos(a) * 0.16 * (k ? 1 : 0), 1.3, Math.sin(a) * 0.16 * (k ? 1 : 0))), s: k ? 0.28 : 0.42 }); } });
  const flames = new THREE.InstancedMesh(flameGeo, flameMat, flameList.length);
  flames.frustumCulled = false;
  group.add(flames);
  const glowItems = [
    ...lampSpots.map(p => ({ position: p.clone().add(V(0, 0.1, 0.07)), size: 0.38, color: '#ffb060', intensity: 0.75 })),
    ...BZ.map(p => ({ position: p.clone().add(V(0, 1.55, 0)), size: 2.6, color: '#ff9a40', intensity: 0.75 })),
  ];

  // ── 人物
  const figs = [];
  const addFig = (role, x, z, ry, y = 0) => { const f = placeFigure(people, role, x, z, ry, y, R() * 10); group.add(f.root); figs.push(f); return f; };
  addFig('offerer', 0.15, -2.75, Math.PI);
  addFig('priest', -1.75, -3.7, Math.PI * 0.62);
  addFig('sistrum', 2.6, -1.4, -Math.PI * 0.62);
  addFig('pilgrimF', 1.25, -2.3, Math.PI * 0.85);
  addFig('dancer', -2.9, -0.4, Math.PI * 0.3);
  addFig('clapperF', -4.0, -0.3, 1.5);
  addFig('drummer', -3.3, -1.5, 0.49);
  {
    // 竖琴手：跪坐，弓形竖琴在身前
    const hp = addFig('harpist', 1.2, 1.4, -Math.PI * 0.42);
    const neck = new THREE.CatmullRomCurve3([V(0, 0.22, 0.32), V(0, 0.7, 0.52), V(0, 1.15, 0.5), V(0, 1.42, 0.3)]);
    const H = [
      part(new THREE.TubeGeometry(neck, 16, 0.025, 6), '#7a4a24'),
      part(sph(1, 10, 8), C.blue, { p: [0, 0.3, 0.34], s: [0.09, 0.16, 0.08], r: [0.3, 0, 0] }),
      part(new THREE.ConeGeometry(0.05, 0.08, 6), C.gold, { p: [0, 1.46, 0.28] }),
    ];
    for (let k = 0; k < 8; k++) {
      const a = neck.getPoint(0.25 + k * 0.09), b = V(0, 0.3 + k * 0.02, 0.36 - k * 0.012);
      H.push(between(l => cyl(0.003, 0.003, l, 3), '#f0e0b0', a, b));
    }
    hp.root.add(new THREE.Mesh(merge(H), people));
  }
  if (!low) {
    addFig('sistrum', 3.4, -0.4, -Math.PI * 0.58);
    addFig('clapperM', -1.4, -1.0, -0.98);
    addFig('dancer', -2.2, 0.1, -Math.PI * 0.2);
    addFig('clapperF', -3.9, 1.0, 2.31);
    addFig('pilgrim', 3.6, 2.4, -Math.PI * 0.8);
    addFig('bearer', 4.3, -0.9, Math.PI * 0.95);
    addFig('pilgrimF', -0.6, -1.9, Math.PI * 1.05);
    addFig('clapperM', -4.6, 3.2, Math.PI * 0.75);
  }

  // ── 运河上的节庆船（希罗多德：一船船的人，奏乐、拍手、唱歌）
  const hullTex = hullTexture();
  const hullMat = new THREE.MeshStandardMaterial({ map: hullTex, side: THREE.DoubleSide, roughness: 0.85 });
  const boats = [];
  const makeBoat = (scale, crew, x, speed, offset, dir) => {
    const b = new THREE.Group();
    const hull = new THREE.Mesh(hullGeometry(), hullMat);
    b.add(hull);
    const D = [];
    for (const s of [-1, 1]) {
      D.push(part(new THREE.ConeGeometry(0.22, 0.45, 10, 1, true), C.green, { p: [0, 1.05, s * 3.32], r: [s * 0.5 + Math.PI, 0, 0] }));
      D.push(part(sph(0.08, 8, 6), C.gold, { p: [0, 0.84, s * 3.25] }));
    }
    if (crew > 2) {
      for (const [x2, z2] of [[-0.42, -0.9], [0.42, -0.9], [-0.42, 0.7], [0.42, 0.7]]) D.push(part(cyl(0.025, 0.025, 1.6, 5), '#6a4a2a', { p: [x2, 0.6, z2] }));
      for (let k = 0; k < 5; k++) D.push(part(box(1.0, 0.03, 1.7 / 5), k % 2 ? C.red : '#efe4cc', { p: [0, 1.4, -0.9 + (k + 0.5) * 1.6 / 5] }));
      D.push(part(box(0.9, 0.08, 1.4), '#6a4a2a', { p: [0, -0.18, -0.1] }));
    }
    b.add(new THREE.Mesh(merge(D), paint));
    const crewList = crew > 2
      ? [['boatClap', -0.25, -0.5, 0.6], ['boatClap', 0.25, 0.2, -0.5], ['clapperF', 0.0, 1.3, Math.PI], ['steer', 0.0, -2.2, 0], ['boatClap', 0.25, -1.2, -0.7]]
      : [['steer', 0, -1.6, 0], ['boatClap', 0, 0.6, Math.PI]];
    const bf = [];
    crewList.slice(0, low ? 2 : crewList.length).forEach(([role, x2, z2, ry], k) => {
      const f = placeFigure(people, role, x2, z2, ry, -0.32, k * 1.7 + offset);
      b.add(f.root); bf.push(f);
    });
    const lamps2 = glowPoints([{ position: V(0.42, 1.45, 0.7), size: 0.8, color: '#ffb060', intensity: 0.9 }, { position: V(-0.42, 1.45, -0.9), size: 0.8, color: '#ffb060', intensity: 0.9 }]);
    if (crew > 2) b.add(lamps2);
    b.scale.setScalar(scale);
    b.position.set(x, -0.62, 0);
    if (dir < 0) b.rotation.y = Math.PI;
    group.add(b);
    boats.push({ b, bf, speed, offset, dir, lamps: lamps2 });
  };
  makeBoat(1, 5, -12.0, 0.55, 0, 1);
  if (!low) makeBoat(0.75, 2, -17.5, 0.35, 30, -1);
  updaters.push((dt, t) => {
    for (const bt of boats) {
      const span = 64;
      const z = ((t * bt.speed + bt.offset + 20) % span) - span / 2;
      bt.b.position.z = bt.dir > 0 ? -z : z;
      bt.b.position.y = -0.62 + Math.sin(t * 1.3 + bt.offset) * 0.025;
      bt.b.rotation.z = Math.sin(t * 0.9 + bt.offset) * 0.025;
      bt.bf.forEach(f => f.update(t));
      bt.lamps.update(t);
    }
  });

  // ── 棕榈、对岸的房子、远处的方尖碑
  const palmSpots = [[-6.2, 10.6], [-23.5, -5], [-24, 6], [12.2, 2], [12.8, -5.5], [12.0, 9.5], [-6, -16.5], [7.5, -16.8], [2, -17.5]];
  const farPalms = low ? 6 : 14;
  for (let k = 0; k < farPalms; k++) {
    const a = Math.PI - 0.75 + (k + R() * 0.6) / farPalms * 1.5, r = Math.min(36, Math.max(26 + R() * 8, 23.6 / Math.abs(Math.cos(a))));
    palmSpots.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  const trunkGeo = (() => {
    const g = new THREE.CylinderGeometry(0.14, 0.22, 1, 7, 10);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.pow(y, 2) * 0.6); }
    g.computeVertexNormals();
    return g;
  })();
  const trunkTex = trunkTexture(); trunkTex.repeat.set(1, 6);
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ map: trunkTex, roughness: 1 }), palmSpots.length);
  const crownGeo = (() => {
    const parts = [];
    const n = 14, L = 2.9;
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(0.9, L, 2, 10);
      g.translate(0, L / 2, 0);
      const p = g.attributes.position;
      const elev = [0.95, 0.55, 0.2, -0.15][i % 4] + (Math.sin(i * 7.1) * 0.15);
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k), u = y / L, x = p.getX(k);
        const fwd = y * Math.cos(elev), up = y * Math.sin(elev) - 0.2 * y * y + Math.abs(x) * 0.45;
        p.setXYZ(k, x, up, fwd);
      }
      g.rotateY(i / n * Math.PI * 2 + (i % 2) * 0.22);
      parts.push(g);
    }
    return mergeGeometriesSafe(parts);
  })();
  const crownMat = new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9 });
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, palmSpots.length);
  palmSpots.forEach(([x, z], i) => {
    const h = 7.5 + R() * 4.5;
    const y = x < -22 ? -0.3 : 0;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6.28, 0));
    trunks.setMatrixAt(i, m4.compose(V(x, y, z), q, V(1, h, 1)));
    const top = V(0.6, h, 0).applyQuaternion(q).add(V(x, y, z));
    crowns.setMatrixAt(i, m4.compose(top, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, R() * 6.28, 0)), V(1.2, 1.2, 1.2)));
    crowns.setColorAt(i, new THREE.Color().setHSL(0.2 + R() * 0.06, 0.35, 0.6 + R() * 0.2));
  });
  group.add(trunks, crowns);
  const houseN = low ? 8 : 16;
  const houses = new THREE.InstancedMesh(box(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), houseN * 2);
  const windowGlows = [];
  for (let k = 0; k < houseN; k++) {
    const a = Math.PI - 0.62 + (k + R() * 0.5) / houseN * 1.24, rr = Math.min(35, Math.max(28 + R() * 5, 25.5 / Math.abs(Math.cos(a))));
    const z = Math.sin(a) * rr, x = Math.cos(a) * rr;
    const w = 2.0 + R() * 2.2, h = 2.0 + R() * 2.4, d = 2.2 + R() * 1.6;
    const hq = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (R() - 0.5) * 0.3, 0));
    houses.setMatrixAt(k * 2, m4.compose(V(x, -0.3, z), hq, V(d, h, w)));
    houses.setColorAt(k * 2, new THREE.Color().setHSL(0.07, 0.35, 0.36 + R() * 0.12));
    houses.setMatrixAt(k * 2 + 1, m4.compose(V(x - d * 0.2, -0.3 + h, z + (R() - 0.5) * w * 0.4), hq, V(d * 0.45, 0.6 + R() * 1.1, w * 0.4)));
    houses.setColorAt(k * 2 + 1, new THREE.Color().setHSL(0.07, 0.3, 0.32 + R() * 0.1));
    if (R() < 0.7) windowGlows.push({ position: V(x + d / 2 + 0.05, -0.3 + h * 0.55, z + (R() - 0.5) * w * 0.5), size: 0.7, color: '#ffa850', intensity: 0.85 });
  }
  group.add(houses);
  // 对岸的火把队伍
  const torchN = low ? 6 : 14;
  for (let k = 0; k < torchN; k++) windowGlows.push({ position: V(-23.4 - R() * 1.5, 0.9 + R() * 0.4, -18 + k * (36 / torchN) + R()), size: 1.2, color: '#ffa040', intensity: 1 });
  struct.push(part(new THREE.CylinderGeometry(0.15, 0.55, 14, 4), '#cdb08a', { p: [-30, 6.7, -18], r: [0, Math.PI / 4, 0] }));
  struct.push(part(new THREE.ConeGeometry(0.22, 0.6, 4), '#f0c860', { p: [-30, 14, -18], r: [0, Math.PI / 4, 0] }));
  struct.push(part(frustumBox(5, 4.2, 9, 2, 1.6), '#b89c74', { p: [-31, -0.3, 11], r: [0, 0.35, 0] }));
  struct.push(part(frustumBox(5, 4.2, 9, 2, 1.6), '#b89c74', { p: [-29, -0.3, 17.5], r: [0, 0.35, 0] }));
  const allGlows = glowPoints([...glowItems, ...windowGlows]);
  group.add(allGlows);

  // ── 装饰：柱间的花环
  {
    const G = [];
    const cols = [C.blue, C.red, '#e8d050', C.green];
    for (const x of [5.4, -5.4]) for (let i = 0; i < colZ.length - 1; i++) {
      const za = colZ[i] - 0.5, zb = colZ[i + 1] + 0.5;
      const y0 = topY - 0.2;
      const pts = []; for (let k = 0; k <= 12; k++) { const u = k / 12; pts.push(V(x + (x > 0 ? -0.42 : 0.42), y0 - Math.sin(u * Math.PI) * 0.6, za + (zb - za) * u)); }
      for (let k = 0; k < 12; k++) G.push(between(l => cyl(0.035, 0.035, l, 5), cols[k % 4], pts[k], pts[k + 1]));
    }
    struct.push(...G);
  }

  const structMesh = new THREE.Mesh(merge(struct), paint);
  group.add(structMesh);

  // ── 庭院里的真猫（装饰）
  const coats = [
    { base: '#b8925a', dark: '#5e4428', light: '#e0c89a', stripes: true },
    { base: '#8a7a6a', dark: '#3a3028', light: '#c8b8a0', stripes: true },
    { base: '#2a2420', dark: '#14100c', light: '#4a3e34' },
    { base: '#c8a070', dark: '#8a5a30', light: '#ecd8b0' },
  ];
  const catMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const realCats = [
    { pose: 'sit', coat: 0, p: [0.35, 0, 2.6], ry: Math.PI - 0.15 },
    { pose: 'side', coat: 3, p: [-1.0, 0.6, -7.6], ry: 1.4 },
    { pose: 'loaf', coat: 1, p: [-3.2, 0.6, -7.3], ry: 0.4 },
    { pose: 'sit', coat: 2, p: [-6.35, 0.0, 3.4], ry: -Math.PI / 2 },
    { pose: 'curl', coat: 3, p: [-5.1, 0, 4.0], ry: 1.2 },
  ];
  if (!low) realCats.push({ pose: 'loaf', coat: 0, p: [4.3, 0.6, -7.0], ry: -0.5 });
  const catObjs = realCats.map(c => {
    const m = new THREE.Mesh(catGeometry(c.pose, coats[c.coat]), catMat);
    m.position.set(...c.p); m.rotation.y = c.ry;
    m.scale.setScalar(1.05);
    group.add(m);
    return m;
  });

  // ── 雾：远处偏紫的暮色
  const fog = new THREE.Fog('#4a3a4a', 22, 70);
  const fogDusk = new THREE.Color('#5a4048'), fogNight = new THREE.Color('#141628');
  const hemiSkyDusk = new THREE.Color('#7a78b0'), hemiSkyNight = new THREE.Color('#2a3260');
  const sunDusk = new THREE.Color('#ff9456'), sunNight = new THREE.Color('#6a7ab0');

  // ── 每帧
  const fl = new THREE.Matrix4(), flQ = new THREE.Quaternion(), flS = new THREE.Vector3();
  function update(dt, t) {
    const night = smooth(4, 150, t); // 黄昏 → 入夜
    nightSky.material.opacity = night * 0.95;
    stars.material.opacity = 0.18 + 0.82 * night;
    afterglow.material.opacity = 0.85 * (1 - night * 0.7);
    sun.intensity = 1.45 * (1 - night) + 0.3 * night;
    sun.color.copy(sunDusk).lerp(sunNight, night);
    hemi.intensity = 0.78 - 0.33 * night;
    hemi.color.copy(hemiSkyDusk).lerp(hemiSkyNight, night);
    fog.color.copy(fogDusk).lerp(fogNight, night);
    allGlows.material.uniforms.uFade.value = 0.8 + 0.4 * night;
    const fk = 0.85 + 0.15 * Math.sin(t * 13) * Math.sin(t * 7.3 + 1);
    fire.intensity = 32 * fk * (1 + 0.3 * night);
    shrineLight.intensity = 22 * (0.95 + 0.05 * Math.sin(t * 9)) * (1 + 0.2 * night);
    for (let i = 0; i < flameList.length; i++) {
      const f = flameList[i];
      const k = 0.85 + 0.25 * Math.sin(t * 11 + i * 1.7) * Math.sin(t * 6.1 + i);
      flS.set(f.s * (0.9 + 0.1 * Math.sin(t * 8 + i)), f.s * k * 1.6, f.s * (0.9 + 0.1 * Math.cos(t * 9 + i)));
      flQ.setFromEuler(new THREE.Euler(Math.sin(t * 5 + i) * 0.12, 0, Math.cos(t * 4 + i) * 0.12));
      flames.setMatrixAt(i, fl.compose(f.p, flQ, flS));
    }
    flames.instanceMatrix.needsUpdate = true;
    allGlows.update(t);
    figs.forEach(f => f.update(t));
    catObjs.forEach((c, i) => { c.scale.y = 1.05 * (1 + 0.025 * Math.sin(t * 1.6 + i * 2)); });
    updaters.forEach(u => u(dt, t));
  }
  update(0, 0);

  const spawn = { position: V(-0.2, 1.6, 6.0), target: V(-1.5, 2.1, -6) };
  const catSpots = [
    { id: 'shrine', label: '神像台座边', position: V(1.4, 0.6, -7.6), state: 'sit' },
    { id: 'offering', label: '供桌上', position: V(ALT.x + 0.62, TOP, ALT.z + 0.05), state: 'paw' },
    { id: 'column', label: '柱础', position: V(4.6, 0, -2.6), state: 'sleep' },
    { id: 'water', label: '水边', position: V(-6.45, 0, -0.8), state: 'look' },
    { id: 'steps', label: '台阶', position: V(-0.5, 0.6, -6.85), state: 'groom' },
  ];
  const hotspots = [
    { id: 'bastet', label: '芭丝特神像', position: V(0, 4.6, -9.0) },
    { id: 'offerings', label: '还愿猫像', position: V(ALT.x - 0.4, 1.35, ALT.z) },
    { id: 'festival', label: '节庆的人', position: V(-2.9, 2.0, -0.4) },
    { id: 'cats', label: '庭院的猫', position: V(0.35, 0.6, 2.6) },
  ];

  return {
    group,
    background: new THREE.Color('#2a2238'),
    fog,
    spawn,
    catSpots,
    hotspots,
    update,
    dispose() { disposeOnce(group); env.dispose(); },
  };
}

function mergeGeometriesSafe(list) {
  const parts = list.map(g => part(g, '#ffffff'));
  return merge(parts);
}

// ───────────────────────── 放出来的道具 ─────────────────────────
// 旋转的金色安卡、莲花、小青铜猫还愿像、圣甲虫

export function buildReleaseProps() {
  const env = envTexture(
    [[0, '#3a3a5a'], [0.4, '#a08070'], [0.5, '#ffe0a8'], [0.6, '#8a6040'], [1, '#2a1c12']],
    [{ u: 0.2, v: 0.4, r: 0.1, color: 'rgba(255,240,200,1)' }, { u: 0.7, v: 0.35, r: 0.08, color: 'rgba(255,220,160,1)' }],
  );
  // 安卡
  const ankhShape = new THREE.Shape();
  ankhShape.moveTo(-0.025, -0.2); ankhShape.lineTo(0.025, -0.2); ankhShape.lineTo(0.022, 0.0); ankhShape.lineTo(0.1, 0.005); ankhShape.lineTo(0.1, 0.045);
  ankhShape.lineTo(0.03, 0.045); ankhShape.bezierCurveTo(0.09, 0.08, 0.08, 0.2, 0.0, 0.2); ankhShape.bezierCurveTo(-0.08, 0.2, -0.09, 0.08, -0.03, 0.045);
  ankhShape.lineTo(-0.1, 0.045); ankhShape.lineTo(-0.1, 0.005); ankhShape.lineTo(-0.022, 0.0); ankhShape.closePath();
  const hole = new THREE.Path(); hole.moveTo(0, 0.07); hole.bezierCurveTo(0.045, 0.08, 0.045, 0.16, 0, 0.165); hole.bezierCurveTo(-0.045, 0.16, -0.045, 0.08, 0, 0.07);
  ankhShape.holes.push(hole);
  const ankhGeo = new THREE.ExtrudeGeometry(ankhShape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2, curveSegments: 10 });
  ankhGeo.center();
  const lotusGeo = merge([...lotusParts(V(0, 0, 0), 0.1), part(new THREE.CircleGeometry(0.11, 12), '#3d7a4c', { r: [-Math.PI / 2, 0, 0], p: [0, -0.005, 0] })]);
  const votiveGeo = bastetGeometry({ lowpoly: true, bronze: '#5a4a30', gold: '#e2b448' });
  const scarabGeo = merge([
    part(sph(1, 14, 10), '#2a6a9a', { s: [0.055, 0.03, 0.075], p: [0, 0.02, -0.01] }),
    part(sph(1, 10, 8), '#2a6a9a', { s: [0.035, 0.022, 0.025], p: [0, 0.018, 0.07] }),
    part(box(0.004, 0.004, 0.13), '#e8c060', { p: [0, 0.05, -0.01] }),
    ...[-1, 1].flatMap(s => [-0.04, 0, 0.04].map(z => part(cyl(0.005, 0.004, 0.06, 4), '#e8c060', { p: [s * 0.065, 0.01, z], r: [0, 0, s * 1.2] }))),
    part(new THREE.TorusGeometry(0.03, 0.006, 6, 14, Math.PI), '#e8c060', { p: [0, 0.02, 0.095], r: [-Math.PI / 2, 0, 0] }),
  ]);
  const goldM = () => metal('#f0c050', { roughness: 0.22, metalness: 1, envMap: env, envMapIntensity: 1.6 });
  const kinds = [
    { count: 3, mode: 'spin', speed: [1.6, 2.6], life: [4.5, 6], spinY: 4, scale: [0.9, 1.2], create: () => { const m = goldM(); return { object: new THREE.Mesh(ankhGeo, m), materials: [m] }; } },
    { count: 4, mode: 'spin', speed: [1.2, 2.2], life: [4.5, 6.5], spinY: 1, scale: [1.0, 1.4], create: () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }); return { object: new THREE.Mesh(lotusGeo, m), materials: [m] }; }, lieX: 0 },
    { count: 3, mode: 'spin', speed: [1.4, 2.4], life: [4.5, 6], spinY: 2, scale: [0.22, 0.3], create: () => { const m = metal('#ffffff', { vertexColors: true, roughness: 0.32, metalness: 0.85, envMap: env, envMapIntensity: 1.4 }); return { object: new THREE.Mesh(votiveGeo, m), materials: [m] }; }, lieX: 0 },
    { count: 1, mode: 'spin', speed: [1.4, 2.0], life: [5, 6.5], spinY: 2.5, scale: [1.3, 1.5], create: () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35, envMap: env }); return { object: new THREE.Mesh(scarabGeo, m), materials: [m] }; }, lieX: 0 },
  ];
  const em = createEmitter(kinds, { maxAlive: 66 });
  return {
    group: em.group,
    emit(origin, dir) { em.emit(origin, dir); },
    update(dt, t) { em.update(dt, t); },
    dispose() { em.dispose(); ankhGeo.dispose(); lotusGeo.dispose(); votiveGeo.dispose(); scarabGeo.dispose(); env.dispose(); },
    get floorY() { return em.floorY; },
    set floorY(v) { em.floorY = v; },
  };
}
