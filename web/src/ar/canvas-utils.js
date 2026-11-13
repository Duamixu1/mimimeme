// 画布小工具：建画布、读源尺寸、加载图片、可复现随机数、透视贴图。
// 视觉模块内部共用（演示展厅、识别器、测试台），不依赖 three.js。

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** video / canvas / image / ImageBitmap / VideoFrame 的像素尺寸。 */
export function sourceSize(src) {
  if (!src) return [0, 0];
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) return [src.videoWidth, src.videoHeight];
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) return [src.naturalWidth, src.naturalHeight];
  if (typeof VideoFrame !== 'undefined' && src instanceof VideoFrame) return [src.displayWidth, src.displayHeight];
  return [src.width | 0, src.height | 0];
}

/** 源当前是否有可用的画面（视频要已经有帧）。 */
export function sourceReady(src) {
  if (!src) return false;
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
    return src.readyState >= 2 && src.videoWidth > 0;
  }
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
    return src.complete && src.naturalWidth > 0;
  }
  const [w, h] = sourceSize(src);
  return w > 0 && h > 0;
}

/** 加载图片（带 crossOrigin，便于画到 canvas 后交给 MediaPipe）。传入元素或位图则原样返回。 */
export function loadImage(src) {
  if (typeof src !== 'string') return Promise.resolve(src);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败：${src}`));
    img.src = src;
  });
}

/**
 * 展品图片来源：{ imageUrl } > { image: 元素/位图 } > { image: 'art.jpg' 文件名（exhibit.json 写法）} > 默认 /exhibits/<id>/art.jpg
 */
export function resolveExhibitImage(ex) {
  if (!ex) return null;
  if (ex.imageUrl) return ex.imageUrl;
  const base = (import.meta.env && import.meta.env.BASE_URL) || '/';
  if (ex.image && typeof ex.image !== 'string') return ex.image;
  if (typeof ex.image === 'string') {
    return /[/:]/.test(ex.image) ? ex.image : `${base}exhibits/${ex.id}/${ex.image}`;
  }
  return `${base}exhibits/${ex.id}/art.jpg`;
}

/** 可复现的伪随机数（mulberry32）。 */
export function rng(seed = 1) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.normal = () => {
    const u = Math.max(1e-9, next()), v = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return next;
}

/**
 * 单位正方形 → 任意四边形的单应变换（Heckbert）。
 * quad: [[x0,y0] 左上, [x1,y1] 右上, [x2,y2] 右下, [x3,y3] 左下]
 */
export function squareToQuad(quad) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
  };
}

function drawTriangle(ctx, img, s0, s1, s2, d0, d1, d2) {
  const [u0, v0] = s0, [u1, v1] = s1, [u2, v2] = s2;
  const [x0, y0] = d0, [x1, y1] = d1, [x2, y2] = d2;
  const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
  if (Math.abs(det) < 1e-9) return;
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det;
  const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
  const c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
  const d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
  const e = x0 - a * u0 - c * v0;
  const f = y0 - b * u0 - d * v0;
  // 目标三角形向外扩半个像素，避免网格接缝
  const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3;
  const grow = (x, y) => {
    const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1;
    return [x + (dx / l) * 0.7, y + (dy / l) * 0.7];
  };
  const p0 = grow(x0, y0), p1 = grow(x1, y1), p2 = grow(x2, y2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  const minU = Math.max(0, Math.floor(Math.min(u0, u1, u2)) - 2);
  const minV = Math.max(0, Math.floor(Math.min(v0, v1, v2)) - 2);
  const maxU = Math.ceil(Math.max(u0, u1, u2)) + 2;
  const maxV = Math.ceil(Math.max(v0, v1, v2)) + 2;
  const [iw, ih] = sourceSize(img);
  const sw = Math.min(iw, maxU) - minU, sh = Math.min(ih, maxV) - minV;
  if (sw > 0 && sh > 0) ctx.drawImage(img, minU, minV, sw, sh, minU, minV, sw, sh);
  ctx.restore();
}

/**
 * 把 img（或其中一块 sx,sy,sw,sh）透视贴到四边形 quad 上。
 * 用 grid×grid 网格的仿射三角形近似单应变换。
 */
export function drawImageQuad(ctx, img, quad, { sx = 0, sy = 0, sw, sh, grid = 8 } = {}) {
  const [iw, ih] = sourceSize(img);
  sw ??= iw - sx; sh ??= ih - sy;
  const H = squareToQuad(quad);
  const pts = [];
  for (let j = 0; j <= grid; j++) {
    const row = [];
    for (let i = 0; i <= grid; i++) row.push(H(i / grid, j / grid));
    pts.push(row);
  }
  const S = (i, j) => [sx + (i / grid) * sw, sy + (j / grid) * sh];
  for (let j = 0; j < grid; j++) {
    for (let i = 0; i < grid; i++) {
      drawTriangle(ctx, img, S(i, j), S(i + 1, j), S(i + 1, j + 1), pts[j][i], pts[j][i + 1], pts[j + 1][i + 1]);
      drawTriangle(ctx, img, S(i, j), S(i + 1, j + 1), S(i, j + 1), pts[j][i], pts[j + 1][i + 1], pts[j + 1][i]);
    }
  }
}

/** 一组点的轴对齐包围盒。 */
export function bounds(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x; if (y < y0) y0 = y;
    if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** 把框裁到 [0,1]²。 */
export function clampBox(b) {
  const x0 = Math.max(0, Math.min(1, b.x)), y0 = Math.max(0, Math.min(1, b.y));
  const x1 = Math.max(0, Math.min(1, b.x + b.w)), y1 = Math.max(0, Math.min(1, b.y + b.h));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

export function iou(a, b) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const uni = a.w * a.h + b.w * b.h - inter;
  return uni > 0 ? inter / uni : 0;
}
