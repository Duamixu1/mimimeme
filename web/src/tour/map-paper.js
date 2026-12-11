// 沙盘纸面：一张手绘感的老地图（CanvasTexture）。
// 底图两种来源：程序化（淡青海面 + 等深水线 + 黄土色大陆 + 墨线海岸 + 经纬网），
// 或 Tripo 按程序化底图重绘的插画（public/tour/map-models/paper.jpg，传 base）。
// 上面叠的字、爪印、罗盘、标题框、图框始终由代码画，保证和猫的路线、楼的位置对齐。
import * as THREE from 'three';
import { RADIUS, LAND, PLACE_NAMES, mulberry } from './map-layout.js';

const SERIF = "'Songti SC','STSong','Noto Serif SC','Noto Serif CJK SC','Source Han Serif SC',serif";
const INKC = '#3a2e25';

export function paperMapTexture(opts = {}) {
  const t = new THREE.CanvasTexture(paperMapCanvas(opts));
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// refOnly：只画海和陆地（给 Tripo 重绘用的参考图）；base：已经重绘好的底图
export function paperMapCanvas({ size = 2048, route = [], base = null, refOnly = false } = {}) {
  const S = size;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const px = (x) => (x / (RADIUS * 2) + 0.5) * S;     // 沙盘 x → 像素
  const pz = (z) => (z / (RADIUS * 2) + 0.5) * S;     // 沙盘 z → 像素（上 = 北 = -z）
  const m = (v) => v / (RADIUS * 2) * S;              // 米 → 像素
  const rnd = mulberry(1857);

  // 纸底
  g.fillStyle = '#ece2c8'; g.fillRect(0, 0, S, S);

  // 圆形图面内：海
  g.save();
  g.beginPath(); g.arc(S / 2, S / 2, S / 2 - m(0.012), 0, Math.PI * 2); g.clip();
  if (base) g.drawImage(base, 0, 0, S, S);
  else g.fillStyle = '#cfdcd2', g.fillRect(0, 0, S, S);

  const landPath = (pts) => {
    const P = pts.map(([x, z]) => [px(x), pz(z)]);
    const n = P.length;
    g.beginPath();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let s = mid(P[n - 1], P[0]);
    g.moveTo(s[0], s[1]);
    for (let i = 0; i < n; i++) { const e = mid(P[i], P[(i + 1) % n]); g.quadraticCurveTo(P[i][0], P[i][1], e[0], e[1]); }
    g.closePath();
  };
  const lands = Object.values(LAND);

  if (!base) {
  // 水线：沿海岸一圈圈外扩的细线（老海图的画法）
  g.lineJoin = 'round';
  for (let k = 5; k >= 1; k--) {
    for (const L of lands) { landPath(L); g.lineWidth = m(0.0105) * k + m(0.0018); g.strokeStyle = 'rgba(70,110,118,0.38)'; g.stroke(); }
    for (const L of lands) { landPath(L); g.lineWidth = m(0.0105) * k; g.strokeStyle = '#cfdcd2'; g.stroke(); }
  }
  // 海面小波纹
  g.strokeStyle = 'rgba(70,110,118,0.25)'; g.lineWidth = m(0.0012);
  for (let i = 0; i < 90; i++) {
    const x = (rnd() - 0.5) * 1.15, z = (rnd() - 0.5) * 1.15;
    if (Math.hypot(x, z) > 0.56) continue;
    let land = false;
    for (const L of lands) { landPath(L); if (g.isPointInPath(px(x), pz(z))) { land = true; break; } }
    if (land) continue;
    const w = m(0.008);
    g.beginPath();
    g.moveTo(px(x) - w, pz(z));
    g.quadraticCurveTo(px(x) - w / 2, pz(z) - w * 0.6, px(x), pz(z));
    g.quadraticCurveTo(px(x) + w / 2, pz(z) - w * 0.6, px(x) + w, pz(z));
    g.stroke();
  }

  // 陆地
  for (const L of lands) {
    landPath(L);
    g.fillStyle = '#e6d3a3'; g.fill();
  }
  // 陆地内侧一圈浅晕（更像手工上色）
  g.save();
  for (const L of lands) { landPath(L); g.save(); g.clip(); g.lineWidth = m(0.02); g.strokeStyle = 'rgba(190,150,90,0.35)'; g.stroke(); g.restore(); }
  g.restore();
  for (const L of lands) { landPath(L); g.lineWidth = m(0.0028); g.strokeStyle = INKC; g.stroke(); }
  if (refOnly) { g.restore(); return c; }

  // 经纬网
  g.strokeStyle = 'rgba(120,80,50,0.22)'; g.lineWidth = m(0.0012);
  g.setLineDash([m(0.008), m(0.006)]);
  for (let i = -5; i <= 5; i++) {
    g.beginPath(); g.moveTo(px(i * 0.1), 0); g.lineTo(px(i * 0.1), S); g.stroke();
    g.beginPath(); g.moveTo(0, pz(i * 0.1)); g.lineTo(S, pz(i * 0.1)); g.stroke();
  }
  g.setLineDash([]);
  }

  // 地名
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const p of PLACE_NAMES) {
    g.font = `${p.sea ? 'italic ' : ''}600 ${m(p.size)}px ${SERIF}`;
    g.fillStyle = p.sea ? 'rgba(50,90,100,0.75)' : 'rgba(90,60,35,0.8)';
    const t = p.text.split('').join(p.sea ? '  ' : ' ');
    g.fillText(t, px(p.at[0]), pz(p.at[1]));
  }

  // 白猫的路线：一串交替的爪印
  if (route.length > 1) {
    const step = 0.026;
    let acc = 0, left = false;
    for (let i = 0; i < route.length; i++) {
      const a = route[i], b = route[(i + 1) % route.length];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 1e-6) continue;
      let t = acc;
      while (t < len) {
        const x = a[0] + dx * t / len, z = a[1] + dz * t / len;
        const ang = Math.atan2(dz, dx);
        const off = (left ? 1 : -1) * 0.006;
        paw(g, px(x - Math.sin(ang) * off), pz(z + Math.cos(ang) * off), ang + Math.PI / 2, m(0.0062));
        left = !left;
        t += step;
      }
      acc = t - len;
    }
  }

  // 罗盘（左上）
  compass(g, px(-0.43), pz(-0.33), m(0.055), m);

  // 标题框（前沿正中）
  const cx = px(0), cy = pz(0.505), bw = m(0.3), bh = m(0.07);
  g.fillStyle = '#f3ead2'; g.strokeStyle = INKC; g.lineWidth = m(0.0025);
  g.fillRect(cx - bw / 2, cy - bh / 2, bw, bh); g.strokeRect(cx - bw / 2, cy - bh / 2, bw, bh);
  g.lineWidth = m(0.001); g.strokeRect(cx - bw / 2 + m(0.004), cy - bh / 2 + m(0.004), bw - m(0.008), bh - m(0.008));
  g.fillStyle = INKC; g.font = `700 ${m(0.024)}px ${SERIF}`;
  g.fillText('九 命 猫 · 四 馆 寻 猫', cx, cy - m(0.009));
  g.font = `500 ${m(0.0125)}px ${SERIF}`; g.fillStyle = 'rgba(58,46,37,0.8)';
  g.fillText('东京 · 首尔 · 伦敦 · 纽约', cx, cy + m(0.018));
  // 红色小印章
  g.fillStyle = '#b8402e';
  g.fillRect(cx + bw / 2 - m(0.03), cy - m(0.012), m(0.022), m(0.022));
  g.fillStyle = '#f3ead2'; g.font = `700 ${m(0.0145)}px ${SERIF}`;
  g.fillText('猫', cx + bw / 2 - m(0.019), cy - m(0.001));
  g.restore();

  // 图框：双圈 + 刻度
  g.strokeStyle = INKC;
  g.lineWidth = m(0.004); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - m(0.012), 0, Math.PI * 2); g.stroke();
  g.lineWidth = m(0.0015); g.beginPath(); g.arc(S / 2, S / 2, S / 2 - m(0.03), 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 144; i++) {
    const a = i / 144 * Math.PI * 2, r0 = S / 2 - m(0.03), r1 = r0 + m(i % 4 === 0 ? 0.018 : 0.009);
    g.lineWidth = m(i % 4 === 0 ? 0.0016 : 0.001);
    g.beginPath(); g.moveTo(S / 2 + Math.cos(a) * r0, S / 2 + Math.sin(a) * r0); g.lineTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1); g.stroke();
  }

  // 纸纹噪点
  const n = document.createElement('canvas'); n.width = n.height = 256;
  const ng = n.getContext('2d'); const img = ng.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) { const v = 128 + (rnd() - 0.5) * 70; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 26; }
  ng.putImageData(img, 0, 0);
  g.fillStyle = g.createPattern(n, 'repeat'); g.fillRect(0, 0, S, S);

  return c;
}

