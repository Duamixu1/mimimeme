// 识别测试台（只给 dev/ar.html 用，主应用不要引入）。
// 把展品原图「拍」成手机画面：透视、缩小、偏色、曝光、反光、噪点、模糊，贴进展厅墙面 / 屏幕 / 印刷品，
// 统计单帧识别率、误报率、耗时，以及连续帧确认后的结果；顺便扫阈值给出校准建议。
import { makeCanvas, drawImageQuad, rng, sourceSize } from './canvas-utils.js';

// 测试图（内容编辑没放 art.jpg 时，调试页用这些；Met 的 CORS 头不稳定，所以优先维基共享资源的镜像）
export const TEST_IMAGES = {
  'edo-white-cat': [
    'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/%E5%90%8D%E6%89%80%E6%B1%9F%E6%88%B8%E7%99%BE%E6%99%AF_%E6%B5%85%E8%8D%89%E7%94%B0%E5%9C%83%E9%85%89%E3%81%AE%E7%94%BA%E8%A9%A3-Revelers_Returned_from_the_Tori_no_Machi_Festival_at_Asakusa%2C_from_the_series_One_Hundred_Famous_Views_of_Edo_MET_DP121510.jpg/1280px-thumbnail.jpg',
    'https://images.metmuseum.org/CRDImages/as/original/DP121510.jpg',
  ],
  'america-cat-quilt': ['https://images.metmuseum.org/CRDImages/ad/web-large/DP-18742-001.jpg'],
  'egypt-bastet': ['https://thumb.wikimedia.org/wikipedia/commons/thumb/5/57/Gayer-Anderson_Cat%2C_British_Museum.jpg/1280px-Gayer-Anderson_Cat%2C_British_Museum.jpg'],
};

// 负样本：hard = 同风格 / 同题材（同系列广重、北斋、别的贴布被、别的埃及猫像），其余是无关照片和画
const WM = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/';
export const NEGATIVE_IMAGES = [
  { id: 'hiroshige-tanabata', hard: true, url: WM + 'd/d6/%E5%90%8D%E6%89%80%E6%B1%9F%E6%88%B8%E7%99%BE%E6%99%AF_%E5%B8%82%E4%B8%AD%E7%B9%81%E6%A0%84%E4%B8%83%E5%A4%95%E7%A5%AD-The_Tanabata_Festival%2C_from_the_series_One_Hundred_Famous_Views_of_Edo_MET_DP121512.jpg/960px-%E5%90%8D%E6%89%80%E6%B1%9F%E6%88%B8%E7%99%BE%E6%99%AF_%E5%B8%82%E4%B8%AD%E7%B9%81%E6%A0%84%E4%B8%83%E5%A4%95%E7%A5%AD-The_Tanabata_Festival%2C_from_the_series_One_Hundred_Famous_Views_of_Edo_MET_DP121512.jpg' },
  { id: 'hiroshige-fireworks', hard: true, url: WM + '0/06/%E5%90%8D%E6%89%80%E6%B1%9F%E6%88%B6%E7%99%BE%E6%99%AF_%E4%B8%A1%E5%9B%BD%E8%8A%B1%E7%81%AB-Fireworks_at_Ry%C5%8Dgoku_Bridge%2C_from_the_series_One_Hundred_Famous_Views_of_Edo_MET_DP121524.jpg/960px-%E5%90%8D%E6%89%80%E6%B1%9F%E6%88%B6%E7%99%BE%E6%99%AF_%E4%B8%A1%E5%9B%BD%E8%8A%B1%E7%81%AB-Fireworks_at_Ry%C5%8Dgoku_Bridge%2C_from_the_series_One_Hundred_Famous_Views_of_Edo_MET_DP121524.jpg' },
  { id: 'hokusai-wave', hard: true, url: WM + '0/0d/Great_Wave_off_Kanagawa2.jpg/960px-Great_Wave_off_Kanagawa2.jpg' },
  { id: 'floral-quilt', hard: true, url: WM + 'a/a9/Floral_Applique_Quilt_MET_DP165657.jpg/960px-Floral_Applique_Quilt_MET_DP165657.jpg' },
  { id: 'chintz-quilt', hard: true, url: WM + '3/3b/Chintz_appliqued_quilt_MET_200576.jpg/960px-Chintz_appliqued_quilt_MET_200576.jpg' },
  { id: 'egypt-bronze-cats', hard: true, url: WM + '1/1b/Ancient_Egypt_Bronze_Cats_%2827804467154%29.jpg/960px-Ancient_Egypt_Bronze_Cats_%2827804467154%29.jpg' },
  { id: 'egypt-silver-cat', hard: true, url: WM + 'c/c4/Ancient_Egypt_Silver_Bastet_Cat_%2828141919650%29.jpg/960px-Ancient_Egypt_Silver_Bastet_Cat_%2828141919650%29.jpg' },
  { id: 'cat-iran', hard: false, url: WM + '4/4a/Cat_Iran.jpg/960px-Cat_Iran.jpg' },
  { id: 'cat-grass', hard: false, url: WM + '3/3c/Domestic_shorthair_cat_portrait_in_grass.jpg/960px-Domestic_shorthair_cat_portrait_in_grass.jpg' },
  { id: 'living-room', hard: false, url: WM + 'e/e5/Living_room_with_1960s_objects.jpg/960px-Living_room_with_1960s_objects.jpg' },
  { id: 'card-players', hard: false, url: WM + '1/18/Harriet_Backer_-_Card_Players_-_NG.M.00489_-_National_Museum_of_Art%2C_Architecture_and_Design.jpg/960px-Harriet_Backer_-_Card_Players_-_NG.M.00489_-_National_Museum_of_Art%2C_Architecture_and_Design.jpg' },
  { id: 'farm-interior', hard: false, url: WM + 'e/e7/Harriet_Backer_-_Farm_Interior%2C_Knabberud_in_B%C3%A6rum_-_NG.M.01856_-_National_Museum_of_Art%2C_Architecture_and_Design.jpg/960px-Harriet_Backer_-_Farm_Interior%2C_Knabberud_in_B%C3%A6rum_-_NG.M.01856_-_National_Museum_of_Art%2C_Architecture_and_Design.jpg' },
];

