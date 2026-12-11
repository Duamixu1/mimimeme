// 照片展厅：把展品图合成进照片。
// 挂墙（版画、绢本、贴布被）按 art.quad 透视贴图并加画框/装裱；
// 展柜（青铜像）把黑底抠掉，放在台座上的玻璃罩里。坐标都是照片像素。
import { makeCanvas, drawImageQuad, squareToQuad, sourceSize } from '../ar/canvas-utils.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 四边形看上去的宽高比（上下边均值 / 左右边均值）。 */
export function quadAspect(q) {
  const w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  return w / Math.max(1e-6, h);
}

/** 单位正方形里，宽高比为 imgAspect 的内容按 contain 放进 quadAspect 的框，返回 [u0,v0,u1,v1]。 */
export function fitRect(imgAspect, boxAspect, alignY = 0.5) {
  if (imgAspect > boxAspect) {
    const h = boxAspect / imgAspect;
    const v0 = (1 - h) * alignY;
    return [0, v0, 1, v0 + h];
  }
  const w = imgAspect / boxAspect;
  return [(1 - w) / 2, 0, (1 + w) / 2, 1];
}

/** 单应 H 下，单位正方形里 [u0,v0,u1,v1] 那块的四角（可外推到 0–1 之外）。 */
export function subQuad(H, [u0, v0, u1, v1]) {
  return [H(u0, v0), H(u1, v0), H(u1, v1), H(u0, v1)];
}

function pathQuad(g, q) {
  g.beginPath();
  g.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < 4; i++) g.lineTo(q[i][0], q[i][1]);
  g.closePath();
}

/**
 * 黑底抠图：从图边缘往里泛洪，只把和边缘连通的暗像素（max(r,g,b) < thr）当背景，
 * 作品内部的暗部不会被挖空；再把遮罩糊一点做软边。maxH 先缩小，省时间。
 */
export function cutoutDark(img, { thr = 30, maxH = 720, feather = 1.5 } = {}) {
  const [iw, ih] = sourceSize(img);
  const k = Math.min(1, maxH / ih);
  const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const c = makeCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  const id = g.getImageData(0, 0, w, h), d = id.data;
  const bg = new Uint8Array(w * h);
  const dark = (i) => Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) < thr;
  const stack = [];
  const push = (i) => { if (!bg[i] && dark(i)) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop(), x = i % w, y = (i / w) | 0;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  // 遮罩画成灰度图，模糊后当 alpha
  const m = makeCanvas(w, h), mg = m.getContext('2d', { willReadFrequently: true });
  const md = mg.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = bg[i] ? 0 : 255; md.data[i * 4] = md.data[i * 4 + 1] = md.data[i * 4 + 2] = v; md.data[i * 4 + 3] = 255; }
  mg.putImageData(md, 0, 0);
  const mb = makeCanvas(w, h), mbg = mb.getContext('2d', { willReadFrequently: true });
  mbg.filter = `blur(${feather}px)`;
  mbg.drawImage(m, 0, 0);
  const a = mbg.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) d[i * 4 + 3] = a[i * 4];
  g.putImageData(id, 0, 0);
  return c;
}

/** 挂墙作品的外框样式。 */
const MOUNTS = {
  print: { frame: '#2a211a', frameW: 0.05, mat: '#efe9dc', matW: 0.10 },
  painting: { frame: '#5b4630', frameW: 0.018, mat: '#cdbb94', matW: 0.06, matTop: 0.16, matBottom: 0.10, roller: true }, // 立轴：绫裱上下宽
  textile: { frame: null, frameW: 0, mat: null, matW: 0, rod: true },
  default: { frame: '#2a211a', frameW: 0.04, mat: '#eee8da', matW: 0.06 },
};

/**
 * 在照片画布 g 上画挂墙作品。quad 是作品连框所占的位置（照片像素）。
 * 返回 { artQuad, outerQuad }：画面本身和连框的四角。
 */