function paw(g, x, y, ang, r) {
  g.save();
  g.translate(x, y); g.rotate(ang);
  g.fillStyle = 'rgba(160,52,38,0.72)';
  g.beginPath(); g.ellipse(0, r * 0.35, r * 0.62, r * 0.5, 0, 0, Math.PI * 2); g.fill();
  for (const [tx, ty] of [[-0.62, -0.42], [-0.22, -0.8], [0.22, -0.8], [0.62, -0.42]]) {
    g.beginPath(); g.ellipse(tx * r, ty * r, r * 0.22, r * 0.27, 0, 0, Math.PI * 2); g.fill();
  }
  g.restore();
}

function compass(g, x, y, r, m) {
  g.save(); g.translate(x, y);
  g.strokeStyle = INKC; g.lineWidth = m(0.0012);
  g.beginPath(); g.arc(0, 0, r * 0.78, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(0, 0, r * 0.7, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 - Math.PI / 2, long = i % 2 === 0;
    const L = long ? r : r * 0.55, w = r * (long ? 0.14 : 0.1);
    for (const side of [-1, 1]) {
      g.beginPath(); g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * L, Math.sin(a) * L);
      g.lineTo(Math.cos(a + side * Math.PI / 2) * w, Math.sin(a + side * Math.PI / 2) * w);
      g.closePath();
      g.fillStyle = side < 0 ? (i === 0 ? '#b8402e' : INKC) : '#f3ead2';
      g.fill(); g.stroke();
    }
  }
  g.fillStyle = '#b8402e'; g.font = `700 ${r * 0.42}px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('北', 0, -r * 1.22);
  g.restore();
}

// 楼上的小标签：像展柜里的说明牌——米白卡片、细墨框、左侧一道朱红，城市名大字、馆名小字，下方一根细线指向楼
export function labelTexture(city, museum) {
  const W = 512, H = 200;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const x0 = 10, y0 = 8, w = W - 20, h = 140, r = 10;
  // 柔和投影
  g.save();
  g.shadowColor = 'rgba(30,20,10,0.35)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
  g.fillStyle = '#fbf7ee'; rr(g, x0, y0, w, h, r); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(47,38,32,0.9)'; g.lineWidth = 2.5; rr(g, x0, y0, w, h, r); g.stroke();
  // 朱红竖条
  g.fillStyle = '#b8402e'; g.fillRect(x0 + 18, y0 + 22, 7, h - 44);
  // 文字
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  g.fillStyle = '#2a211b'; g.font = `700 60px ${SERIF}`;
  g.fillText(city, x0 + 44, y0 + 66);
  let fs = 34;
  g.font = `500 ${fs}px ${SERIF}`;
  while (g.measureText(museum).width > w - 70 && fs > 20) { fs -= 2; g.font = `500 ${fs}px ${SERIF}`; }
  g.fillStyle = '#6a5d50';
  g.fillText(museum, x0 + 44, y0 + 116);
  // 指向楼的细线和小圆点
  g.strokeStyle = 'rgba(47,38,32,0.8)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(W / 2, y0 + h); g.lineTo(W / 2, H - 10); g.stroke();
  g.fillStyle = '#b8402e'; g.beginPath(); g.arc(W / 2, H - 8, 5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function rr(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