// ------------------------------------------------------------------ 画面合成
function makeContent(art, mode, R) {
  const [iw, ih] = sourceSize(art);
  const S = 512 / Math.max(iw, ih);
  const aw = Math.round(iw * S), ah = Math.round(ih * S);
  if (mode === 'screen') {
    // 显示器 / 手机屏：黑边框，图在屏里 contain
    const bez = Math.round(Math.max(aw, ah) * R.range(0.03, 0.07));
    const scr = R() < 0.6 ? '#000' : '#f4f4f4';
    const sw = Math.round(Math.max(aw, ah * R.range(1.1, 1.6))), sh = Math.round(ah * R.range(1.0, 1.15));
    const c = makeCanvas(sw + 2 * bez, sh + 2 * bez), g = c.getContext('2d');
    g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = scr; g.fillRect(bez, bez, sw, sh);
    const s = Math.min(sw / aw, sh / ah);
    g.drawImage(art, bez + (sw - aw * s) / 2, bez + (sh - ah * s) / 2, aw * s, ah * s);
    // 屏幕：偏蓝、略过曝、扫描纹
    g.globalCompositeOperation = 'screen';
    g.fillStyle = 'rgba(30,40,70,0.25)'; g.fillRect(bez, bez, sw, sh);
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(0,0,0,0.06)';
    for (let y = bez; y < bez + sh; y += 3) g.fillRect(bez, y, sw, 1);
    return c;
  }
  if (mode === 'print') {
    // 印刷品：白纸留边，颜色发灰发暖
    const m = Math.round(Math.max(aw, ah) * R.range(0.05, 0.12));
    const c = makeCanvas(aw + 2 * m, ah + 2 * m), g = c.getContext('2d');
    g.fillStyle = '#f3efe6'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(art, m, m, aw, ah);
    g.globalCompositeOperation = 'screen';
    g.fillStyle = 'rgba(40,35,25,1)'; g.fillRect(m, m, aw, ah);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = 'rgb(250,238,215)'; g.fillRect(0, 0, c.width, c.height);
    return c;
  }
  // 墙上 / 展厅：画框 + 衬纸
  const mat = Math.round(Math.max(aw, ah) * R.range(0, 0.09));
  const fw = Math.round(Math.max(aw, ah) * R.range(0.025, 0.06));
  const c = makeCanvas(aw + 2 * (mat + fw), ah + 2 * (mat + fw)), g = c.getContext('2d');
  g.fillStyle = R.pick(['#3b2a1c', '#1a1a1a', '#a8864d', '#5b4636']); g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = R.pick(['#efe8d8', '#f6f4ef', '#1c1c1c']); g.fillRect(fw, fw, aw + 2 * mat, ah + 2 * mat);
  g.drawImage(art, fw + mat, fw + mat, aw, ah);
  return c;
}