export function drawWallArt(g, img, quad, { kind, aspect, light = 0.5 } = {}) {
  const m = MOUNTS[kind] || MOUNTS.default;
  const H = squareToQuad(quad);
  const qa = aspect || quadAspect(quad);
  // 框和衬纸按作品短边的比例定，换算到 u、v 两个方向
  const fw = m.frameW, mt = m.matTop ?? m.matW, mb = m.matBottom ?? m.matW, ms = m.matW;
  // 内容区（衬纸以内）在单位正方形里的范围：横向留 frame+mat，纵向留 frame+matTop/Bottom（以宽为基准）
  // 以作品宽为 1：v 方向的长度 L 换成 v 分数要乘 qa（高 = 1/qa 个宽）
  const sv = qa;
  const inner = [fw + ms, (fw + mt) * sv, 1 - (fw + ms), 1 - (fw + mb) * sv];
  const [iw, ih] = sourceSize(img);
  const innerAspect = qa * (inner[2] - inner[0]) / (inner[3] - inner[1]);
  const f = fitRect(iw / ih, innerAspect, 0.5);
  const art = [
    inner[0] + f[0] * (inner[2] - inner[0]), inner[1] + f[1] * (inner[3] - inner[1]),
    inner[0] + f[2] * (inner[2] - inner[0]), inner[1] + f[3] * (inner[3] - inner[1]),
  ];
  // 外框紧贴内容收缩（内容是 contain 进来的，多余的空白不画）
  const outer = [art[0] - (fw + ms), art[1] - (fw + mt) * sv, art[2] + (fw + ms), art[3] + (fw + mb) * sv];
  if (m.rod) { outer[1] = art[1] - 0.02 * sv; outer[0] = art[0]; outer[2] = art[2]; outer[3] = art[3]; }
  const outerQ = subQuad(H, outer), artQ = subQuad(H, art);

  g.save();
  // 投影：往右下偏一点、模糊
  const span = dist(outerQ[0], outerQ[1]);
  g.shadowColor = 'rgba(0,0,0,0.38)';
  g.shadowBlur = span * 0.08;
  g.shadowOffsetX = span * 0.02;
  g.shadowOffsetY = span * 0.035;
  pathQuad(g, outerQ);
  g.fillStyle = m.frame || m.mat || '#888';
  g.fill();
  g.restore();

  if (m.frame) { pathQuad(g, outerQ); g.fillStyle = m.frame; g.fill(); }
  if (m.mat) {
    const matQ = subQuad(H, [outer[0] + fw, outer[1] + fw * sv, outer[2] - fw, outer[3] - fw * sv]);
    pathQuad(g, matQ); g.fillStyle = m.mat; g.fill();
  }
  drawImageQuad(g, img, artQ, { grid: 10 });
  if (m.roller) { // 立轴的天杆和地轴
    const top = subQuad(H, [outer[0] - 0.01, outer[1] - 0.012 * sv, outer[2] + 0.01, outer[1] + 0.006 * sv]);
    const bot = subQuad(H, [outer[0] - 0.06, outer[3] - 0.004 * sv, outer[2] + 0.06, outer[3] + 0.022 * sv]);
    for (const q of [top, bot]) { pathQuad(g, q); g.fillStyle = '#3b2a1c'; g.fill(); }
  }
  if (m.rod) { // 贴布被的挂杆
    const rod = subQuad(H, [art[0] - 0.04, art[1] - 0.025 * sv, art[2] + 0.04, art[1] + 0.004 * sv]);
    pathQuad(g, rod); g.fillStyle = '#6b5236'; g.fill();
  }
  // 照片里的光：上亮下暗的一层，让贴图别太"干净"
  g.save();
  pathQuad(g, outerQ); g.clip();
  const gr = g.createLinearGradient(outerQ[0][0], outerQ[0][1], outerQ[3][0], outerQ[3][1]);
  gr.addColorStop(0, `rgba(255,248,230,${0.10 * light})`);
  gr.addColorStop(1, `rgba(20,14,8,${0.22 * light})`);
  g.fillStyle = gr; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  // 玻璃反光一道
  g.globalAlpha = 0.06;
  g.fillStyle = '#fff';
  const r = subQuad(H, [outer[0] + 0.55, outer[1], outer[0] + 0.75, outer[3]]);
  pathQuad(g, [r[0], r[1], [r[2][0] - span * 0.25, r[2][1]], [r[3][0] - span * 0.25, r[3][1]]]);
  g.fill();
  g.restore();
  return { artQuad: artQ, outerQuad: outerQ };
}

/**
 * 展柜：quad 是玻璃罩的正面（照片像素）；floorY 是台座落地的 y；depth 是罩子背面相对正面的偏移 [dx, dy]（像素）。
 * 作品抠图后底对齐放在罩子里。
 */
