// 物体检测：MediaPipe ObjectDetector（EfficientDet-Lite0, COCO 80 类），VIDEO 模式。
// 输出统一成 PICO 平面检测的语义，并做帧间跟踪平滑，按固定间隔推理以省电。
import { ObjectDetector } from '@mediapipe/tasks-vision';
import { createVisionTask, MODEL_URLS } from './mediapipe.js';
import { sourceSize, sourceReady, iou } from './canvas-utils.js';

// COCO → PICO 语义（与 docs/ARCHITECTURE.md 一致；带几个旧版标签名的别名）
export const COCO_TO_SEMANTIC = Object.freeze({
  person: 'HUMAN',
  chair: 'CHAIR', bench: 'CHAIR',
  couch: 'SOFA', sofa: 'SOFA', bed: 'SOFA',
  'potted plant': 'PLANT', pottedplant: 'PLANT',
  tv: 'SCREEN', tvmonitor: 'SCREEN', laptop: 'SCREEN', 'cell phone': 'SCREEN',
  'dining table': 'TABLE', diningtable: 'TABLE',
  cat: 'CAT', dog: 'DOG',
});

// 室内常见小物件 → OBJECT。车、交通标志、大型动物等不映射（默认丢弃）。
export const OBJECT_LABELS = Object.freeze([
  'book', 'vase', 'cup', 'clock', 'bottle', 'wine glass', 'bowl', 'teddy bear', 'backpack', 'handbag',
  'umbrella', 'suitcase', 'tie', 'scissors', 'remote', 'keyboard', 'mouse', 'sports ball', 'frisbee',
  'kite', 'skateboard', 'tennis racket', 'baseball glove', 'fork', 'knife', 'spoon', 'banana', 'apple',
  'orange', 'sandwich', 'broccoli', 'carrot', 'donut', 'cake', 'pizza', 'hot dog', 'toaster', 'microwave',
  'oven', 'sink', 'refrigerator', 'toilet', 'hair drier', 'toothbrush',
]);
const OBJECT_SET = new Set(OBJECT_LABELS);

/** COCO 标签 → 语义；不认识的返回 null。 */
export function cocoToSemantic(label) {
  const l = String(label || '').toLowerCase();
  return COCO_TO_SEMANTIC[l] ?? (OBJECT_SET.has(l) ? 'OBJECT' : null);
}

const IOU_MATCH = 0.25;   // 新框和旧轨迹的 IoU 超过它才算同一物体
const MEAS_ALPHA = 0.6;   // 每次推理结果并入轨迹目标的比例（越大越跟手，越小越稳）
const DISPLAY_TAU = 0.08; // 显示框追目标框的时间常数（秒），让框在两次推理之间平滑移动

/**
 * @param {{ scoreThreshold?, maxResults?, intervalMs?, delegate?: 'GPU'|'CPU', keepUnmapped?, minHits?, maxMissed? }} opts
 */