function paintBackground(g, W, H, mode, R, room) {
  if (room && (mode === 'room' || mode === 'wall' && R() < 0.5)) {
    const rw = room.width, rh = room.height;
    const zoom = R.range(1.0, 1.7);
    const fa = W / H;
    let sh = rh / zoom, sw = sh * fa;
    if (sw > rw) { sw = rw; sh = sw / fa; }
    const sx = (rw - sw) / 2 + R.range(-0.08, 0.08) * rw, sy = (rh - sh) / 2 + R.range(-0.08, 0.08) * rh;
    g.drawImage(room.canvas, Math.max(0, Math.min(rw - sw, sx)), Math.max(0, Math.min(rh - sh, sy)), sw, sh, 0, 0, W, H);
    return;
  }
  if (mode === 'screen') {
    const gr = g.createLinearGradient(0, 0, W * R(), H);
    gr.addColorStop(0, `hsl(${R.range(0, 360)},${R.range(5, 25)}%,${R.range(15, 45)}%)`);
    gr.addColorStop(1, `hsl(${R.range(0, 360)},${R.range(5, 25)}%,${R.range(10, 35)}%)`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    // 桌面上的杂物
    for (let i = 0; i < 6; i++) {
      g.fillStyle = `hsla(${R.range(0, 360)},${R.range(0, 40)}%,${R.range(20, 80)}%,0.8)`;
      g.fillRect(R.range(0, W), R.range(H * 0.6, H), R.range(20, W * 0.25), R.range(10, H * 0.2));
    }
    return;
  }
  if (mode === 'print') {
    // 木桌面
    g.fillStyle = `hsl(${R.range(20, 35)},${R.range(30, 50)}%,${R.range(25, 45)}%)`;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    for (let y = 0; y < H; y += R.range(4, 12)) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W / 3, y + R.range(-6, 6), (2 * W) / 3, y + R.range(-6, 6), W, y); g.stroke(); }
    return;
  }
  const wall = `hsl(${R.range(20, 220)},${R.range(3, 25)}%,${R.range(30, 85)}%)`;
  g.fillStyle = wall; g.fillRect(0, 0, W, H);
  const gr = g.createRadialGradient(W * R.range(0.3, 0.7), H * 0.3, 0, W / 2, H / 2, Math.max(W, H));
  gr.addColorStop(0, 'rgba(255,240,220,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
}

const LEVELS = {
  easy:   { size: [0.55, 0.85], off: 0.05, rot: 3, yaw: 0.06, jit: 0.01, tint: 25, exp: [0.85, 1.15], glare: [0, 0.2], noise: [2, 5], res: [0.7, 1] },
  normal: { size: [0.38, 0.8], off: 0.1, rot: 7, yaw: 0.15, jit: 0.025, tint: 55, exp: [0.65, 1.3], glare: [0.1, 0.45], noise: [4, 10], res: [0.45, 1] },
  hard:   { size: [0.25, 0.65], off: 0.14, rot: 12, yaw: 0.25, jit: 0.04, tint: 85, exp: [0.5, 1.45], glare: [0.25, 0.7], noise: [8, 16], res: [0.3, 0.7] },
};

