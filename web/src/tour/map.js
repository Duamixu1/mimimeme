// 桌上沙盘地图：四座馆的小楼 + 纸质老地图 + 带路的白猫。接口见 docs/跟着咪去看展·网页导览.md「沙盘地图」。
//
// const map = createTableMap({ rooms, quality = 'high', lights = true, catScale = 0.16 })
//   map.group        THREE.Group，沙盘本体，直径约 1.26 m（纸面 1.2 m），底面在 y=0，纸面在 y=map.surfaceY
//   map.buildings    [{ city, roomId, object, model, slot, label, entrance }]
//                    object.userData.slot = 'map.tokyo' 等；model 是 object 下的程序化模型组（换 GLB 时替换它）
//   map.cat          createCat({ style: 'ukiyo-white' })，缩到沙盘比例
//   map.view         { position, target }：俯看整张沙盘的建议机位（group 在原点、未旋转时的世界坐标）
//   map.pick(raycaster, { hover = true }) → roomId | null    默认顺便把悬停设到这栋楼（猫会走过去）
//   map.hover(roomId | null)                                    显式设置悬停
//   await map.focus(roomId, camera, { duration = 1.8 })         镜头推到大门，结束时 resolve(true)
//   map.resume()                                                从展厅回到地图时调用：取消聚焦，猫继续踱步
//   map.update(dt, t, camera?)   传 camera 时墨线随镜头距离变细（推近时不会糊成粗黑边）
//   map.dispose()
import * as THREE from 'three';
import { toon, addInkOutline, disposeTree, INK } from '../core/style.js';
import { createCat } from '../cat/index.js';
import { RADIUS, TOP, SITES, ROUTE, CITY_ORDER, mulberry, onLand } from './map-layout.js';
import { buildMuseum, MAP_INK } from './map-buildings.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paperMapTexture, labelTexture } from './map-paper.js';
import { hasModel, loadMuseumModel, swapModel, MODEL_YAW } from './map-models.js';

const DEFAULT_ROOMS = CITY_ORDER.map(c => ({ id: SITES[c].roomId, city: c, museum: SITES[c].museum }));
const CITY_ALIAS = { tokyo: 'tokyo', seoul: 'seoul', london: 'london', newyork: 'newyork', 'new-york': 'newyork', ny: 'newyork', nyc: 'newyork' };
const ROOM_PREFIX = { tokyo: 'tokyo', seoul: 'seoul', london: 'london', ny: 'newyork' };
// 聚焦时猫坐在门边的位置：相对门洞中心 [横向, 向前]（楼的本地坐标，避开水池和灌木）
const BESIDE = { tokyo: [0.04, 0.024], seoul: [0.046, 0.014], london: [0.046, 0.022], newyork: [0.04, 0.04] };

const LABEL_W = 0.15;   // 标签宽度（米）
const WALK = 0.11;      // 踱步速度 m/s（沙盘比例）
const HURRY = 0.2;      // 带路时的速度
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (x) => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

function cityOf(room) {
  const c = CITY_ALIAS[String(room.city || '').toLowerCase()];
  if (c) return c;
  const p = String(room.id || '').split('-')[0];
  return ROOM_PREFIX[p] || null;
}

