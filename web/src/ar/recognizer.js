// 展品识别：MediaPipe ImageEmbedder（MobileNetV3-Small）+ 余弦相似度。
// 每件展品用原图和几种增强版本预先算参考向量；识别时对画面中心区域和整帧算向量，
// 取与每件展品参考向量的最高相似度。需要分数过阈值、领先第二名一定差距、并连续几次都是它，才算认出。
import { ImageEmbedder } from '@mediapipe/tasks-vision';
import { createVisionTask, MODEL_URLS } from './mediapipe.js';
import { makeCanvas, sourceSize, sourceReady, loadImage, rng, resolveExhibitImage } from './canvas-utils.js';
import { createDemoRoom } from './demo-room.js';

// ---------------------------------------------------------------------------
// 校准常量（2026-11 用 dev/ar.html「识别测试」校准，见下方说明）。
// 测试把展品图（另一份独立来源的数字化图）做透视、缩小、旋转、偏色、曝光、反光、低分辨率、噪点后，
// 贴进展厅墙面 / 显示器 / 印刷品画面；负样本是去掉画的演示展厅、随机画面、无关照片，
// 以及同风格作品（同系列广重、北斋、别的贴布被、别的埃及猫像）。
// 取「无关负样本单帧零误报、且比它们的最高分（≈0.42）再高 0.04」的阈值：
export const RECOGNITION = {
  THRESHOLD: 0.46,        // 最像的展品余弦相似度至少这么高（正确匹配中位数约 0.6，无关画面最高约 0.42）
  MARGIN: 0.04,           // 并且比第二名至少高这么多
  CONFIRM_FRAMES: 3,      // 连续这么多次都是同一件才返回
  HOLD_THRESHOLD: 0.42,   // 已认出后，保持住所需的分数（滞回，防止一帧抖动就丢）
  HOLD_MISSES: 1,         // 已认出后，允许连续不达标几次仍然保持
  MIN_INTERVAL_MS: 150,   // recognize() 最快多久真正跑一次，其余调用返回上次结果（手机上可调大）
  CENTER_CROPS: [0.85, 0.55, 0.32], // 画面中心的正方形区域，占短边的比例（从远到近）
  FULL_FRAME: true,       // 是否也对整帧算向量
  BACKGROUND: true,       // 用空展厅 / 空墙做「背景类」：某个取景区域更像背景时不参与投票
  BG_MARGIN: 0.0,         // 展品分数至少要比同一区域的背景分数高这么多
  INPUT: 224,
};
// ---------------------------------------------------------------------------

// 参考图增强：适配（contain/cover）、留白、旋转、亮度、偏色、反光、噪点、透视压扁
const AUGMENTATIONS = [
  { fit: 'contain', bg: '#d8d2c6' },
  { fit: 'contain', bg: '#1c1c1e' },
  { fit: 'contain', bg: '#8a8580', pad: 0.18 },
  { fit: 'cover' },
  { fit: 'cover', zoom: 1.45 },
  { fit: 'contain', bg: '#7d7d7d', rotate: 6 },
  { fit: 'contain', bg: '#7d7d7d', rotate: -6 },
  { fit: 'contain', bg: '#4a4744', brightness: 0.62 },
  { fit: 'contain', bg: '#c9c4bb', brightness: 1.35 },
  { fit: 'contain', bg: '#9a948b', noise: 22, blur: 0.5 },
  { fit: 'contain', bg: '#cdbfa8', tint: 'rgb(255,214,170)', glare: 0.45 },
  { fit: 'contain', bg: '#6f7880', tint: 'rgb(190,215,255)', scaleX: 0.78 },
  // 挂在墙上：画框 + 衬纸 + 墙面，画只占一部分（远一点对着真画拍时的样子）
  { fit: 'contain', bg: '#9d9a93', pad: 0.2, frame: '#3b2a1c', mat: '#efe8d8' },
  { fit: 'contain', bg: '#d9d4ca', pad: 0.3, frame: '#1a1a1a', mat: '#f6f4ef', brightness: 0.85 },
];

