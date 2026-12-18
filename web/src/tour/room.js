// 照片展厅：没开摄像头时的现实层，用一张真实展厅的照片。
// 和 src/ar/demo-room.js 的 createDemoRoom 返回同形对象（canvas、detections、artBox、update、setArtVisible、setSway、dispose），
// 另加 pan(dx) 左右看、startFind({ onFound }) 找猫。照片坐标都是 0–1 归一化（原点左上），见 docs/跟着咪去看展·网页导览.md。
//
// 取景：照片按 view.span（可见宽度占照片宽的比例）放大铺满画布，view.cy 定上下位置；
// 平移时近处（地平线以下）比远处多走一点，做出轻微视差；update() 时整体轻微晃动（模拟手持）。
import { makeCanvas, loadImage, bounds, clampBox, resolveExhibitImage } from '../ar/canvas-utils.js';
import { drawWallArt, drawCaseArt } from './room-art.js';
import { meowAt, foundChime, unlockRoomAudio, drawPaw, pawTrail } from './room-find.js';

const UP_K = 0.5;            // 地平线以上（天花板）的视差是地面的几成
const PARALLAX = 0.035;     // 平移到头时，画面最底边相对地平线多走的比例（画布宽）
const DWELL = 0.7;          // 作品停在画面中间多久算"看到了"（秒）

function placeholderArt() {
  const c = makeCanvas(300, 400), g = c.getContext('2d');
  g.fillStyle = '#e9e2d2'; g.fillRect(0, 0, 300, 400);
  g.strokeStyle = '#b9ae9c'; g.lineWidth = 3; g.strokeRect(14, 14, 272, 372);
  g.fillStyle = '#8a7f70'; g.font = '22px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('展品图片未放好', 150, 200);
  return c;
}