export function drawCaseArt(g, img, quad, { floorY, depth = [0, 0], cutout = true } = {}) {
  const [tl, tr, br, bl] = quad;
  const [dx, dy] = depth;
  const back = quad.map(([x, y]) => [x + dx, y + dy]);
  const fy = floorY ?? bl[1] + (bl[1] - tl[1]) * 1.6;
  const w = tr[0] - tl[0];

  // 地上的影子
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.30)';
  g.filter = `blur(${Math.max(2, w * 0.05)}px)`;
  g.beginPath();
  g.ellipse((bl[0] + br[0]) / 2 + dx * 0.5, fy + 2, w * 0.62, Math.max(4, w * 0.08), 0, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // 台座：正面 + 顶面 + 侧面
  const pf = [[bl[0], bl[1]], [br[0], br[1]], [br[0], fy], [bl[0], fy]];
  const ptop = [[bl[0] + dx, bl[1] + dy], [br[0] + dx, br[1] + dy], [br[0], br[1]], [bl[0], bl[1]]];
  const pside = dx >= 0
    ? [[br[0], br[1]], [br[0] + dx, br[1] + dy], [br[0] + dx, fy + dy], [br[0], fy]]
    : [[bl[0], bl[1]], [bl[0] + dx, bl[1] + dy], [bl[0] + dx, fy + dy], [bl[0], fy]];
  pathQuad(g, pside); g.fillStyle = '#a69d8e'; g.fill();
  pathQuad(g, ptop); g.fillStyle = '#e4ddd0'; g.fill();
  pathQuad(g, pf);
  let gr = g.createLinearGradient(0, bl[1], 0, fy);
  gr.addColorStop(0, '#d9d1c2'); gr.addColorStop(1, '#bdb3a2');
  g.fillStyle = gr; g.fill();
  // 台座上的小展签
  const lw = w * 0.32, lh = lw * 0.42, lx = bl[0] + w * 0.06, ly = bl[1] + (fy - bl[1]) * 0.12;
  g.fillStyle = '#f6f2ea'; g.fillRect(lx, ly, lw, lh);
  g.fillStyle = 'rgba(60,50,40,.55)';
  for (let i = 0; i < 3; i++) g.fillRect(lx + lw * 0.1, ly + lh * (0.22 + i * 0.24), lw * (i === 0 ? 0.7 : 0.8), Math.max(1, lh * 0.08));

  // 玻璃罩背面
  pathQuad(g, back); g.fillStyle = 'rgba(210,225,230,0.10)'; g.fill();

  // 作品：抠图后底对齐、居中，略靠后
  const art = cutout ? cutoutDark(img) : img;
  const [iw, ih] = sourceSize(img);
  const bw = w * 0.86, bh = (bl[1] - tl[1]) * 0.9;
  let aw = bw, ah = aw * ih / iw;
  if (ah > bh) { ah = bh; aw = ah * iw / ih; }
  const ax = (tl[0] + tr[0]) / 2 + dx * 0.5 - aw / 2, ay = bl[1] + dy * 0.5 - ah;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = aw * 0.08; g.shadowOffsetX = aw * 0.04;
  g.filter = 'saturate(0.8) brightness(0.9)'; // 博物馆照片里的青铜没那么艳
  g.drawImage(art, ax, ay, aw, ah);
  g.filter = 'none';
  g.restore();
  const artQuad = [[ax, ay], [ax + aw, ay], [ax + aw, ay + ah], [ax, ay + ah]];

  // 玻璃罩正面、顶、棱
  pathQuad(g, quad); g.fillStyle = 'rgba(220,235,240,0.08)'; g.fill();
  const top = [back[0], back[1], quad[1], quad[0]];
  pathQuad(g, top); g.fillStyle = 'rgba(235,245,248,0.18)'; g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = Math.max(1, w * 0.008);
  for (const q of [quad, top]) { pathQuad(g, q); g.stroke(); }
  g.beginPath();
  for (const i of dx >= 0 ? [1, 2] : [0, 3]) { g.moveTo(quad[i][0], quad[i][1]); g.lineTo(back[i][0], back[i][1]); }
  g.stroke();
  // 斜向反光
  g.save(); pathQuad(g, quad); g.clip();
  gr = g.createLinearGradient(tl[0], tl[1], br[0], br[1]);
  gr.addColorStop(0.18, 'rgba(255,255,255,0)'); gr.addColorStop(0.26, 'rgba(255,255,255,0.20)');
  gr.addColorStop(0.32, 'rgba(255,255,255,0)'); gr.addColorStop(0.7, 'rgba(255,255,255,0)');
  gr.addColorStop(0.74, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.8, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(tl[0], tl[1], w, bl[1] - tl[1]);
  g.restore();
  const outerQuad = [[tl[0], Math.min(tl[1], back[0][1])], [Math.max(tr[0], back[1][0]), Math.min(tr[1], back[1][1])], [Math.max(br[0], br[0] + dx), fy], [Math.min(bl[0], bl[0] + dx), fy]];
  return { artQuad, outerQuad };
}