export function createTableMap({ rooms = DEFAULT_ROOMS, quality = 'high', lights = true, catScale = 0.16, catStyle = 'ukiyo-white', models = true, modelBase = '/models/', paperBase = '/tour/map-models/paper.png' } = {}) {
  const low = quality === 'low';
  const rnd = mulberry(4021);
  let disposed = false;
  const group = new THREE.Group();
  group.name = 'table-map';
  const surface = new THREE.Group();           // 纸面坐标系：x/z 同 map-layout，y=0 是纸面
  surface.name = 'map-surface';
  surface.position.y = TOP;
  group.add(surface);

  // ---------- 灯光（≤ 2 盏） ----------
  if (lights) {
    const hemi = new THREE.HemisphereLight('#fff6e6', '#9a8466', 1.25);
    const sun = new THREE.DirectionalLight('#fff3dc', 2.0);
    sun.position.set(-0.8, 2.2, 1.4);
    group.add(hemi, sun);
  }

  // ---------- 底座 + 纸面（槽位 map.table） ----------
  const route = sampleRoute();
  const table = new THREE.Group();
  table.name = 'map-table';
  table.userData.slot = 'map.table';
  const prof = [[0, 0], [0.628, 0], [0.632, 0.004], [0.632, 0.02], [0.624, 0.028], [0.612, TOP + 0.004], [0.603, TOP + 0.004], [0.6, TOP - 0.002], [0.0, TOP - 0.002]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const frame = new THREE.Mesh(new THREE.LatheGeometry(prof, low ? 48 : 96), new THREE.MeshLambertMaterial({ map: woodTexture() }));
  frame.name = 'map-frame';
  const paperSize = low ? 1024 : 2048;
  const paperTex = paperMapTexture({ size: paperSize, route: route.pts2d });
  const paper = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, low ? 64 : 128), new THREE.MeshBasicMaterial({ map: paperTex }));   // 纸面不受光：插画按原色显示
  paper.name = 'map-paper';
  paper.rotation.x = -Math.PI / 2;
  paper.position.y = TOP;
  table.add(frame, paper);
  group.add(table);

  // ---------- 四栋楼 ----------
  const roomList = (rooms && rooms.length ? rooms : DEFAULT_ROOMS);
  const buildings = [];
  const rects = [];
  const proxies = [];
  for (const room of roomList) {
    const city = cityOf(room);
    if (!city || !SITES[city] || buildings.some(b => b.city === city)) continue;
    const site = SITES[city];
    const holder = new THREE.Group();
    holder.name = 'building:' + city;
    holder.position.set(site.pos[0], 0, site.pos[1]);
    const museum = buildMuseum(city, { quality });
    holder.add(museum.group);
    holder.userData.slot = site.slot;
    holder.userData.roomId = room.id || site.roomId;
    surface.add(holder);

    // 标签
    const tex = labelTexture(site.city, room.museum || site.museum);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    label.scale.set(LABEL_W, LABEL_W * 200 / 512, 1);
    label.center.set(0.5, 0.02);
    label.position.set(0, museum.height + 0.006, 0);
    label.renderOrder = 10;
    label.userData.noInk = true;
    holder.add(label);

    // 占地矩形（沙盘坐标）
    const [w, d] = museum.size;
    const box = new THREE.Box3().setFromObject(museum.group);
    const rect = { x0: site.pos[0] + box.min.x, x1: site.pos[0] + box.max.x, z0: site.pos[1] + box.min.z, z1: site.pos[1] + box.max.z };
    rects.push(rect);

    // 点选用的隐形盒子（盖住楼和标签）
    const ph = museum.height + 0.07;
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(box.max.x - box.min.x, ph, box.max.z - box.min.z), new THREE.MeshBasicMaterial());
    proxy.position.set((box.min.x + box.max.x) / 2, ph / 2, (box.min.z + box.max.z) / 2);
    proxy.visible = false;
    proxy.userData.roomId = holder.userData.roomId;
    holder.add(proxy);
    proxies.push(proxy);

    buildings.push({
      city, roomId: holder.userData.roomId, object: holder, model: museum.group, slot: site.slot, label, proxy,
      entrance: museum.entrance.clone(), radius: Math.max(w, d) * 0.5,
      materials: Object.values(museum.materials), glow: 0, fitBox: box.clone(), source: 'procedural',
      doorIdx: route.nearest(site.door[0], site.door[1]),
      beside: BESIDE[city] || [0.04, 0.03],
    });
  }
  const byRoom = Object.fromEntries(buildings.map(b => [b.roomId, b]));

  // Tripo 重绘的纸面底图：加载到了就换上（字、爪印、罗盘还是代码画在上面），没有就用程序化底图
  const paperReady = !paperBase ? Promise.resolve() : new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (!disposed) {
        const old = paper.material.map;
        paper.material.map = paperMapTexture({ size: paperSize, route: route.pts2d, base: img });
        old.dispose();
      }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = paperBase;
  });

  // Tripo GLB：public/models/map.<city>.glb 存在就换上，没有就保留程序化模型
  const modelsReady = !models ? Promise.resolve() : Promise.all(buildings.map(async b => {
    const url = `${modelBase}map.${b.city}.glb`;
    if (!(await hasModel(url)) || disposed) return;
    try {
      const m = await loadMuseumModel(url, b.fitBox, { yaw: MODEL_YAW[b.city] || 0, maxTex: low ? 512 : 1024, focusTex: low ? 2048 : 4096 });
      if (disposed) { disposeTree(m.group); return; }
      swapModel(b, m);
    } catch (err) { console.warn('[map] GLB 加载失败，保留程序化模型', url, err); }
  }));
  const ready = Promise.all([paperReady, modelsReady]).then(() => {});

  // 墨线材质（style.js 按「颜色|粗细」缓存，MAP_INK 只有地图在用）
  let inkMat = null;
  group.traverse(o => { if (!inkMat && o.userData.isInk) inkMat = o.material; });

  // ---------- 树（实例化） ----------
  const trees = buildTrees();
  surface.add(trees.group);

  // ---------- 悬停圈 ----------
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), new THREE.MeshBasicMaterial({ color: '#c8442f', transparent: true, opacity: 0, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.0012;
  ring.renderOrder = 2;
  ring.userData.noInk = true;
  surface.add(ring);

  // ---------- 白猫 ----------
  const cat = createCat({ style: catStyle, scale: catScale });
  const N = route.pts.length;
  cat.object.position.copy(route.pts[0]);
  const p1 = route.pts[1];
  cat.object.rotation.y = Math.atan2(p1.x - route.pts[0].x, p1.z - route.pts[0].z);
  surface.add(cat.object);

  const doorAt = new Map(buildings.map(b => [b.doorIdx, b]));
  const nav = { idx: 0, dir: 1, token: 0, mode: 'wander', hoverId: null, focusId: null, watchCam: false };
  const timers = [];
  const wait = (s) => new Promise(r => timers.push({ t: s, r }));

  async function walkIdx(list, speed, tok) {
    // walkTo 每段都会从零加速、临近终点减速；赶路时隔点取样，段长一些才跑得起来
    const stride = speed > 0.3 ? 3 : 1;
    if (stride > 1) list = list.filter((_, k) => k % stride === stride - 1 || k === list.length - 1);
    // 还站在楼的底板上：先跳回纸面
    if (cat.object.position.y > 0.004 && list.length) {
      const ok = await cat.jumpTo(route.pts[list[0]], { height: 0.025, duration: 0.4 });
      if (!ok || tok !== nav.token) return false;
      nav.idx = list.shift();
    }
    for (const i of list) {
      if (tok !== nav.token || disposed) return false;
      const ok = await cat.walkTo(route.pts[i], { speed });
      if (!ok || tok !== nav.token) return false;
      nav.idx = i;
    }
    return true;
  }
  function pathTo(target, commit = true) {
    const fw = (target - nav.idx + N) % N, bw = (nav.idx - target + N) % N;
    const out = [];
    if (fw <= bw) { for (let k = 1; k <= fw; k++) out.push((nav.idx + k) % N); if (commit) nav.dir = 1; }
    else { out.push(nav.idx); for (let k = 1; k <= bw; k++) out.push((nav.idx - k + N) % N); if (commit) nav.dir = -1; }
    if (!out.length) out.push(target);
    return out;
  }
  function pathLength(target) {
    let L = 0, prev = cat.object.position;
    for (const i of pathTo(target, false)) { L += prev.distanceTo(route.pts[i]); prev = route.pts[i]; }
    return L;
  }
  const _v = new THREE.Vector3();
  function viewerPoint(b) {   // 楼前方观众的方向（世界坐标）
    _v.set(b.object.position.x, 0.25, b.object.position.z + 0.6);
    return surface.localToWorld(_v).clone();
  }
  function entranceWorld(b, out = new THREE.Vector3()) { return b.object.localToWorld(out.copy(b.entrance)); }

  async function wander(tok) {
    cat.lookAt(null);
    while (tok === nav.token && !disposed) {
      const next = (nav.idx + nav.dir + N) % N;
      if (!(await walkIdx([next], WALK, tok))) return;
      const b = doorAt.get(nav.idx);
      if ((b && rnd() < 0.8) || rnd() < 0.05) {
        const r = rnd();
        if (b && r < 0.3) { cat.setState('look'); cat.lookAt(entranceWorld(b)); await wait(1.6 + rnd()); cat.lookAt(null); }
        else if (r < 0.65) { cat.setState('sit'); if (b) cat.lookAt(viewerPoint(b)); await wait(2.2 + rnd() * 2.5); cat.lookAt(null); }
        else { cat.setState('groom'); await wait(3 + rnd() * 2); }
        if (tok !== nav.token) return;
        if (b && rnd() < 0.25) nav.dir *= -1;
      }
    }
  }
  function startWander(delay = 0) {
    const tok = ++nav.token;
    nav.mode = 'wander';
    (delay ? wait(delay) : Promise.resolve()).then(() => { if (tok === nav.token) wander(tok); });
  }

  function besidePoints(b) {
    const [sx, sz] = b.beside;
    const P = b.object.position;
    const pts = [[b.entrance.x + sx, b.entrance.z + sz - 0.026], [b.entrance.x + sx, b.entrance.z + sz]];
    // Tripo 模型自带底板：猫要站到底板顶面上
    const y = b.plateY ? b.plateY(pts[1][0], pts[1][1]) : 0;
    return pts.map(([x, z]) => new THREE.Vector3(P.x + x, y, P.z + z));
  }
  async function goToDoor(b, speed, tok, { beside = false, lookAt = null, teleport = false } = {}) {
    if (teleport) {
      // 赶不上镜头：趁镜头还在高处，直接出现在门边（朝外），只走最后一小步
      const [inner] = besidePoints(b);
      cat.setState('idle');
      cat.object.position.copy(inner);
      cat.object.rotation.y = 0;
      nav.idx = b.doorIdx;
    } else if (!(await walkIdx(pathTo(b.doorIdx), speed, tok))) return false;
    if (beside) {
      // 先走到门边略靠里的点，再朝外迈一小步，这样坐下时脸朝镜头；底板高出纸面时跳上去
      const [inner, outer] = besidePoints(b);
      if (!teleport) {
        const ok = inner.y > 0.004
          ? await cat.jumpTo(inner, { height: 0.03 + inner.y, duration: 0.45 })
          : await cat.walkTo(inner, { speed: Math.min(speed, 0.2) });
        if (!ok || tok !== nav.token) return false;
      } else cat.object.position.y = inner.y;
      const ok = await cat.walkTo(outer, { speed: Math.min(speed, 0.2) });
      if (!ok || tok !== nav.token) return false;
    }
    cat.setState('sit');
    cat.lookAt(lookAt || viewerPoint(b));
    return true;
  }

  // 只有悬停或推镜头的那一栋用原图贴图
  function setDetail(roomId) { for (const b of buildings) b.setDetail?.(b.roomId === roomId); }

  function setHover(roomId) {
    roomId = roomId && byRoom[roomId] ? roomId : null;
    if (nav.mode === 'focus' || roomId === nav.hoverId) return;
    nav.hoverId = roomId;
    setDetail(roomId);
    if (roomId) {
      const tok = ++nav.token;
      nav.mode = 'hover';
      goToDoor(byRoom[roomId], WALK * 1.25, tok);
    } else {
      startWander(1.2);
    }
  }

  // ---------- 推镜头 ----------
  let tween = null;
  let lastCamera = null;
  function focus(roomId, camera, { duration = 1.8 } = {}) {
    const b = byRoom[roomId];
    if (!b || !camera) return Promise.resolve(false);
    if (tween) { tween.resolve(false); tween = null; }
    nav.mode = 'focus';
    nav.hoverId = roomId;
    nav.focusId = roomId;
    setDetail(roomId);
    lastCamera = camera;
    if (camera.isPerspectiveCamera && camera.near > 0.005) { camera.near = 0.005; camera.updateProjectionMatrix(); }
    group.updateMatrixWorld(true);
    const tok = ++nav.token;
    nav.watchCam = false;
    // 猫要在镜头到位前后赶到门口：离得远就跑快些
    const L = pathLength(b.doorIdx);
    const speed = clamp(L / (duration * 0.85), HURRY, 0.4);
    goToDoor(b, speed, tok, { beside: true, lookAt: null, teleport: L > 0.4 }).then(ok => { if (ok && tok === nav.token) nav.watchCam = true; });

    const ent = entranceWorld(b);
    const fwd = new THREE.Vector3(0, 0, 1).transformDirection(b.object.matrixWorld);
    const up = new THREE.Vector3(0, 1, 0);
    const p0 = camera.position.clone();
    // 模型底板高出纸面时，镜头也跟着抬高，别被底板侧面挡住
    const plate = b.plateY ? b.plateY(b.entrance.x, b.entrance.z + 0.03) : 0;
    const p1 = ent.clone().addScaledVector(fwd, 0.17).addScaledVector(up, 0.026 + plate * 1.5);
    const c = p1.clone().addScaledVector(fwd, 0.35).addScaledVector(up, 0.08);
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const t0 = p0.clone().addScaledVector(dir, p0.distanceTo(ent));
    const t1 = ent.clone().addScaledVector(up, 0.008 + plate * 0.5);
    return new Promise(resolve => { tween = { t: 0, dur: duration, p0, p1, c, t0, t1, camera, resolve }; });
  }
  function resume() {
    if (tween) { tween.resolve(false); tween = null; }
    nav.focusId = null;
    nav.hoverId = null;
    nav.watchCam = false;
    setDetail(null);
    nav.mode = 'wander';
    startWander(0.4);
  }

  function pick(raycaster, { hover = true } = {}) {
    group.updateMatrixWorld(true);
    const hit = raycaster.intersectObjects(proxies, false)[0];
    const id = hit ? hit.object.userData.roomId : null;
    if (hover) setHover(id);
    return id;
  }

  // ---------- 每帧 ----------
  const _b = new THREE.Vector3(), _w = new THREE.Vector3();
  function update(dt, t, camera) {
    if (disposed) return;
    dt = clamp(dt || 0, 0, 0.1);
    for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const r = timers[i].r; timers.splice(i, 1); r(); } }

    if (tween) {
      tween.t += dt;
      const s = ease(clamp(tween.t / tween.dur, 0, 1));
      const { p0, c, p1, camera: cam } = tween;
      const a = 1 - s;
      cam.position.set(
        a * a * p0.x + 2 * a * s * c.x + s * s * p1.x,
        a * a * p0.y + 2 * a * s * c.y + s * s * p1.y,
        a * a * p0.z + 2 * a * s * c.z + s * s * p1.z);
      cam.lookAt(_w.lerpVectors(tween.t0, tween.t1, s));
      cam.updateMatrixWorld();
      if (tween.t >= tween.dur) { const r = tween.resolve; tween = null; r(true); }
    }

    // 悬停高亮 + 标签
    const focusing = nav.mode === 'focus';
    for (const b of buildings) {
      const want = b.roomId === nav.hoverId ? 1 : 0;
      b.glow += (want - b.glow) * (1 - Math.exp(-dt * 8));
      for (const m of b.materials) {
        if (m.emissive) m.emissive.setRGB(1, 0.72, 0.42).multiplyScalar(0.2 * b.glow);
        else m.color.setRGB(1 + 0.16 * b.glow, 1 + 0.1 * b.glow, 1 + 0.03 * b.glow);   // 不受光材质：提亮一点当高亮
      }
      const k = 1 + 0.18 * b.glow;
      b.label.scale.set(LABEL_W * k, LABEL_W * 200 / 512 * k, 1);
      const op = focusing ? 0 : 1;
      b.label.material.opacity += (op - b.label.material.opacity) * (1 - Math.exp(-dt * 6));
      b.label.visible = b.label.material.opacity > 0.02;
    }
    const hb = nav.hoverId && !focusing ? byRoom[nav.hoverId] : null;
    if (hb) {
      ring.position.x = hb.object.position.x; ring.position.z = hb.object.position.z;
      ring.scale.setScalar(hb.radius * 1.08);
      ring.material.opacity = 0.55 + 0.25 * Math.sin((t || 0) * 4);
    } else ring.material.opacity = Math.max(0, ring.material.opacity - dt * 3);
    ring.visible = ring.material.opacity > 0.01;

    // 墨线随镜头距离变细
    const cam = camera || (tween && tween.camera) || (focusing ? lastCamera : null);
    let k = 1;
    if (cam) {
      let dmin = Infinity;
      cam.getWorldPosition(_w);
      for (const b of buildings) dmin = Math.min(dmin, entranceWorld(b, _b).distanceTo(_w));
      k = clamp(dmin / 0.9, 0.1, 1);
    }
    if (inkMat) inkMat.uniforms.uThickness.value = MAP_INK * k;

    // 聚焦时坐在门边的猫一直看着镜头
    if (nav.watchCam && nav.mode === 'focus' && lastCamera) cat.lookAt(lastCamera.getWorldPosition(_b));
    cat.update(dt, t);
  }

  function dispose() {
    disposed = true;
    nav.token++;
    if (tween) { tween.resolve(false); tween = null; }
    timers.splice(0).forEach(x => x.r());
    if (inkMat) inkMat.uniforms.uThickness.value = MAP_INK;
    cat.dispose();
    buildings.forEach(b => b.disposeTextures?.());
    group.removeFromParent();
    // 描边材质是 style.js 的全局缓存，不释放
    group.traverse(o => { if (o.userData.isInk) { o.material = null; } });
    disposeTree(group);
  }

  // ---------- 内部工具 ----------
  function sampleRoute() {
    const ctrl = ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z));
    const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal');
    const n = ctrl.length;
    const pts = [];
    for (let i = 0; i < n; i++) {
      const len = ctrl[i].distanceTo(ctrl[(i + 1) % n]);
      const k = Math.max(1, Math.round(len / 0.06));
      for (let j = 0; j < k; j++) pts.push(curve.getPoint((i + j / k) / n));
    }
    // 爪印用更密的采样
    const fine = curve.getSpacedPoints(400).slice(0, -1).map(p => [p.x, p.z]);
    return {
      pts, pts2d: fine,
      nearest(x, z) { let bi = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; bi = i; } }); return bi; },
      distTo(x, z) { let bd = Infinity; for (const [px, pz] of fine) bd = Math.min(bd, Math.hypot(px - x, pz - z)); return bd; },
    };
  }

  function buildTrees() {
    const g = new THREE.Group();
    g.name = 'map-trees';
    const spots = { round: [], pine: [] };
    const plan = {
      tokyo: { n: 14, kind: () => 'round', pink: 0.3, back: 0.12 },
      seoul: { n: 12, kind: () => (rnd() < 0.75 ? 'pine' : 'round'), back: 0.1 },
      london: { n: 8, kind: () => 'round', back: 0.08 },
      newyork: { n: 16, kind: () => 'round', back: 0.14 },
    };
    const all = [];
    const free = (x, z) => {
      if (Math.hypot(x, z) > RADIUS - 0.05) return false;
      if (!onLand(x, z)) return false;
      for (const r of rects) if (x > r.x0 - 0.012 && x < r.x1 + 0.012 && z > r.z0 - 0.012 && z < r.z1 + 0.012) return false;
      if (route.distTo(x, z) < 0.035) return false;
      for (const p of all) if (Math.hypot(p[0] - x, p[1] - z) < 0.02) return false;
      if (Math.hypot(x + 0.43, z + 0.33) < 0.08) return false;   // 罗盘
      return true;
    };
    for (const b of buildings) {
      const P = plan[b.city]; if (!P) continue;
      const site = SITES[b.city];
      const r = rects[buildings.indexOf(b)];
      let n = low ? Math.ceil(P.n / 2) : P.n, tries = 0;
      while (n > 0 && tries++ < 400) {
        const x = r.x0 - 0.05 + rnd() * (r.x1 - r.x0 + 0.1);
        const z = r.z0 - P.back + rnd() * (site.pos[1] - r.z0 + P.back + 0.02);
        if (!free(x, z)) continue;
        const kind = P.kind();
        const pink = P.pink && rnd() < P.pink;
        const s = 0.8 + rnd() * 0.5;
        all.push([x, z]);
        spots[kind].push({ x, z, s, color: pink ? '#efc4c4' : kind === 'pine' ? ['#5b7f5a', '#6a8c64'][Math.floor(rnd() * 2)] : ['#8fae72', '#9dbb7e', '#86a56a'][Math.floor(rnd() * 3)] });
        n--;
      }
    }
    // 大陆上零星几棵
    let extra = low ? 6 : 14, tries = 0;
    while (extra > 0 && tries++ < 600) {
      const x = (rnd() - 0.5) * 1.1, z = (rnd() - 0.5) * 1.1;
      if (!free(x, z)) continue;
      all.push([x, z]);
      const kind = rnd() < 0.5 ? 'pine' : 'round';
      spots[kind].push({ x, z, s: 0.7 + rnd() * 0.4, color: kind === 'pine' ? '#6a8c64' : '#9dbb7e' });
      extra--;
    }
    // 模型铺子里那种海绵树：几团鼓包拼的树冠 + 细树干；塔松是三层叠的锥。不描边，和 Tripo 模型一致
    const seg = low ? 0 : 1;
    const blob = (r, x, y, z) => new THREE.IcosahedronGeometry(r, seg).translate(x, y, z);
    const geos = {
      round: mergeGeometries([blob(0.0085, 0, 0.016, 0), blob(0.0065, 0.005, 0.021, 0.002), blob(0.006, -0.004, 0.02, -0.003), blob(0.0055, 0.001, 0.025, 0)].map(g => g.toNonIndexed())),
      pine: mergeGeometries([[0.0085, 0.016, 0.012], [0.007, 0.014, 0.019], [0.005, 0.012, 0.026]].map(([r, h, y]) => new THREE.ConeGeometry(r, h, 7).translate(0, y, 0).toNonIndexed())),
      trunk: new THREE.CylinderGeometry(0.0012, 0.0016, 0.012, 5).translate(0, 0.006, 0),
    };
    const m4 = new THREE.Matrix4(), col = new THREE.Color();
    const trunkSpots = [...spots.round, ...spots.pine];
    for (const kind of ['round', 'pine', 'trunk']) {
      const list = kind === 'trunk' ? trunkSpots : spots[kind]; if (!list.length) continue;
      const mat = new THREE.MeshLambertMaterial({ color: kind === 'trunk' ? '#6b4f3a' : '#ffffff', flatShading: kind !== 'trunk' });
      const mesh = new THREE.InstancedMesh(geos[kind], mat, list.length);
      list.forEach((p, i) => {
        m4.makeRotationY(p.x * 97 % (Math.PI * 2)).scale(new THREE.Vector3(p.s, p.s, p.s)).setPosition(p.x, 0, p.z);
        mesh.setMatrixAt(i, m4);
        if (kind !== 'trunk') mesh.setColorAt(i, col.set(p.color));
      });
      mesh.name = 'trees-' + kind;
      g.add(mesh);
    }
    return { group: g, count: all.length };
  }

  // 建议机位：从观众一侧斜上方俯看
  const view = { position: new THREE.Vector3(0, 1.22, 1.1), target: new THREE.Vector3(0, 0, 0.04) };

  return {
    group, buildings, cat, view,
    surfaceY: TOP,
    ready,   // Promise：GLB 换完（或确认没有）后 resolve
    pick, hover: setHover, focus, resume, update, dispose,
    get hovered() { return nav.hoverId; },
    get focused() { return nav.focusId; },
  };
}

// 沙盘木框的木纹（胡桃木）
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#6e4a33'; g.fillRect(0, 0, c.width, c.height);
  const rnd = mulberry(77);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * c.height, a = 0.05 + rnd() * 0.12;
    g.strokeStyle = rnd() < 0.5 ? `rgba(40,24,14,${a})` : `rgba(150,105,70,${a})`;
    g.lineWidth = 0.5 + rnd() * 2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= c.width; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 2);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