export async function createObjectDetector(opts = {}) {
  const {
    scoreThreshold = 0.4,
    maxResults = 8,
    intervalMs = 150,
    keepUnmapped = false,
    minHits = 2,     // 新物体连续出现几次才输出（高分 ≥0.6 的立即输出）
    maxMissed = 3,   // 漏检几次后才删掉（约 3×150ms）
  } = opts;

  const taskOptions = {
    baseOptions: { modelAssetPath: MODEL_URLS.detector },
    runningMode: 'VIDEO',
    scoreThreshold,
    maxResults,
  };
  let { task, delegate } = await createVisionTask(ObjectDetector, taskOptions, opts.delegate);

  let tracks = [];
  let nextId = 1;
  let output = [];
  let lastSource = null;
  let lastRunAt = -Infinity;
  let lastCallAt = null;
  let lastTs = 0;
  let disposed = false;
  let recovering = false;
  const stats = { delegate, runs: 0, inferenceMs: 0, avgMs: 0, intervalMs, raw: 0 };

  function reset() {
    tracks = [];
    output = [];
    lastRunAt = -Infinity;
    lastCallAt = null;
  }

  async function recoverOnCpu(err) {
    if (recovering || delegate === 'CPU') return;
    recovering = true;
    console.warn('[ar] 检测 GPU 推理出错，改用 CPU', err);
    try { task.close(); } catch { /* ignore */ }
    task = null;
    try {
      ({ task, delegate } = await createVisionTask(ObjectDetector, taskOptions, 'CPU'));
      stats.delegate = delegate;
      lastTs = 0;
    } catch (e) {
      console.error('[ar] 检测器 CPU 重建失败', e);
    }
    recovering = false;
  }

  function updateTracks(raw) {
    raw.sort((a, b) => b.score - a.score);
    const used = new Set();
    for (const r of raw) {
      let best = null, bestIou = IOU_MATCH;
      for (const t of tracks) {
        if (used.has(t) || t.semantic !== r.semantic) continue;
        const v = iou(t.target, r.box);
        if (v > bestIou) { best = t; bestIou = v; }
      }
      if (best) {
        used.add(best);
        const a = bestIou > 0.55 ? MEAS_ALPHA : Math.min(1, MEAS_ALPHA + 0.3); // 大幅移动时跟得更快
        const T = best.target, B = r.box;
        T.x += (B.x - T.x) * a; T.y += (B.y - T.y) * a;
        T.w += (B.w - T.w) * a; T.h += (B.h - T.h) * a;
        best.score = best.score * 0.5 + r.score * 0.5;
        best.label = r.label;
        best.hits++;
        best.missed = 0;
      } else {
        const t = { id: `obj-${nextId++}`, label: r.label, semantic: r.semantic, score: r.score, target: { ...r.box }, box: { ...r.box }, hits: 1, missed: 0 };
        tracks.push(t);
        used.add(t);
      }
    }
    for (const t of tracks) {
      if (!used.has(t)) { t.missed++; t.score *= 0.85; }
    }
    tracks = tracks.filter((t) => t.missed <= maxMissed);
  }

  function infer(source, nowMs) {
    const [W, H] = sourceSize(source);
    const ts = Math.max(Math.round(nowMs), lastTs + 1);
    lastTs = ts;
    const t0 = performance.now();
    const res = task.detectForVideo(source, ts);
    const ms = performance.now() - t0;
    stats.runs++;
    stats.inferenceMs = ms;
    if (stats.runs === 1) stats.firstMs = ms; // 第一次含预热（编译着色器等），不计入平均
    else stats.avgMs = stats.runs === 2 ? ms : stats.avgMs * 0.9 + ms * 0.1;
    const raw = [];
    for (const d of res.detections || []) {
      const c = d.categories?.[0];
      const bb = d.boundingBox;
      if (!c || !bb) continue;
      const label = String(c.categoryName || c.displayName || '').toLowerCase();
      const semantic = cocoToSemantic(label) ?? (keepUnmapped ? 'OTHER' : null);
      if (!semantic) continue;
      const x0 = Math.max(0, bb.originX / W), y0 = Math.max(0, bb.originY / H);
      const x1 = Math.min(1, (bb.originX + bb.width) / W), y1 = Math.min(1, (bb.originY + bb.height) / H);
      if (x1 <= x0 || y1 <= y0) continue;
      raw.push({ label, semantic, score: c.score, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } });
    }
    stats.raw = raw.length;
    updateTracks(raw);
  }

  /**
   * @param {HTMLVideoElement|HTMLCanvasElement|HTMLImageElement|ImageBitmap} source
   * @param {number} nowMs 一般传 performance.now()
   * @returns {{ id, label, semantic, score, box: {x,y,w,h} }[]} box 归一化到 0–1
   */
  function detect(source, nowMs = performance.now()) {
    if (disposed || !source) return output;
    if (source !== lastSource) { reset(); lastSource = source; }
    if (!sourceReady(source)) return output;

    if (task && !recovering && nowMs - lastRunAt >= intervalMs) {
      lastRunAt = nowMs;
      try { infer(source, nowMs); } catch (e) { recoverOnCpu(e); }
    }

    // 显示框在两次推理之间平滑地追目标框
    const dt = lastCallAt == null ? 1 : Math.max(0, (nowMs - lastCallAt) / 1000);
    lastCallAt = nowMs;
    const k = 1 - Math.exp(-dt / DISPLAY_TAU);
    output = [];
    for (const t of tracks) {
      const B = t.box, T = t.target;
      B.x += (T.x - B.x) * k; B.y += (T.y - B.y) * k;
      B.w += (T.w - B.w) * k; B.h += (T.h - B.h) * k;
      if (t.hits < minHits && t.score < 0.6) continue;
      output.push({ id: t.id, label: t.label, semantic: t.semantic, score: t.score, box: { x: B.x, y: B.y, w: B.w, h: B.h } });
    }
    return output;
  }

  return {
    detect,
    reset,
    stats,
    get delegate() { return delegate; },
    get intervalMs() { return intervalMs; },
    dispose() {
      disposed = true;
      try { task?.close(); } catch { /* ignore */ }
      task = null;
      tracks = [];
      output = [];
    },
  };
}