/** 加曝光、偏色、反光、低分辨率、噪点。 */
function applyCameraEffects(g, W, H, L, R, glareAt) {
  g.save();
  const t = L.tint;
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = `rgb(${255 - R.range(0, t)},${255 - R.range(0, t)},${255 - R.range(0, t)})`;
  g.fillRect(0, 0, W, H);
  const e = R.range(L.exp[0], L.exp[1]);
  if (e < 1) { const v = Math.round(255 * e); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, W, H); }
  else { g.globalCompositeOperation = 'screen'; const v = Math.round(255 * (e - 1) * 0.9); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(0, 0, W, H); }
  // 反光：一到两块高光 + 一条斜向光带
  g.globalCompositeOperation = 'screen';
  const ga = R.range(L.glare[0], L.glare[1]);
  for (let i = 0; i < (R() < 0.5 ? 1 : 2); i++) {
    const x = glareAt ? glareAt[0] + R.range(-0.15, 0.15) * W : R() * W, y = glareAt ? glareAt[1] + R.range(-0.15, 0.15) * H : R() * H;
    const r = R.range(0.08, 0.3) * Math.max(W, H);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${ga})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  if (R() < 0.5) {
    const a = R.range(0, Math.PI);
    const gr = g.createLinearGradient(W / 2 - Math.cos(a) * W, H / 2 - Math.sin(a) * H, W / 2 + Math.cos(a) * W, H / 2 + Math.sin(a) * H);
    const p = R.range(0.3, 0.7);
    gr.addColorStop(Math.max(0, p - 0.06), 'rgba(255,255,255,0)'); gr.addColorStop(p, `rgba(255,255,255,${ga * 0.5})`); gr.addColorStop(Math.min(1, p + 0.06), 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
  }
  g.restore();
  // 低分辨率（对焦不准 / 远距离）
  const res = R.range(L.res[0], L.res[1]);
  if (res < 0.97) {
    const sm = makeCanvas(W * res, H * res);
    sm.getContext('2d').drawImage(g.canvas, 0, 0, sm.width, sm.height);
    g.imageSmoothingEnabled = true;
    g.drawImage(sm, 0, 0, W, H);
  }
  // 传感器噪点
  const sigma = R.range(L.noise[0], L.noise[1]);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = R.normal() * sigma;
    d[i] += n + R.normal() * sigma * 0.4; d[i + 1] += n; d[i + 2] += n + R.normal() * sigma * 0.4;
  }
  g.putImageData(id, 0, 0);
}

/**
 * 合成一张「手机拍到的」画面。art 为 null 时只有背景（负样本）。
 * @returns {{ canvas, info }}
 */
export function makeShot(art, R, { W = 640, H = 480, mode = 'wall', level = 'normal', room = null } = {}) {
  const L = LEVELS[level];
  const c = makeCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  paintBackground(g, W, H, mode, R, room);
  let quad = null;
  if (art) {
    const content = makeContent(art, mode, R);
    const a = content.width / content.height;
    let h = R.range(L.size[0], L.size[1]) * H, w = h * a;
    if (w > 0.92 * W) { w = 0.92 * W; h = w / a; }
    const cx = W / 2 + R.range(-L.off, L.off) * W, cy = H / 2 + R.range(-L.off, L.off) * H;
    const yaw = R.range(0, L.yaw) * (R() < 0.5 ? -1 : 1), pitch = R.range(0, L.yaw * 0.6) * (R() < 0.5 ? -1 : 1);
    // 透视：一侧竖边变短，上或下边变窄
    let pts = [
      [-w / 2 * (1 - Math.max(0, pitch)), -h / 2 * (1 - Math.max(0, yaw))],
      [w / 2 * (1 - Math.max(0, pitch)), -h / 2 * (1 - Math.max(0, -yaw))],
      [w / 2 * (1 - Math.max(0, -pitch)), h / 2 * (1 - Math.max(0, -yaw))],
      [-w / 2 * (1 - Math.max(0, -pitch)), h / 2 * (1 - Math.max(0, yaw))],
    ];
    const th = (R.range(-L.rot, L.rot) * Math.PI) / 180, ct = Math.cos(th), st = Math.sin(th);
    quad = pts.map(([x, y]) => [
      cx + ct * x - st * y + R.range(-L.jit, L.jit) * w,
      cy + st * x + ct * y + R.range(-L.jit, L.jit) * h,
    ]);
    // 投影
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 12; g.shadowOffsetY = 4;
    g.beginPath(); quad.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = '#222'; g.fill();
    g.restore();
    drawImageQuad(g, content, quad, { grid: 8 });
  }
  const glareAt = quad ? [(quad[0][0] + quad[2][0]) / 2, (quad[0][1] + quad[2][1]) / 2] : null;
  applyCameraEffects(g, W, H, L, R, glareAt);
  return { canvas: c, info: { mode, level, quad } };
}