function joinUrl(base, file) {
  if (!file) return null;
  if (/^(https?:|data:|blob:|\/)/.test(file)) return file;
  return (base || '').replace(/\/?$/, '/') + file;
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function pointInPoly([x, y], poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * @param {object} cfg  room.json 的内容
 * @param {{ id, imageUrl?, image?, kind? } | null} exhibit  展品（exhibit.json）；null 时不挂作品
 * @param {{ baseUrl?, width?, height?, showArt?, sway?, pan?, span?, credit?, audioContext?, audioDestination? }} opts
 */
export async function createPhotoRoom(cfg, exhibit, opts = {}) {
  const { width = 1280, height = 720, baseUrl = `/tour/rooms/${cfg.id}/` } = opts;
  const W = width, H = height;
  let showArt = opts.showArt !== false;
  let sway = opts.sway !== false;
  const showCredit = opts.credit !== false;
  const canvas = makeCanvas(W, H);
  const out = canvas.getContext('2d');

  const photo = await loadImage(joinUrl(baseUrl, cfg.photo || 'photo.jpg'));
  const PW = photo.naturalWidth, PH = photo.naturalHeight;

  let art = null, artMissing = false;
  if (exhibit) {
    try { art = await loadImage(resolveExhibitImage(exhibit)); } catch (e) {
      console.warn('[tour] 照片展厅：展品图片加载失败，用占位图', e);
      art = placeholderArt(); artMissing = true;
    }
  }

  // ---- 取景
  const view = cfg.view || {};
  const span = clamp(opts.span ?? view.span ?? 0.8, 0.3, 1);
  // 缩放：可见宽 = span × 照片宽，且必须盖满画布高（留 3% 给晃动）
  const S = Math.max(W / (PW * span), (H * 1.03) / PH);
  const visW = W / S, visH = H / S;              // 可见区域（照片像素）
  const cyMin = visH / 2, cyMax = PH - visH / 2;
  const cy = clamp((view.cy ?? 0.5) * PH, cyMin, cyMax);
  // 平移范围：两端各让出视差最大偏移，免得近处露出照片边
  const shearMax = (PARALLAX * W) / S;
  const cxMin = Math.min(PW / 2, visW / 2 + shearMax), cxMax = Math.max(PW / 2, PW - visW / 2 - shearMax);
  const horizonPx = (cfg.horizon ?? 0.5) * PH;
  let panPos = clamp(opts.pan ?? view.start ?? 0, -1, 1);   // -1 最左 … 1 最右
  let panTarget = panPos;

  // 底图：照片缩到渲染需要的分辨率（略大一点给晃动的放大），作品合成进去
  const BS = Math.min(1, S * 1.08);
  const base = makeCanvas(PW * BS, PH * BS);
  let artGeom = null; // { artQuad, outerQuad }：照片归一化坐标

  function buildBase() {
    const g = base.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(photo, 0, 0, base.width, base.height);
    artGeom = null;
    if (!art || !cfg.art?.quad) return;
    const q = cfg.art.quad.map(([x, y]) => [x * base.width, y * base.height]);
    let r;
    if (cfg.art.mount === 'case') {
      r = drawCaseArt(g, art, q, {
        floorY: (cfg.art.floorY ?? 1) * base.height,
        depth: (cfg.art.depth || [0, 0]).map((d, i) => d * (i ? base.height : base.width)),
        cutout: cfg.art.cutout !== false,
      });
    } else {
      r = drawWallArt(g, art, q, { kind: cfg.art.kind || exhibit?.kind, aspect: cfg.art.aspect, light: cfg.art.light ?? 0.5 });
    }
    const n = (p) => [p[0] / base.width, p[1] / base.height];
    // 作品的几何不受"挂画"开关影响（找猫、放出来都要用），所以先记下来，不画时再用照片盖掉
    artGeom = { artQuad: r.artQuad.map(n), outerQuad: r.outerQuad.map(n) };
    if (!showArt) g.drawImage(photo, 0, 0, base.width, base.height);
  }

  // ---- 投影：照片归一化 (u, v) → 画布像素（不含晃动 / 含晃动）
  let pose = { dx: 0, dy: 0, rot: 0, zoom: 1 };
  const cxOf = (p) => cxMin + ((p + 1) / 2) * (cxMax - cxMin);
  // 视差：离地平线越远（越近的地面、天花板）平移时多走一点。地平线上下各是一个线性错切，地平线处连续
  const shearOf = (vPx) => -PARALLAX * W * panPos * (vPx >= horizonPx
    ? (vPx - horizonPx) / Math.max(1, PH - horizonPx)
    : (UP_K * (horizonPx - vPx)) / Math.max(1, horizonPx));
  function frameXY(u, v) {
    const px = u * PW, py = v * PH;
    return [(px - cxOf(panPos)) * S + W / 2 + shearOf(py), (py - cy) * S + H / 2];
  }
  function swayXY([x, y]) {
    const { dx, dy, rot, zoom } = pose;
    const c = Math.cos(rot) * zoom, s = Math.sin(rot) * zoom;
    const rx = x - W / 2, ry = y - H / 2;
    return [W / 2 + dx + c * rx - s * ry, H / 2 + dy + s * rx + c * ry];
  }
  const toCanvas = (u, v) => swayXY(frameXY(u, v));
  const toNorm = ([x, y]) => [x / W, y / H];
  const boxOf = (pts) => {
    const b = bounds(pts.map(([u, v]) => toCanvas(u, v)));
    return clampBox({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H });
  };

  // ---- 找猫状态
  const find = {
    active: false, found: false, t: 0, nextMeow: 0, dwell: 0, foundAt: -1, onFound: null, onMeow: null,
    trail: [], bubble: null,
  };
  // 爪印在照片像素里先排好（大小按离地平线远近），渲染时再投影
  (function buildTrail() {
    const pts = (cfg.find?.pawprints || []).map(([u, v]) => [u * PW, v * PH]);
    const size = (vPx) => PH * 0.034 * (cfg.find?.pawScale ?? 1) * clamp((vPx - horizonPx * 0.6) / (PH - horizonPx * 0.6), 0.55, 1.2);
    find.trail = pawTrail(pts, pts.map((p) => size(p[1])), 1.5);
    find.per = Math.min(0.28, 4 / Math.max(1, find.trail.length)); // 整串约 4 秒内出完
  })();

  // ---- 署名
  const credit = cfg.credit || {};
  const creditText = ['照片', credit.artist || '佚名', credit.license].filter(Boolean).join(' · ').replace('照片 · ', '照片：') + ' · 维基共享资源';
  const stagedText = '示意陈列';

  let time = 0;
  const room = {
    canvas,
    width: W,
    height: H,
    exhibitId: exhibit?.id ?? null,
    roomId: cfg.id,
    config: cfg,
    artMissing,
    detections: [],
    artBox: null,
    floor: null,           // 地面多边形（画布归一化）
    pose,
    credit: { text: creditText, staged: !!cfg.art?.staged, page: credit.page || '' },
    get found() { return find.found; },
    /** 调试用：找猫的内部状态（爪印、计时） */
    get _find() { return find; },
    get panValue() { return panPos; },
    get artVisible() { return showArt; },
    get swaying() { return sway; },

    update(dt = 0, t) {
      time = t ?? time + dt;
      // 平移缓动
      panPos += (panTarget - panPos) * (1 - Math.exp(-dt * 10));
      if (Math.abs(panTarget - panPos) < 1e-4) panPos = panTarget;
      stepFind(dt);
      render(time);
      return room;
    },
    setArtVisible(v) { showArt = !!v; buildBase(); render(time); },
    setSway(v) { sway = !!v; render(time); },

    /** 左右看。dx 是 -1..1 的增量（正数往右看）。immediate=true 不缓动。 */
    pan(dx, { immediate = false } = {}) {
      panTarget = clamp(panTarget + dx, -1, 1);
      if (immediate) { panPos = panTarget; render(time); }
      return panTarget;
    },
    panTo(p, { immediate = false } = {}) {
      panTarget = clamp(p, -1, 1);
      if (immediate) { panPos = panTarget; render(time); }
      return panTarget;
    },
    /** 让照片上某个 u 尽量居中（找到作品后可以用来对准它）。 */
    panToward(u, opts) {
      const px = clamp(u * PW, cxMin, cxMax);
      return room.panTo(cxMax > cxMin ? ((px - cxMin) / (cxMax - cxMin)) * 2 - 1 : 0, opts);
    },
    /** 照片归一化坐标 → 画布归一化坐标（含平移、视差、晃动）。 */
    project(u, v) { return toNorm(toCanvas(u, v)); },

    startFind({ onFound, onMeow } = {}) {
      unlockRoomAudio(opts.audioContext);
      Object.assign(find, { active: true, found: false, t: 0, nextMeow: 0.4, dwell: 0, foundAt: -1, onFound, onMeow, bubble: null });
      return room;
    },
    stopFind() { find.active = false; },
    /** 点了画布上的 (nx, ny)（画布归一化）。点中作品就算找到。返回是否点中。 */
    tap(nx, ny) {
      const b = room.artBox;
      if (!b) return false;
      const pad = 0.02;
      const hit = nx >= b.x - pad && nx <= b.x + b.w + pad && ny >= b.y - pad && ny <= b.y + b.h + pad;
      if (hit && find.active && !find.found) markFound('tap');
      return hit;
    },
    /** 地面上的点？（画布归一化） */
    onFloor(nx, ny) { return !!room.floor && pointInPoly([nx, ny], room.floor); },

    /**
     * 给一个元素绑上拖拽平移和点按（画布以 object-fit: cover 或 contain 铺在元素上）。返回解绑函数。
     * 主流程如果自己处理指针，就直接调 pan() 和 tap()。
     */
    bindPointer(el, { fit = 'cover', sensitivity = 1.4 } = {}) {
      let down = null, moved = false;
      const toCanvasNorm = (e) => {
        const r = el.getBoundingClientRect();
        const s = fit === 'contain' ? Math.min(r.width / W, r.height / H) : Math.max(r.width / W, r.height / H);
        const ox = (r.width - W * s) / 2, oy = (r.height - H * s) / 2;
        return [(e.clientX - r.left - ox) / (W * s), (e.clientY - r.top - oy) / (H * s)];
      };
      const onDown = (e) => { down = { x: e.clientX, id: e.pointerId }; moved = false; el.setPointerCapture?.(e.pointerId); };
      const onMove = (e) => {
        if (!down || e.pointerId !== down.id) return;
        const r = el.getBoundingClientRect();
        const d = e.clientX - down.x;
        if (Math.abs(d) > 3) moved = true;
        // 往右拖 = 画面跟着手往右 = 往左看
        room.pan((-d / r.width) * sensitivity * 2 * span);
        down.x = e.clientX;
      };
      const onUp = (e) => {
        if (!down || e.pointerId !== down.id) return;
        if (!moved) { const [nx, ny] = toCanvasNorm(e); room.tap(nx, ny); }
        down = null;
      };
      el.addEventListener('pointerdown', onDown);
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onUp);
      return () => {
        el.removeEventListener('pointerdown', onDown);
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onUp);
      };
    },

    dispose() {
      find.active = false;
      canvas.width = canvas.height = 1; base.width = base.height = 1;
    },
  };

  function markFound(by) {
    find.found = true;
    find.active = false;
    find.foundAt = time;
    foundChime({ ctx: opts.audioContext, destination: opts.audioDestination });
    try { find.onFound?.({ by, room }); } catch (e) { console.error(e); }
  }

  function stepFind(dt) {
    if (!find.active) return;
    find.t += dt;
    // 远处的猫叫：声像跟着 meowFrom 在画面上的左右位置走，越偏越闷
    if (find.t >= find.nextMeow) {
      const [mu, mv] = cfg.find?.meowFrom || [0.5, 0.5];
      const [x] = room.project(mu, mv);
      const off = Math.abs(x - 0.5) * 2;           // 0 在正中，1 在画面边缘，>1 在画外
      const pan = clamp((x - 0.5) * 1.8, -1, 1);
      meowAt({
        pan, gain: 0.1 + 0.14 * clamp(1 - off * 0.6, 0, 1), muffle: clamp(off * 0.7, 0, 0.85),
        ctx: opts.audioContext, destination: opts.audioDestination,
      });
      find.bubble = { at: find.t, x, y: mv };
      try { find.onMeow?.({ pan, x }); } catch {}
      find.nextMeow = find.t + 2.4 + Math.random() * 1.4;
    }
    // 看到：作品整件在画面里、中心落在中间 56%，停一会儿
    const b = room.artBox;
    if (b && showArt) {
      const cx = b.x + b.w / 2;
      const inView = b.w > 0.01 && cx > 0.22 && cx < 0.78 && b.x > 0 && b.x + b.w < 1;
      const trailShown = find.t > 0.6 + find.trail.length * find.per * 0.5; // 爪印至少出了一半再算
      find.dwell = inView && trailShown ? find.dwell + dt : 0;
      if (find.dwell >= DWELL) markFound('look');
    }
  }

  // 胶片颗粒和暗角
  const vignette = makeCanvas(W, H);
  {
    const g = vignette.getContext('2d');
    const r = g.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.32)');
    g.fillStyle = r; g.fillRect(0, 0, W, H);
  }

  function pathPts(g, pts) {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  }

  function render(t) {
    const a = sway ? 1 : 0;
    const dx = a * W * 0.006 * (0.6 * Math.sin(0.73 * t) + 0.3 * Math.sin(1.91 * t + 1.3) + 0.1 * Math.sin(4.7 * t + 0.4));
    const dy = a * H * 0.006 * (0.6 * Math.sin(0.61 * t + 2.1) + 0.3 * Math.sin(1.57 * t + 0.2) + 0.1 * Math.sin(5.3 * t + 1.1));
    const rot = a * 0.006 * (0.7 * Math.sin(0.43 * t + 0.5) + 0.3 * Math.sin(1.33 * t + 2.2));
    const zoom = 1 + a * (0.015 + 0.008 * Math.sin(0.29 * t + 0.7));
    pose = { dx, dy, rot, zoom };
    room.pose = pose;

    out.setTransform(1, 0, 0, 1, 0, 0);
    out.globalCompositeOperation = 'source-over';
    out.globalAlpha = 1;
    out.fillStyle = '#1b1a18';
    out.fillRect(0, 0, W, H);
    out.translate(W / 2 + dx, H / 2 + dy);
    out.rotate(rot);
    out.scale(zoom, zoom);
    out.translate(-W / 2, -H / 2);
    // 照片分地平线上下两块画，各带一个错切（视差）；clip 只在画布坐标里切，接缝处位移为 0
    const cxp = cxOf(panPos);
    const yh = (horizonPx - cy) * S + H / 2;                     // 地平线在画布上的 y
    const cBot = (-PARALLAX * W * panPos) / (S * Math.max(1, PH - horizonPx));
    const cTop = (PARALLAX * W * panPos * UP_K) / (S * Math.max(1, horizonPx));
    const dx0 = (0 - cxp) * S + W / 2, dy0 = (0 - cy) * S + H / 2;
    for (const [y0, y1, c] of [[-H, yh, cTop], [yh, 2 * H, cBot]]) {
      if (y1 <= y0) continue;
      out.save();
      out.beginPath(); out.rect(-W, y0, 3 * W, y1 - y0 + (c === cTop ? 0.5 : 0)); out.clip();
      out.transform(1, 0, c, 1, -c * yh, 0);
      out.drawImage(base, dx0, dy0, PW * S, PH * S);
      out.restore();
    }
    out.setTransform(1, 0, 0, 1, 0, 0);

    // 作品框（画布归一化）
    room.artBox = artGeom ? boxOf(artGeom.artQuad) : null;

    drawFindLayer(t);
    out.drawImage(vignette, 0, 0);
    drawLabels();

    // 检测结果
    const dets = [];
    for (const o of cfg.objects || []) {
      const { x, y, w, h } = o.box;
      const box = boxOf([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
      if (box.w < 0.01 || box.h < 0.01) continue;
      const top = o.top ? room.project(o.top[0], o.top[1]) : [box.x + box.w / 2, box.y];
      dets.push({ id: `${cfg.id}-${o.id}`, label: o.label, semantic: o.semantic, score: o.score ?? 0.9, box, top, action: o.action || 'perch' });
    }
    if (cfg.floor?.length) {
      const fl = cfg.floor.map(([u, v]) => room.project(u, v));
      room.floor = fl;
      const b = bounds(fl);
      const box = clampBox(b);
      if (box.w > 0.01 && box.h > 0.01) dets.push({ id: `${cfg.id}-floor`, label: 'floor', semantic: 'FLOOR', score: 0.9, box, poly: fl });
    }
    room.detections = dets;
  }

  function drawFindLayer(t) {
    const g = out;
    // 爪印：一枚枚浮现，之后一阵阵从头到尾亮过去
    if (find.active || (find.found && t - find.foundAt < 1.2)) {
      const fade = find.found ? clamp(1 - (t - find.foundAt) / 1.2, 0, 1) : 1;
      const per = find.per;
      const wave = (find.t * 6) % (find.trail.length + 10);
      for (const p of find.trail) {
        const appear = clamp((find.t - 0.6 - p.i * per) / 0.4, 0, 1);
        if (appear <= 0) break;
        const [x, y] = toCanvas(p.x / PW, p.y / PH);
        const pulse = Math.exp(-((wave - p.i) ** 2) / 4);
        drawPaw(g, x, y, p.size * S * (1 + 0.12 * pulse), p.angle, (0.72 + 0.28 * pulse) * appear * fade);
      }
    }
    // 喵的字幕气泡：在 meowFrom 的方向，画面外就贴边
    if (find.active && find.bubble) {
      const age = find.t - find.bubble.at;
      if (age < 1.4) {
        const [mu, mv] = cfg.find?.meowFrom || [0.5, 0.5];
        const [x, y] = toCanvas(mu, mv);
        const m = 54;
        const bx = clamp(x, m, W - m), by = clamp(y, m, H - m);
        const alpha = clamp(Math.min(age / 0.15, (1.4 - age) / 0.4), 0, 1);
        g.save();
        g.globalAlpha = alpha;
        g.font = `600 ${Math.round(H * 0.032)}px "PingFang SC", system-ui, sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        const txt = x < 0 ? '‹ 喵～' : x > W ? '喵～ ›' : '喵～';
        const tw = g.measureText(txt).width + 22, th = H * 0.05;
        g.fillStyle = 'rgba(20,16,12,0.55)';
        g.beginPath(); g.roundRect(bx - tw / 2, by - th / 2 - age * 14, tw, th, th / 2); g.fill();
        g.fillStyle = '#ffe3a8';
        g.fillText(txt, bx, by - age * 14);
        g.restore();
      }
    }
    // 找到：作品四周亮一圈，脉冲两下后保持微光
    if (find.found && artGeom && showArt) {
      const age = t - find.foundAt;
      const k = age < 1.6 ? 0.55 + 0.45 * Math.sin(age * Math.PI * 2.5) ** 2 : 0.55 + 0.15 * Math.sin(t * 2);
      const q = artGeom.outerQuad.map(([u, v]) => toCanvas(u, v));
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.shadowColor = `rgba(255,214,140,${0.9 * k})`;
      g.shadowBlur = 28 + 20 * k;
      g.strokeStyle = `rgba(255,226,170,${0.75 * k})`;
      g.lineWidth = 3;
      pathPts(g, q); g.stroke();
      g.globalAlpha = 0.12 * k;
      g.fillStyle = '#ffe2a8';
      pathPts(g, q); g.fill();
      g.restore();
    }
  }

  function drawLabels() {
    const g = out;
    const fs = Math.max(10, Math.round(H * 0.018));
    g.save();
    g.font = `${fs}px "PingFang SC", system-ui, sans-serif`;
    g.textBaseline = 'middle';
    // 示意陈列：贴在作品下方
    if (cfg.art?.staged && artGeom && showArt) {
      const q = artGeom.outerQuad.map(([u, v]) => toCanvas(u, v));
      const bx = (q[2][0] + q[3][0]) / 2, by = Math.max(q[2][1], q[3][1]) + fs * 1.1;
      if (bx > -50 && bx < W + 50) {
        const tw = g.measureText(stagedText).width + fs * 1.2;
        g.fillStyle = 'rgba(16,14,12,0.6)';
        g.beginPath(); g.roundRect(bx - tw / 2, by - fs * 0.8, tw, fs * 1.6, fs * 0.4); g.fill();
        g.fillStyle = 'rgba(255,240,215,0.92)';
        g.textAlign = 'center';
        g.fillText(stagedText, bx, by);
      }
    }
    // 照片署名：左下角
    if (showCredit) {
      g.textAlign = 'left';
      const pad = Math.round(H * 0.02);
      const tw = g.measureText(creditText).width;
      g.fillStyle = 'rgba(0,0,0,0.38)';
      g.fillRect(pad - 6, H - pad - fs, tw + 12, fs * 1.6);
      g.fillStyle = 'rgba(255,255,255,0.82)';
      g.fillText(creditText, pad, H - pad - fs * 0.2);
    }
    g.restore();
  }

  buildBase();
  render(0);
  return room;
}

/** 读 room.json 并创建照片展厅。roomId 如 'tokyo-stair'。 */
export async function loadPhotoRoom(roomId, exhibit, opts = {}) {
  const root = (import.meta.env && import.meta.env.BASE_URL) || '/';
  const baseUrl = opts.baseUrl || `${root}tour/rooms/${roomId}/`;
  const cfg = await fetch(`${baseUrl}room.json`).then((r) => {
    if (!r.ok) throw new Error(`room.json 加载失败：${roomId}`);
    return r.json();
  });
  return createPhotoRoom(cfg, exhibit, { ...opts, baseUrl });
}

export const ROOM_IDS = ['tokyo-stair', 'seoul-path', 'london-room4', 'ny-engelhard'];
