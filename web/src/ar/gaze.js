// 视线模拟：桌面上视线 = 鼠标位置；手机（粗指针）上 = 屏幕中心准星。
// update() 在同一个框上停够 dwellMs 时返回一次 dwell，然后要移开再回来才会再触发。
import { iou } from './canvas-utils.js';

const HOVER_IOU = 0.3; // 没有 id 的框，靠 IoU 判断是不是同一个

/**
 * 源画面（box 所在的 0–1 坐标）在显示区域里的摆放（object-fit: cover / contain）。
 * 用来在显示坐标和源坐标之间换算：画框、把鼠标位置换成视线点。
 */
export function fitTransform(srcW, srcH, viewW, viewH, fit = 'cover') {
  const s = fit === 'cover' ? Math.max(viewW / srcW, viewH / srcH) : Math.min(viewW / srcW, viewH / srcH);
  const dw = srcW * s, dh = srcH * s;
  const ox = (viewW - dw) / 2, oy = (viewH - dh) / 2;
  return {
    scale: s, offsetX: ox, offsetY: oy, width: dw, height: dh,
    /** 归一化框 → 显示像素 */
    boxToView: (b) => ({ x: ox + b.x * dw, y: oy + b.y * dh, w: b.w * dw, h: b.h * dh }),
    /** 归一化点 → 显示像素 */
    pointToView: (p) => ({ x: ox + p.x * dw, y: oy + p.y * dh }),
    /** 显示像素 → 归一化源坐标（可能超出 0–1） */
    viewToSource: (px, py) => ({ x: (px - ox) / dw, y: (py - oy) / dh }),
  };
}

export function isCoarsePointer() {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}

/**
 * @param {{ dwellMs?: number, graceMs?: number, margin?: number, mode?: 'auto'|'mouse'|'center' }} opts
 */
export function createGaze({ dwellMs = 1000, graceMs = 200, margin = 0.01, mode = 'auto' } = {}) {
  let target = null;       // 当前盯着的框（最近一帧的那个对象）
  let elapsed = 0;         // 在 target 上累计的毫秒
  let fired = false;       // 这一轮停留已经触发过
  let lostFor = 0;         // 视线离开 target 多久了（宽限期内不算离开）
  let pointer = { x: 0.5, y: 0.5 };
  let el = null, onMove = null, onLeave = null;
  let currentMode = mode;

  const useCenter = () => currentMode === 'center' || (currentMode === 'auto' && isCoarsePointer());

  function sameTarget(a, b) {
    if (!a || !b) return false;
    if (a.id != null && b.id != null) return a.id === b.id;
    return a.semantic === b.semantic && iou(a.box, b.box) > HOVER_IOU;
  }

  function pick(p, boxes) {
    let best = null, bestArea = Infinity;
    for (const b of boxes || []) {
      const { x, y, w, h } = b.box;
      if (p.x < x - margin || p.x > x + w + margin || p.y < y - margin || p.y > y + h + margin) continue;
      const area = w * h; // 嵌套时选最小的框（人站在墙前、长椅在地面上）
      if (area < bestArea) { best = b; bestArea = area; }
    }
    return best;
  }

  /**
   * @param {{x:number,y:number}|null} p 视线点（和 boxes 同一套 0–1 坐标）；传 null 用内部指针（attach）或中心
   * @param {{ id?, semantic, box }[]} boxes
   * @param {number} dt 秒
   * @returns {{ hover, progress: number, dwell, point: {x,y} }}
   */
  function update(p, boxes, dt) {
    const point = p || (useCenter() ? { x: 0.5, y: 0.5 } : pointer);
    const ms = Math.min(Math.max(dt || 0, 0), 0.1) * 1000; // 卡顿时不一下子跳满
    const hit = pick(point, boxes);
    let dwell = null;

    if (hit && sameTarget(hit, target)) {
      target = hit;
      lostFor = 0;
      elapsed += ms;
    } else if (hit) {
      target = hit;
      elapsed = 0;
      fired = false;
      lostFor = 0;
    } else if (target) {
      // 框边缘抖动、短暂移出：宽限期内保持，但不累计
      lostFor += ms;
      const still = (boxes || []).find((b) => sameTarget(b, target));
      if (still) target = still;
      if (lostFor > graceMs) { target = null; elapsed = 0; fired = false; lostFor = 0; }
    }

    const progress = target ? Math.min(1, elapsed / dwellMs) : 0;
    if (target && progress >= 1 && !fired && lostFor === 0) {
      fired = true;
      dwell = target;
    }
    return { hover: lostFor === 0 ? target : null, progress, dwell, point };
  }

  return {
    update,
    reset() { target = null; elapsed = 0; fired = false; lostFor = 0; },
    /** 当前指针（attach 后跟随鼠标；手机上是中心） */
    get pointer() { return useCenter() ? { x: 0.5, y: 0.5 } : { ...pointer }; },
    set pointer(p) { pointer = { x: p.x, y: p.y }; },
    get mode() { return useCenter() ? 'center' : 'mouse'; },
    setMode(m) { currentMode = m; },
    get dwellMs() { return dwellMs; },
    /**
     * 跟随元素上的鼠标。toSource(px, py, rect) 可把元素内像素换成源坐标（例如 fitTransform().viewToSource），
     * 不传就按元素 0–1 归一化。
     */
    attach(element, toSource) {
      this.detach();
      el = element;
      onMove = (e) => {
        const r = el.getBoundingClientRect();
        const px = e.clientX - r.left, py = e.clientY - r.top;
        pointer = toSource ? toSource(px, py, r) : { x: px / r.width, y: py / r.height };
      };
      onLeave = () => { pointer = { x: -1, y: -1 }; };
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerleave', onLeave);
    },
    detach() {
      if (el && onMove) {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerleave', onLeave);
      }
      el = null; onMove = null; onLeave = null;
    },
    dispose() { this.detach(); this.reset(); },
  };
}