/** 随机画面（色块 + 渐变 + 线条），用作无关负样本。 */
export function makeRandomScene(R, W = 640, H = 480) {
  const c = makeCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  const gr = g.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, `hsl(${R.range(0, 360)},${R.range(10, 60)}%,${R.range(20, 80)}%)`);
  gr.addColorStop(1, `hsl(${R.range(0, 360)},${R.range(10, 60)}%,${R.range(20, 80)}%)`);
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 25; i++) {
    g.fillStyle = `hsla(${R.range(0, 360)},${R.range(0, 80)}%,${R.range(10, 90)}%,${R.range(0.3, 1)})`;
    const k = R();
    if (k < 0.4) g.fillRect(R() * W, R() * H, R.range(10, W / 2), R.range(10, H / 2));
    else if (k < 0.8) { g.beginPath(); g.arc(R() * W, R() * H, R.range(5, H / 4), 0, 7); g.fill(); }
    else { g.strokeStyle = g.fillStyle; g.lineWidth = R.range(1, 12); g.beginPath(); g.moveTo(R() * W, R() * H); g.lineTo(R() * W, R() * H); g.stroke(); }
  }
  applyCameraEffects(g, W, H, LEVELS.normal, R, null);
  return c;
}

/** 在一张画面上加手持抖动（平移、微转、缩放）和新的噪点，写进 dst。 */
function jitterInto(dst, src, R) {
  const g = dst.getContext('2d', { willReadFrequently: true });
  const W = dst.width, H = dst.height;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.translate(W / 2 + R.range(-0.015, 0.015) * W, H / 2 + R.range(-0.015, 0.015) * H);
  g.rotate(R.range(-0.008, 0.008));
  const s = R.range(1.02, 1.05);
  g.scale(s, s);
  g.drawImage(src, -W / 2, -H / 2);
  g.setTransform(1, 0, 0, 1, 0, 0);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = R.normal() * 4; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
}

const MODES = ['wall', 'room', 'screen', 'print'];
const SIZES = [[640, 480], [480, 640], [1280, 720]];