function normalize(v) {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  s = 1 / (Math.sqrt(s) || 1);
  for (let i = 0; i < v.length; i++) v[i] *= s;
  return v;
}

function dot(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** 在 S×S 画布上应用亮度、偏色、反光、噪点、模糊（不依赖 ctx.filter，Safari 也能用）。 */
function postProcess(ctx, S, aug, rand) {
  ctx.save();
  if (aug.brightness && aug.brightness < 1) {
    const v = Math.round(255 * aug.brightness);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, 0, S, S);
  } else if (aug.brightness && aug.brightness > 1) {
    const v = Math.round(255 * Math.min(0.8, (aug.brightness - 1) * 0.9));
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, 0, S, S);
  }
  if (aug.tint) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = aug.tint;
    ctx.fillRect(0, 0, S, S);
  }
  if (aug.glare) {
    const g = ctx.createRadialGradient(S * 0.68, S * 0.3, 0, S * 0.68, S * 0.3, S * 0.55);
    g.addColorStop(0, `rgba(255,255,255,${aug.glare})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.restore();
  if (aug.blur) {
    const small = makeCanvas(S / 2, S / 2);
    small.getContext('2d').drawImage(ctx.canvas, 0, 0, S / 2, S / 2);
    ctx.drawImage(small, 0, 0, S, S);
  }
  if (aug.noise) {
    const id = ctx.getImageData(0, 0, S, S);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = rand.normal() * aug.noise;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    ctx.putImageData(id, 0, 0);
  }
}

function renderAugmentation(ctx, img, aug, rand) {
  const S = ctx.canvas.width;
  const [iw, ih] = sourceSize(img);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = aug.bg || '#808080';
  ctx.fillRect(0, 0, S, S);
  let sx = 0, sy = 0, sw = iw, sh = ih, dw, dh;
  if (aug.fit === 'cover') {
    const side = Math.min(iw, ih) / (aug.zoom || 1);
    sx = (iw - side) / 2; sy = (ih - side) / 2; sw = sh = side;
    dw = dh = S;
  } else {
    const sc = Math.min(S / sw, S / sh) * (1 - 2 * (aug.pad || 0));
    dw = sw * sc; dh = sh * sc;
  }
  ctx.translate(S / 2, S / 2);
  if (aug.rotate) ctx.rotate((aug.rotate * Math.PI) / 180);
  ctx.scale(aug.scaleX || 1, aug.scaleY || 1);
  if (aug.frame) {
    const m = 0.07 * Math.max(dw, dh), f = 0.05 * Math.max(dw, dh);
    ctx.fillStyle = aug.frame;
    ctx.fillRect(-dw / 2 - m - f, -dh / 2 - m - f, dw + 2 * (m + f), dh + 2 * (m + f));
    ctx.fillStyle = aug.mat || '#eee';
    ctx.fillRect(-dw / 2 - m, -dh / 2 - m, dw + 2 * m, dh + 2 * m);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
  postProcess(ctx, S, aug, rand);
}

/** 「通用画面」：用来估计与展品无关的平均向量（去均值能明显拉开正负样本的差距）。 */
function renderGenericScenes(S) {
  const rand = rng(7);
  const out = [];
  const walls = ['#d8d2c6', '#b9ae9c', '#5b6670', '#2a2a2e', '#e9e6e0', '#8a6a4a', '#3f524a', '#a0a7ad'];
  for (let i = 0; i < walls.length; i++) {
    const c = makeCanvas(S, S), g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, rand.range(0, S), S);
    grad.addColorStop(0, walls[i]);
    grad.addColorStop(1, walls[(i + 3) % walls.length]);
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    // 一些房间里常见的块面：地板线、门框、桌面、灯光
    for (let k = 0; k < 6; k++) {
      g.fillStyle = `hsla(${rand.range(0, 360)},${rand.range(5, 35)}%,${rand.range(15, 85)}%,${rand.range(0.3, 0.9)})`;
      if (rand() < 0.5) g.fillRect(rand.range(-20, S), rand.range(-20, S), rand.range(10, S * 0.6), rand.range(10, S * 0.6));
      else { g.beginPath(); g.ellipse(rand.range(0, S), rand.range(0, S), rand.range(5, S / 3), rand.range(5, S / 3), rand.range(0, 3), 0, 7); g.fill(); }
    }
    postProcess(g, S, { noise: 8 }, rand);
    out.push(c);
  }
  return out;
}

/**
 * @param {{ id: string, imageUrl?: string, imageUrls?: string[], image?: CanvasImageSource }[]} exhibits
 * @param {{ delegate?: 'CPU'|'GPU', config?: Partial<typeof RECOGNITION> }} opts
 */
export async function createExhibitRecognizer(exhibits = [], opts = {}) {
  const cfg = { ...RECOGNITION, ...(opts.config || {}) };
  const S = cfg.INPUT;
  const { task, delegate } = await createVisionTask(ImageEmbedder, {
    baseOptions: { modelAssetPath: MODEL_URLS.embedder },
    runningMode: 'IMAGE',
    l2Normalize: true,
    quantize: false,
  }, opts.delegate || 'CPU');

  const work = makeCanvas(S, S);
  const wctx = work.getContext('2d', { willReadFrequently: true });
  const rand = rng(12345);

  const embedCanvas = (canvas) => {
    const r = task.embed(canvas);
    const e = r.embeddings[0];
    return normalize(Float32Array.from(e.floatEmbedding));
  };

  const refs = [];        // { id, vec }
  const bgRefs = [];      // 「背景」参考向量：空展厅、空墙
  const ids = [];
  const failed = [];

  async function addExhibit(ex) {
    const sources = (ex.imageUrls?.length ? ex.imageUrls : [resolveExhibitImage(ex)]).filter(Boolean);
    if (!sources.length) throw new Error(`展品 ${ex.id} 没有图片`);
    let n = 0;
    for (const s of sources) {
      const img = await loadImage(s);
      for (const aug of AUGMENTATIONS) {
        renderAugmentation(wctx, img, aug, rand);
        refs.push({ id: ex.id, vec: embedCanvas(work) });
        n++;
      }
    }
    if (!ids.includes(ex.id)) ids.push(ex.id);
    return n;
  }

  const t0 = performance.now();
  const settled = await Promise.allSettled(exhibits.map(addExhibit));
  settled.forEach((r, i) => {
    if (r.status === 'fulfilled') return;
    failed.push({ id: exhibits[i].id, error: r.reason?.message || String(r.reason) });
    console.warn(`[ar] 展品 ${exhibits[i].id} 参考图加载失败，识别时会跳过它`, r.reason);
  });
  const order = exhibits.map((e) => e.id);
  ids.sort((a, b) => order.indexOf(a) - order.indexOf(b));

  // 背景类：程序化的空墙 / 地面，以及去掉画的演示展厅（按识别时同样的取景方式）
  if (cfg.BACKGROUND) {
    for (const c of renderGenericScenes(S)) bgRefs.push(embedCanvas(c));
    try {
      const room = await createDemoRoom(null, { showArt: false, width: 960, height: 540 });
      for (const t of [0, 9.7]) {
        room.update(0, t);
        for (const q of queryVectors(room.canvas)) bgRefs.push(q.vec);
      }
      room.dispose();
    } catch (e) {
      console.warn('[ar] 背景参考生成失败', e);
    }
  }
  const setupMs = performance.now() - t0;

  /** 从源画面取出要算向量的几个区域（归一化坐标），按顺序画进 work 画布并算向量。 */
  function queryVectors(source) {
    const [W, H] = sourceSize(source);
    const out = [];
    const side = Math.min(W, H);
    for (const f of cfg.CENTER_CROPS) {
      const s = side * f;
      const sx = (W - s) / 2, sy = (H - s) / 2;
      wctx.fillStyle = '#808080';
      wctx.fillRect(0, 0, S, S);
      wctx.drawImage(source, sx, sy, s, s, 0, 0, S, S);
      out.push({ region: { x: sx / W, y: sy / H, w: s / W, h: s / H }, vec: embedCanvas(work) });
    }
    if (cfg.FULL_FRAME) {
      const sc = Math.min(S / W, S / H);
      const dw = W * sc, dh = H * sc;
      wctx.fillStyle = '#808080';
      wctx.fillRect(0, 0, S, S);
      wctx.drawImage(source, 0, 0, W, H, (S - dw) / 2, (S - dh) / 2, dw, dh);
      out.push({ region: { x: 0, y: 0, w: 1, h: 1 }, vec: embedCanvas(work) });
    }
    return out;
  }

  /**
   * 单帧匹配（不做连续帧确认）。测试和调试用。
   * 每个取景区域先和「背景类」比：更像空墙 / 空展厅的区域不参与投票。
   * @returns {{ id, score, secondId, secondScore, margin, accepted, scores: Record<string,number>, bg, region, ms } | null}
   */
  function match(source) {
    if (disposed || !refs.length || !sourceReady(source)) return null;
    const t = performance.now();
    const qs = queryVectors(source);
    const scores = {};
    const regionOf = {};
    let bgAtBest = 0;
    for (const id of ids) scores[id] = 0;
    for (const q of qs) {
      let bg = -1;
      for (const v of bgRefs) { const s = dot(q.vec, v); if (s > bg) bg = s; }
      for (const r of refs) {
        const s = dot(q.vec, r.vec);
        if (s < bg + cfg.BG_MARGIN) continue;
        if (s > scores[r.id]) { scores[r.id] = s; regionOf[r.id] = q.region; }
      }
      q.bg = bg;
    }
    const ranked = ids.slice().sort((a, b) => scores[b] - scores[a]);
    const id = ranked[0];
    const score = scores[id];
    const secondId = ranked[1] ?? null;
    const secondScore = secondId ? scores[secondId] : 0;
    const margin = score - secondScore;
    if (regionOf[id]) bgAtBest = qs.find((q) => q.region === regionOf[id])?.bg ?? 0;
    const accepted = score >= cfg.THRESHOLD && margin >= cfg.MARGIN;
    return { id, score, secondId, secondScore, margin, accepted, scores, bg: bgAtBest, region: regionOf[id] || null, ms: performance.now() - t };
  }

  let disposed = false;
  // 连续帧确认状态
  let streakId = null, streak = 0, locked = null, misses = 0;
  let lastAt = -Infinity, lastResult = null, last = null;

  function reset() {
    streakId = null; streak = 0; locked = null; misses = 0;
    lastAt = -Infinity; lastResult = null; last = null;
  }

  /**
   * @returns {{ id: string, score: number, region } | null}
   */
  function recognize(source, nowMs = performance.now()) {
    if (nowMs - lastAt < cfg.MIN_INTERVAL_MS) return lastResult;
    lastAt = nowMs;
    const m = match(source);
    last = m;
    if (!m) { lastResult = null; return null; }
    const holding = locked && m.id === locked && m.score >= cfg.HOLD_THRESHOLD && m.margin >= cfg.MARGIN * 0.5;
    const pass = holding || m.accepted;
    if (pass) {
      misses = 0;
      if (m.id === streakId) streak++;
      else { streakId = m.id; streak = 1; locked = null; }
      if (streak >= cfg.CONFIRM_FRAMES) locked = m.id;
    } else if (locked && misses < cfg.HOLD_MISSES) {
      misses++;
      return lastResult; // 已认出时容忍一次抖动
    } else {
      streakId = null; streak = 0; locked = null; misses = 0;
    }
    lastResult = locked ? { id: locked, score: m.id === locked ? m.score : m.scores[locked], region: m.region } : null;
    return lastResult;
  }

  return {
    recognize,
    match,
    reset,
    async addExhibit(ex) { const n = await addExhibit(ex); return n; },
    get ids() { return ids.slice(); },
    get failed() { return failed.slice(); },
    get last() { return last; },
    get streak() { return { id: streakId, count: streak, locked }; },
    config: cfg,
    get stats() { return { delegate, setupMs, refs: refs.length, bgRefs: bgRefs.length }; },
    dispose() { disposed = true; try { task.close(); } catch { /* ignore */ } refs.length = 0; bgRefs.length = 0; },
  };
}