function quantile(arr, q) {
  if (!arr.length) return NaN;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * @param rec createExhibitRecognizer() 的结果
 * @param {{ exhibits: {id, image}[], negatives: {id, image, hard}[], roomNoArt, roomsWithArt: {id, room}[],
 *           trials?: number, negTrials?: number, seqs?: number, seed?: number, levels?: string[], onProgress? }} o
 */
export async function runRecognitionTest(rec, o) {
  const R = rng(o.seed ?? 2024);
  const trials = o.trials ?? 24, negTrials = o.negTrials ?? 6, seqs = o.seqs ?? 8;
  const levels = o.levels ?? ['easy', 'normal', 'hard'];
  const pos = [], neg = [], seqPos = [], seqNeg = [];
  const total = o.exhibits.length * trials * levels.length + o.negatives.length * negTrials + 2 * trials + o.exhibits.length * seqs * 2 + seqs * 2;
  let done = 0;
  const tick = async () => { done++; if (done % 12 === 0) { o.onProgress?.(done / total); await new Promise((r) => setTimeout(r, 0)); } };

  const rec1 = (m) => (m ? { pred: m.id, score: r3(m.score), margin: r3(m.margin), accepted: m.accepted, ms: m.ms } : { pred: null, score: 0, margin: 0, accepted: false, ms: 0 });

  // 1) 单帧：展品
  for (const level of levels) {
    for (const ex of o.exhibits) {
      for (let i = 0; i < trials; i++) {
        const mode = MODES[i % MODES.length];
        const [W, H] = SIZES[i % SIZES.length];
        const { canvas } = makeShot(ex.image, R, { W, H, mode, level, room: o.roomNoArt });
        pos.push({ truth: ex.id, level, mode, ...rec1(rec.match(canvas)) });
        await tick();
      }
    }
  }
  // 2) 单帧：负样本（无关照片 / 同风格作品，同样「拍」一遍）
  for (const n of o.negatives) {
    for (let i = 0; i < negTrials; i++) {
      const mode = MODES[i % MODES.length];
      const [W, H] = SIZES[i % SIZES.length];
      const { canvas } = makeShot(n.image, R, { W, H, mode, level: 'normal', room: o.roomNoArt });
      neg.push({ kind: n.hard ? 'hard' : 'photo', src: n.id, ...rec1(rec.match(canvas)) });
      await tick();
    }
  }
  // 3) 单帧：去掉画的演示展厅（随机取景）和随机画面
  for (let i = 0; i < trials; i++) {
    const [W, H] = SIZES[i % SIZES.length];
    o.roomNoArt.update(0, R.range(0, 60));
    const { canvas } = makeShot(null, R, { W, H, mode: 'room', level: 'normal', room: o.roomNoArt });
    neg.push({ kind: 'room', src: 'room-no-art', ...rec1(rec.match(canvas)) });
    await tick();
    neg.push({ kind: 'random', src: 'random', ...rec1(rec.match(makeRandomScene(R, W, H))) });
    await tick();
  }
  // 4) 连续帧（recognize，需要连续 CONFIRM_FRAMES 次）：每段 8 帧，间隔 200ms
  const frame = makeCanvas(640, 480);
  const runSeq = (getFrame) => {
    rec.reset();
    let t = 1000, got = null, at = -1;
    for (let f = 0; f < 8; f++) {
      const src = getFrame(f);
      const r = rec.recognize(src, t);
      t += 200;
      if (r && !got) { got = r.id; at = f + 1; }
    }
    return { got, at };
  };
  for (const ex of o.exhibits) {
    for (let s = 0; s < seqs; s++) {
      const mode = MODES[s % MODES.length];
      const { canvas } = makeShot(ex.image, R, { W: 640, H: 480, mode, level: 'normal', room: o.roomNoArt });
      const r = runSeq(() => { jitterInto(frame, canvas, R); return frame; });
      seqPos.push({ truth: ex.id, src: 'shot', mode, ...r });
      await tick();
    }
    const room = o.roomsWithArt.find((x) => x.id === ex.id)?.room;
    for (let s = 0; s < seqs; s++) {
      if (!room) break;
      const t0 = R.range(0, 100);
      const r = runSeq((f) => room.update(0, t0 + f * 0.2).canvas);
      seqPos.push({ truth: ex.id, src: 'demo-room', ...r });
      await tick();
    }
  }
  for (let s = 0; s < seqs; s++) {
    const t0 = R.range(0, 100);
    seqNeg.push({ src: 'room-no-art', ...runSeq((f) => o.roomNoArt.update(0, t0 + f * 0.2).canvas) });
    await tick();
    const n = o.negatives[Math.floor((s * o.negatives.length) / seqs) % o.negatives.length]; // 均匀覆盖同风格和无关两类
    const { canvas } = makeShot(n.image, R, { W: 640, H: 480, mode: MODES[s % MODES.length], level: 'normal', room: o.roomNoArt });
    seqNeg.push({ src: n.id, hard: n.hard, ...runSeq(() => { jitterInto(frame, canvas, R); return frame; }) });
    await tick();
  }
  rec.reset();
  o.onProgress?.(1);

  // ------------------------------------------------------------ 汇总
  const cfg = rec.config;
  const rate = (arr, f) => (arr.length ? r3(arr.filter(f).length / arr.length) : NaN);
  const byLevel = {};
  for (const level of levels) {
    const a = pos.filter((p) => p.level === level);
    byLevel[level] = { n: a.length, top1: rate(a, (p) => p.pred === p.truth), recognized: rate(a, (p) => p.accepted && p.pred === p.truth), wrong: rate(a, (p) => p.accepted && p.pred !== p.truth) };
  }
  const byMode = {};
  for (const mode of MODES) {
    const a = pos.filter((p) => p.mode === mode);
    byMode[mode] = { n: a.length, recognized: rate(a, (p) => p.accepted && p.pred === p.truth) };
  }
  const byExhibit = {};
  for (const ex of o.exhibits) {
    const a = pos.filter((p) => p.truth === ex.id);
    byExhibit[ex.id] = { n: a.length, top1: rate(a, (p) => p.pred === p.truth), recognized: rate(a, (p) => p.accepted && p.pred === p.truth) };
  }
  const negByKind = {};
  for (const kind of ['room', 'random', 'photo', 'hard']) {
    const a = neg.filter((p) => p.kind === kind);
    negByKind[kind] = { n: a.length, falseAccept: rate(a, (p) => p.accepted), maxScore: r3(Math.max(...a.map((p) => p.score))), p95: r3(quantile(a.map((p) => p.score), 0.95)) };
  }
  const negBySrc = {};
  for (const n of o.negatives) {
    const a = neg.filter((p) => p.src === n.id);
    negBySrc[n.id] = { falseAccept: rate(a, (p) => p.accepted), maxScore: r3(Math.max(...a.map((p) => p.score))), as: [...new Set(a.filter((p) => p.accepted).map((p) => p.pred))] };
  }
  const allMs = [...pos, ...neg].map((p) => p.ms);
  const seqSummary = {
    shot: { n: seqPos.filter((s) => s.src === 'shot').length, recognized: rate(seqPos.filter((s) => s.src === 'shot'), (s) => s.got === s.truth), wrong: rate(seqPos.filter((s) => s.src === 'shot'), (s) => s.got && s.got !== s.truth), meanFrames: r3(mean(seqPos.filter((s) => s.src === 'shot' && s.got === s.truth).map((s) => s.at))) },
    demoRoom: { n: seqPos.filter((s) => s.src === 'demo-room').length, recognized: rate(seqPos.filter((s) => s.src === 'demo-room'), (s) => s.got === s.truth), meanFrames: r3(mean(seqPos.filter((s) => s.src === 'demo-room' && s.got === s.truth).map((s) => s.at))) },
    negRoom: { n: seqNeg.filter((s) => s.src === 'room-no-art').length, falseAlarm: rate(seqNeg.filter((s) => s.src === 'room-no-art'), (s) => !!s.got) },
    negPhoto: { n: seqNeg.filter((s) => s.src !== 'room-no-art' && !s.hard).length, falseAlarm: rate(seqNeg.filter((s) => s.src !== 'room-no-art' && !s.hard), (s) => !!s.got) },
    negHard: { n: seqNeg.filter((s) => s.hard).length, falseAlarm: rate(seqNeg.filter((s) => s.hard), (s) => !!s.got) },
  };

  // 阈值扫描：在「无关负样本（展厅/随机/照片）单帧零误报」的前提下，找识别率最高的组合
  const easyNeg = neg.filter((p) => p.kind !== 'hard');
  const hardNeg = neg.filter((p) => p.kind === 'hard');
  const sweep = [];
  for (let T = 0.3; T <= 0.951; T += 0.01) {
    for (const M of [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12]) {
      const ok = (p) => p.score >= T && p.margin >= M;
      sweep.push({
        T: r3(T), M,
        tpr: rate(pos, (p) => ok(p) && p.pred === p.truth),
        tprNormal: rate(pos.filter((p) => p.level !== 'hard'), (p) => ok(p) && p.pred === p.truth),
        wrong: rate(pos, (p) => ok(p) && p.pred !== p.truth),
        fpr: rate(easyNeg, ok),
        fprHard: rate(hardNeg, ok),
      });
    }
  }
  const safe = sweep.filter((s) => s.fpr === 0 && s.wrong <= 0.005).sort((a, b) => b.tpr - a.tpr || a.fprHard - b.fprHard);
  const posScores = pos.filter((p) => p.pred === p.truth).map((p) => p.score);

  return {
    config: { THRESHOLD: cfg.THRESHOLD, MARGIN: cfg.MARGIN, CONFIRM_FRAMES: cfg.CONFIRM_FRAMES, CENTER_CROPS: cfg.CENTER_CROPS, FULL_FRAME: cfg.FULL_FRAME, BACKGROUND: cfg.BACKGROUND, BG_MARGIN: cfg.BG_MARGIN },
    singleFrame: {
      n: pos.length,
      top1: rate(pos, (p) => p.pred === p.truth),
      recognized: rate(pos, (p) => p.accepted && p.pred === p.truth),
      wrong: rate(pos, (p) => p.accepted && p.pred !== p.truth),
      byLevel, byMode, byExhibit,
    },
    negatives: { n: neg.length, falseAccept: rate(neg, (p) => p.accepted), byKind: negByKind, bySource: negBySrc },
    sequences: seqSummary,
    timing: { matchMeanMs: r3(mean(allMs)), matchP95Ms: r3(quantile(allMs, 0.95)), embedsPerMatch: cfg.CENTER_CROPS.length + (cfg.FULL_FRAME ? 1 : 0) },
    scores: {
      positiveCorrect: { p05: r3(quantile(posScores, 0.05)), p25: r3(quantile(posScores, 0.25)), median: r3(quantile(posScores, 0.5)) },
      negEasy: { median: r3(quantile(easyNeg.map((p) => p.score), 0.5)), p95: r3(quantile(easyNeg.map((p) => p.score), 0.95)), max: r3(Math.max(...easyNeg.map((p) => p.score))) },
      negHard: { median: r3(quantile(hardNeg.map((p) => p.score), 0.5)), p95: r3(quantile(hardNeg.map((p) => p.score), 0.95)), max: r3(Math.max(...hardNeg.map((p) => p.score))) },
    },
    suggestion: safe.slice(0, 6),
    raw: { pos, neg, seqPos, seqNeg },
  };
}
