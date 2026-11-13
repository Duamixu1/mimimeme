// 朝鲜：卞相璧《猫雀图》（묘작도，18 世纪，绢本设色）
// 深秋两班宅院：院子中间一棵枝干虬曲的老树，枝头一群麻雀；石砌院墙带瓦顶、韩屋木廊和糊纸门、酱缸台、落叶、薄雾。
// 画风：绢本淡彩——低饱和、大量留白（雾和绢色背景），柔和的细墨线（带雾的描边）。
import * as THREE from 'three';
import { toon, paperTexture, disposeTree } from '../core/style.js';
import {
  rng, noise2, mat4, Batch, paintVertices, inkTree, canvas, gnarledTube, smooth,
} from './_shared-east.js';

const SILK = '#e6dac0';
const INKC = '#4b4036';
const C = {
  ground: '#d8cbab', bark: '#ffffff', hollow: '#4a3e33',
  stone: '#b4ab98', tile: '#6b6c6c', tileDark: '#575958', ridge: '#4f5150',
  wood: '#9a7a56', woodDark: '#7a5c3e', maru: '#b39670', plaster: '#ddd2bb', paper: '#f1ead8',
  jar: '#4a3022', jarLid: '#3b281c', platform: '#a59d8b',
  leaves: ['#b5823f', '#a4683a', '#c49a52', '#8f6b3c', '#b9a05a', '#9c5a35', '#c7a76a'],
  grass: ['#c9c8ad', '#d6cfb0', '#bfc2a6', '#d9cfae'],
};
const TREE_BASE = new THREE.Vector3(-1.3, 0, 0.1);

export function buildWorld({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const R = rng(1763);
  const group = new THREE.Group();
  group.name = 'world:joseon';
  const updates = [];

  // ---------- 天：绢色，带一点旧绢的斑驳 ----------
  const sky = new THREE.Mesh(new THREE.SphereGeometry(38, 32, 16), new THREE.MeshBasicMaterial({ map: silkSkyTexture(), side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.renderOrder = -10;
  sky.userData.noInk = true;
  group.add(sky);

  // ---------- 灯光（2 盏）：柔和、低反差 ----------
  const hemi = new THREE.HemisphereLight('#fff6e6', '#cdbf9f', 2.35);
  const sun = new THREE.DirectionalLight('#fff0d8', 1.05);
  sun.position.set(-6, 10, 8);
  group.add(hemi, sun);

  // ---------- 地面 ----------
  const groundTex = paperTexture({ base: '#ffffff', grain: 22, size: 256 });
  groundTex.repeat.set(18, 18);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(31, 48), toon(C.ground, { map: groundTex }));
  ground.rotation.x = -Math.PI / 2;
  ground.userData.noInk = true;
  group.add(ground);

  // 树下的淡墨晕染（原作地面上一团团灰绿的草色）
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(10, 7), new THREE.MeshBasicMaterial({ map: groundWashTexture(), transparent: true, depthWrite: false, color: '#ffffff' }));
  wash.rotation.x = -Math.PI / 2;
  wash.position.set(TREE_BASE.x + 1.4, 0.006, TREE_BASE.z + 0.6);
  wash.userData.noInk = true;
  wash.renderOrder = 1;
  group.add(wash);

  // ---------- 远山（淡墨），从院墙上方露出来 ----------
  group.add(buildMountains());

  // ---------- 老树 ----------
  const tree = buildTree(R, low);
  group.add(tree.group);
  updates.push(tree.update);

  // ---------- 麻雀 ----------
  const flock = buildTreeSparrows(tree.perches, low ? 7 : 14, R);
  group.add(flock.group);
  inkTree(flock.group, { thickness: 0.003, color: INKC, fog: true });
  updates.push(flock.update);

  // ---------- 韩屋、院墙、酱缸台 ----------
  const yard = buildYard(R, low);
  group.add(yard.group);
  inkTree(yard.group, { thickness: 0.022, color: INKC, fog: true });

  // ---------- 落叶、草 ----------
  const ground2 = buildGroundCover(R, low);
  group.add(ground2.group);

  // ---------- 薄雾 ----------
  const mist = buildMist();
  group.add(mist.group);
  updates.push(mist.update);

  const trunkSpot = tree.trunkSpot;
  const spawn = {
    position: new THREE.Vector3(1.7, 1.6, 6.3),
    target: new THREE.Vector3(0.5, 2.75, 0),
  };
  const catSpots = [
    { id: 'trunk', label: '树干上', position: trunkSpot.clone(), state: 'look' },
    { id: 'under-tree', label: '树下', position: new THREE.Vector3(0.35, 0, 1.3), state: 'sit' },
    { id: 'maru', label: '木廊', position: yard.maruSpot.clone(), state: 'sleep' },
    { id: 'jars', label: '酱缸上', position: yard.jarSpot.clone(), state: 'perch' },
  ];
  const sparrowCenter = tree.perches.reduce((a, p) => a.add(p.pos), new THREE.Vector3()).divideScalar(Math.max(1, tree.perches.length));
  const hotspots = [
    { id: 'tree', label: '老树', position: new THREE.Vector3(-0.9, 3.0, 0.35) },
    { id: 'sparrows', label: '枝头的麻雀', position: sparrowCenter.add(new THREE.Vector3(0, 0.4, 0)) },
    { id: 'cat', label: '爬树的猫', position: trunkSpot.clone().add(new THREE.Vector3(0, 0.5, 0.15)) },
    { id: 'maru', label: '木廊', position: yard.maruSpot.clone().add(new THREE.Vector3(0, 0.6, 0)) },
  ];


  return {
    group,
    background: new THREE.Color(SILK),
    fog: new THREE.Fog(SILK, 7, 36),
    spawn,
    catSpots,
    hotspots,
    update(dt, t) { for (const u of updates) u(dt, t); },
    dispose() { disposeTree(group); group.removeFromParent(); },
  };
}

// =====================================================================
// 老树：粗干上有墨色树洞，向右上伸出一根大枝，枝头细梢上停着麻雀
// =====================================================================
function buildTree(R, low) {
  const g = new THREE.Group();
  g.name = 'joseon.old-tree';
  g.userData.slot = 'joseon.old-tree';
  const b = new Batch();
  const twigB = new Batch();
  const perches = [];
  const B = TREE_BASE;
  const V = (x, y, z) => new THREE.Vector3(B.x + x, y, B.z + z);

  const trunk = gnarledTube(
    [V(0, -0.3, 0), V(0.08, 0.6, -0.02), V(0.32, 1.6, -0.08), V(0.42, 2.6, -0.1), V(0.5, 3.5, -0.15), V(0.38, 4.4, -0.2), V(0.1, 5.3, -0.25), V(-0.08, 6.1, -0.3)],
    [0.56, 0.46, 0.4, 0.36, 0.32, 0.25, 0.17, 0.09], { radial: 16, segments: 40, bumps: 0.22, seed: 3, flare: 0.7 });
  b.add(trunk.geometry, '#ffffff');
  const limbs = [
    { pts: [V(0.5, 3.75, -0.1), V(1.2, 4.3, -0.05), V(2.0, 4.75, -0.3), V(2.9, 5.15, -0.25), V(3.8, 5.45, -0.45), V(4.5, 5.9, -0.4)], r: [0.24, 0.16, 0.12, 0.085, 0.055, 0.025], subs: 6 },
    { pts: [V(0.45, 3.05, 0.05), V(1.0, 3.3, 0.25), V(1.55, 3.42, 0.4)], r: [0.2, 0.15, 0.11], subs: 0, broken: true },
    { pts: [V(0.2, 4.95, -0.15), V(-0.5, 5.55, -0.05), V(-1.1, 6.3, 0.05), V(-1.4, 7.0, 0.1)], r: [0.14, 0.1, 0.06, 0.03], subs: 3 },
    { pts: [V(0.25, 5.05, -0.25), V(0.9, 5.9, -0.7), V(1.6, 6.6, -0.9), V(2.0, 7.2, -1.0)], r: [0.13, 0.09, 0.05, 0.025], subs: 4 },
    { pts: [V(0.45, 4.3, 0.05), V(1.0, 4.85, 0.6), V(1.7, 5.25, 0.95), V(2.3, 5.4, 1.1)], r: [0.1, 0.07, 0.045, 0.02], subs: 4 },
    { pts: [V(0.05, 5.8, -0.25), V(-0.2, 6.6, -0.4), V(0.1, 7.4, -0.5)], r: [0.07, 0.04, 0.018], subs: 2 },
  ];
  const tmp = new THREE.Vector3(), tan = new THREE.Vector3();
  const addPerch = (p, r) => {
    const pos = p.clone(); pos.y += r * 0.9;
    if (pos.y < 3.6) return;
    if (perches.some(q => q.pos.distanceTo(pos) < 0.32)) return;
    perches.push({ pos, taken: false });
  };
  let seed = 10;
  for (const L of limbs) {
    const tube = gnarledTube(L.pts, L.r, { radial: L.r[0] > 0.12 ? 10 : 7, segments: 18, bumps: 0.16, seed: seed++ });
    b.add(tube.geometry, '#ffffff');
    if (L.broken) { // 折断的枝头：深色断面
      const end = tube.curve.getPointAt(1), d = tube.curve.getTangentAt(1);
      const m = new THREE.Matrix4().compose(end, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d), new THREE.Vector3(1, 1, 1));
      b.add(new THREE.CylinderGeometry(0.1, 0.11, 0.03, 9), C.hollow, m);
    }
    for (let k = 0; k <= 8; k++) { const t = 0.3 + k * 0.08; if (t > 0.98) break; tube.curve.getPointAt(t, tmp); addPerch(tmp, L.r[Math.min(L.r.length - 1, Math.floor(t * (L.r.length - 1)))] * 0.9); }
    // 分枝 → 细梢
    for (let i = 0; i < L.subs; i++) {
      const t = 0.3 + (i + R() * 0.6) / L.subs * 0.65;
      tube.curve.getPointAt(Math.min(0.97, t), tmp); tube.curve.getTangentAt(Math.min(0.97, t), tan);
      const side = new THREE.Vector3(R() - 0.5, 0, R() - 0.5).normalize();
      const dir = tan.clone().multiplyScalar(0.5).add(side.multiplyScalar(0.6)).add(new THREE.Vector3(0, 0.55 + R() * 0.4, 0)).normalize();
      const len = 0.9 + R() * 0.9;
      const pts = [tmp.clone()];
      let p = tmp.clone(), d = dir.clone();
      for (let k = 0; k < 4; k++) { // 之字形
        d.add(new THREE.Vector3((R() - 0.5) * 0.9, (R() - 0.3) * 0.5, (R() - 0.5) * 0.9)).normalize();
        p = p.clone().addScaledVector(d, len / 4); pts.push(p);
      }
      const r0 = Math.min(0.045, L.r[Math.min(L.r.length - 1, Math.floor(t * (L.r.length - 1)))] * 0.6);
      const sub = gnarledTube(pts, [r0, r0 * 0.7, r0 * 0.45, r0 * 0.3, 0.006], { radial: 5, segments: 8, bumps: 0.1, seed: seed++ });
      twigB.add(sub.geometry, '#ffffff');
      for (const tt of [0.45, 0.75]) { sub.curve.getPointAt(tt, tmp); addPerch(tmp, r0 * 0.5); }
      // 细梢
      for (let j = 0; j < 3; j++) {
        const tt = 0.4 + j * 0.25;
        const q0 = sub.curve.getPointAt(Math.min(1, tt));
        const dd = new THREE.Vector3((R() - 0.5) * 1.2, 0.5 + R() * 0.6, (R() - 0.5) * 1.2).normalize();
        const l2 = 0.25 + R() * 0.35;
        const q1 = q0.clone().addScaledVector(dd, l2 * 0.5).add(new THREE.Vector3((R() - 0.5) * 0.08, 0, (R() - 0.5) * 0.08));
        const q2 = q0.clone().addScaledVector(dd, l2);
        twigB.add(gnarledTube([q0, q1, q2], [0.009, 0.006, 0.003], { radial: 4, segments: 3, bumps: 0 }).geometry, '#ffffff');
        g.userData.tips = g.userData.tips || [];
        g.userData.tips.push(q2);
      }
    }
  }
  // 树洞、树瘤（画里树干上的墨色斑块）：贴在树干朝观众偏左的一侧，形状不规则
  const hollowAt = (h, ang, size, stretch) => {
    let best = 0, bd = 1e9;
    for (let i = 0; i <= 80; i++) { trunk.curve.getPointAt(i / 80, tmp); const d = Math.abs(tmp.y - h); if (d < bd) { bd = d; best = i / 80; } }
    const c = trunk.curve.getPointAt(best);
    const fr = best * 7, k = Math.min(6, Math.floor(fr));
    const rad = [0.56, 0.46, 0.4, 0.36, 0.32, 0.25, 0.17, 0.09][k];
    const dir = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang));
    const p = c.clone().addScaledVector(dir, rad * 0.93);
    const yaw = Math.atan2(dir.x, dir.z);
    for (let j = 0; j < 3; j++) {
      const off = new THREE.Vector3((R() - 0.5) * size * 0.8, (R() - 0.5) * size * stretch * 0.9, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      b.add(new THREE.SphereGeometry(1, 9, 7), C.hollow, mat4([p.x + off.x, p.y + off.y, p.z + off.z], [R() * 0.3, yaw, R() * 0.6], [size * (0.5 + R() * 0.4), size * stretch * (0.5 + R() * 0.4), 0.05]));
    }
  };
  hollowAt(0.35, -0.9, 0.34, 1.4);
  hollowAt(2.05, -0.55, 0.22, 1.8);
  hollowAt(3.3, -1.1, 0.18, 1.3);
  hollowAt(1.3, 0.5, 0.1, 1.2);
  const barkMat = toon('#cbbda7', { map: barkTexture(), vertexColors: true });
  const trunkMesh = b.mesh(barkMat, 'trunk');
  const twigMesh = twigB.mesh(toon('#8b7b67', { vertexColors: true }), 'twigs');
  g.add(trunkMesh, twigMesh);
  inkTree(trunkMesh, { thickness: 0.03, color: INKC, fog: true });
  inkTree(twigMesh, { thickness: 0.006, color: INKC, fog: true });

  // 树上残留的叶子
  const tips = g.userData.tips || [];
  delete g.userData.tips;
  const leafGeo = leafGeometry(0.1);
  const nLeaves = Math.min(tips.length * 3, low ? 60 : 160);
  const leaves = new THREE.InstancedMesh(leafGeo, toon('#ffffff', { side: THREE.DoubleSide }), nLeaves);
  leaves.name = 'tree-leaves';
  leaves.userData.noInk = true;
  const col = new THREE.Color();
  for (let i = 0; i < nLeaves; i++) {
    const tp = tips[i % tips.length];
    leaves.setMatrixAt(i, mat4([tp.x + (R() - 0.5) * 0.25, tp.y - R() * 0.15, tp.z + (R() - 0.5) * 0.25], [R() * 6, R() * 6, R() * 6], 0.8 + R() * 0.6));
    leaves.setColorAt(i, col.set(C.leaves[Math.floor(R() * C.leaves.length)]));
  }
  g.add(leaves);

  // 飘落的叶子（循环）
  const nFall = low ? 6 : 14;
  const fall = new THREE.InstancedMesh(leafGeo, toon('#ffffff', { side: THREE.DoubleSide }), nFall);
  fall.name = 'falling-leaves';
  fall.userData.noInk = true;
  fall.frustumCulled = false;
  fall.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const fl = [];
  for (let i = 0; i < nFall; i++) {
    const tp = tips[Math.floor(R() * tips.length)] || V(1, 5, 0);
    fl.push({ start: tp.clone(), p: tp.clone(), t0: R() * 12, dur: 7 + R() * 5, ph: R() * 6.28, sw: 0.4 + R() * 0.5, drift: new THREE.Vector3((R() - 0.3) * 0.25, 0, (R() - 0.2) * 0.3) });
    fall.setColorAt(i, col.set(C.leaves[Math.floor(R() * C.leaves.length)]));
  }
  g.add(fall);

  // 猫爬树的点位：树干 1.5 m 高、朝观众一侧的表面
  const trunkSpot = (() => {
    let best = 0, bd = 1e9;
    for (let i = 0; i <= 100; i++) { trunk.curve.getPointAt(i / 100, tmp); const d = Math.abs(tmp.y - 1.5); if (d < bd) { bd = d; best = i / 100; } }
    const c = trunk.curve.getPointAt(best);
    const toView = new THREE.Vector3(1.7 - c.x, 0, 6.3 - c.z).normalize();
    return c.addScaledVector(toView, 0.4);
  })();

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(1, 1, 1);
  const update = (dt, t) => {
    for (let i = 0; i < nFall; i++) {
      const f = fl[i];
      const k = ((t + f.t0) % f.dur) / f.dur;
      const y = f.start.y * (1 - k) + 0.01;
      f.p.set(
        f.start.x + Math.sin(t * 1.3 + f.ph) * f.sw + f.drift.x * k * 10,
        Math.max(0.01, y),
        f.start.z + Math.cos(t * 1.1 + f.ph) * f.sw * 0.6 + f.drift.z * k * 10);
      e.set(Math.sin(t * 2.2 + f.ph) * 1.2, t * 0.8 + f.ph, Math.cos(t * 1.7 + f.ph) * 0.9);
      q.setFromEuler(e);
      const sc = (k < 0.05 ? k / 0.05 : 1) * (k > 0.95 ? (1 - k) / 0.05 : 1);
      s.setScalar(sc);
      m.compose(f.p, q, s);
      fall.setMatrixAt(i, m);
    }
    fall.instanceMatrix.needsUpdate = true;
  };
  return { group: g, perches, trunkSpot, update };
}

function leafGeometry(size) {
  const s = new THREE.Shape();
  s.moveTo(0, -size * 0.5);
  s.quadraticCurveTo(size * 0.42, -size * 0.15, 0, size * 0.5);
  s.quadraticCurveTo(-size * 0.42, -size * 0.15, 0, -size * 0.5);
  const g = new THREE.ShapeGeometry(s, 4);
  g.rotateX(-Math.PI / 2);
  return g;
}

// =====================================================================
// 麻雀：身体（含头、喙、尾）一层实例，左右翅各一层实例
// =====================================================================
const SPARROW_SHOULDER = new THREE.Vector3(0.026, 0.078, 0.018);
function sparrowGeometries() {
  const bodyB = new Batch();
  const body = new THREE.SphereGeometry(1, 12, 9);
  body.scale(0.045, 0.04, 0.066);
  paintVertices(body, (x, y, z) => {
    if (y < -0.012) return new THREE.Color('#e7dece');
    const streak = Math.sin(z * 260 + x * 90) > 0.35;
    return new THREE.Color(streak ? '#5c4330' : '#8f6d4b');
  });
  bodyB.add(body, null, mat4([0, 0.055, 0], [-0.15, 0, 0]));
  const head = new THREE.SphereGeometry(0.034, 12, 9);
  paintVertices(head, (x, y, z) => {
    if (y > 0.016 || (z < -0.012 && y > 0.0)) return new THREE.Color('#7a4a2b');      // 栗色头顶
    if (z > 0.02 && y < -0.004 && Math.abs(x) < 0.016) return new THREE.Color('#29231f'); // 黑喉
    if (Math.abs(x) > 0.024 && y > -0.012 && y < 0.004 && z < 0.008 && z > -0.012) return new THREE.Color('#2b2520'); // 脸颊黑斑
    return new THREE.Color('#f2ece0');
  });
  bodyB.add(head, null, mat4([0, 0.1, 0.05]));
  bodyB.add(new THREE.ConeGeometry(0.009, 0.022, 6), '#3b322b', mat4([0, 0.097, 0.088], [Math.PI / 2, 0, 0]));
  bodyB.add(new THREE.BoxGeometry(0.036, 0.008, 0.05), '#5c4532', mat4([0, 0.064, -0.08], [-0.3, 0, 0]));
  for (const x of [-0.012, 0.012]) bodyB.add(new THREE.BoxGeometry(0.005, 0.03, 0.005), '#7b6a5a', mat4([x, 0.012, 0.006]));
  // 翅：在 XZ 平面上，翼展朝 +x，翼弦朝 -z；肩在原点
  const ws = new THREE.Shape();
  ws.moveTo(0, 0.01); ws.quadraticCurveTo(0.055, 0.018, 0.1, -0.025); ws.lineTo(0.092, -0.04);
  ws.quadraticCurveTo(0.06, -0.045, 0.035, -0.055); ws.lineTo(0, -0.045); ws.closePath();
  const wing = new THREE.ShapeGeometry(ws, 6);
  wing.rotateX(Math.PI / 2); // shape 的 y → -z
  paintVertices(wing, (x, y, z) => new THREE.Color(x > 0.07 ? '#3f2f24' : (z > -0.012 && z < -0.004 && x < 0.06 ? '#e6dcc8' : (Math.sin(x * 140) > 0.3 ? '#5a4231' : '#86654a'))));
  const wb = new Batch();
  wb.add(wing, null);
  return { body: bodyB.geometry(), wing: wb.geometry() };
}

// 负责把 (位置, 朝向, 张翅程度, 扇翅相位) 写进三层实例矩阵
function sparrowRenderer(n, scale, name) {
  const geos = sparrowGeometries();
  const mat = toon('#ffffff', { vertexColors: true });
  const wingMat = toon('#ffffff', { vertexColors: true, side: THREE.DoubleSide });
  const body = new THREE.InstancedMesh(geos.body, mat, n);
  const wl = new THREE.InstancedMesh(geos.wing, wingMat, n);
  const wr = new THREE.InstancedMesh(geos.wing, wingMat, n);
  for (const m of [body, wl, wr]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
  body.name = name + '-body'; wl.name = name + '-wingL'; wr.name = name + '-wingR';
  wl.userData.noInk = wr.userData.noInk = true;
  const group = new THREE.Group();
  group.add(body, wl, wr);
  const M = new THREE.Matrix4(), W = new THREE.Matrix4(), L = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), S = new THREE.Vector3();
  const qFold = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 1.35, -0.55, 'YZX'));
  const qOpen = new THREE.Quaternion(), qW = new THREE.Quaternion(), eW = new THREE.Euler();
  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1);
  const shR = new THREE.Matrix4(), shL = new THREE.Matrix4();
  function set(i, pos, yaw, pitch, open, flap, vis = 1) {
    e.set(pitch, yaw, 0, 'YXZ'); q.setFromEuler(e);
    S.setScalar(scale * vis);
    M.compose(pos, q, S);
    body.setMatrixAt(i, M);
    qOpen.setFromEuler(eW.set(0, 0.1, flap));
    qW.copy(qFold).slerp(qOpen, open);
    shR.makeRotationFromQuaternion(qW).setPosition(SPARROW_SHOULDER.x, SPARROW_SHOULDER.y, SPARROW_SHOULDER.z);
    W.multiplyMatrices(M, shR);
    wr.setMatrixAt(i, W);
    // 左翅 = 右翅关于 YZ 平面的镜像
    shL.copy(mirror).multiply(shR);
    L.multiplyMatrices(M, shL);
    wl.setMatrixAt(i, L);
  }
  function hide(i) { M.makeScale(0, 0, 0); body.setMatrixAt(i, M); wl.setMatrixAt(i, M); wr.setMatrixAt(i, M); }
  function commit() { body.instanceMatrix.needsUpdate = wl.instanceMatrix.needsUpdate = wr.instanceMatrix.needsUpdate = true; }
  for (let i = 0; i < n; i++) hide(i);
  return { group, set, hide, commit, body };
}

// 树上的麻雀：停、跳、扑翅，偶尔飞起绕树一圈再落回
function buildTreeSparrows(perches, n, R) {
  n = Math.min(n, perches.length);
  const rend = sparrowRenderer(n, 2.0, 'sparrows');
  rend.group.name = 'joseon.sparrows';
  rend.group.userData.slot = 'joseon.sparrow';
  const center = perches.reduce((a, p) => a.add(p.pos), new THREE.Vector3()).divideScalar(Math.max(1, perches.length));
  // 均匀挑停栖点
  const order = perches.map((p, i) => i).sort(() => R() - 0.5);
  const birds = [];
  for (let i = 0; i < n; i++) {
    const pi = order[i];
    perches[pi].taken = true;
    birds.push({ mode: 'perch', perch: pi, pos: perches[pi].pos.clone(), yaw: R() * 6.28, yawT: R() * 6.28, timer: 1 + R() * 4, pitch: 0, open: 0, flapPh: R() * 6, peck: 0 });
  }
  let flying = 0;
  const freePerchNear = (from, maxD) => {
    const c = [];
    perches.forEach((p, i) => { if (!p.taken && (maxD == null || p.pos.distanceTo(from) < maxD)) c.push(i); });
    return c.length ? c[Math.floor(R() * c.length)] : -1;
  };
  const prev = new THREE.Vector3(), cur = new THREE.Vector3(), vel = new THREE.Vector3();
  const circle = (b, ang, out) => out.set(center.x + Math.cos(ang) * b.rad, center.y + 0.6 + Math.sin(ang * 2) * 0.35, center.z + Math.sin(ang) * b.rad * 0.8);
  function flyPos(b, k, out) {
    // 0–0.15 起飞汇入圆，0.15–0.82 绕圈，0.82–1 落到新的停栖点
    const a0 = b.a0, a1 = b.a0 + b.sweep;
    if (k < 0.15) { const u = smooth(k / 0.15); circle(b, a0, out); out.lerpVectors(b.from, out, u); out.y += Math.sin(u * Math.PI) * 0.3; }
    else if (k < 0.82) circle(b, a0 + (a1 - a0) * (k - 0.15) / 0.67, out);
    else { const u = smooth((k - 0.82) / 0.18); circle(b, a1, out); out.lerp(perches[b.perch].pos, u); out.y += Math.sin(u * Math.PI) * 0.25; }
    return out;
  }
  const update = (dt, t) => {
    for (let i = 0; i < n; i++) {
      const b = birds[i];
      b.timer -= dt;
      if (b.mode === 'perch') {
        b.pos.copy(perches[b.perch].pos);
        if (Math.random() < dt * 0.8) b.yawT = b.yaw + (Math.random() - 0.5) * 2.2;
        b.yaw += (b.yawT - b.yaw) * Math.min(1, dt * 6);
        b.peck = Math.max(0, b.peck - dt);
        b.pitch = b.peck > 0 ? Math.sin((b.peck / 0.35) * Math.PI) * 0.6 : 0;
        b.open = Math.max(0, b.open - dt * 4);
        if (b.flick > 0) { b.flick -= dt; b.open = 0.6; }
        if (b.timer <= 0) {
          const r = Math.random();
          if (r < 0.45) { // 跳到近处的枝上
            const np = freePerchNear(b.pos, 0.9);
            if (np >= 0) { perches[b.perch].taken = false; perches[np].taken = true; b.from = b.pos.clone(); b.perch = np; b.mode = 'hop'; b.hopT = 0; }
            else b.peck = 0.35;
          } else if (r < 0.62) b.flick = 0.3;
          else if (r < 0.82) b.peck = 0.35;
          else if (flying < 3) { // 飞起绕一圈
            const np = freePerchNear(b.pos, null);
            if (np >= 0) {
              perches[b.perch].taken = false; perches[np].taken = true;
              b.from = b.pos.clone(); b.perch = np; b.mode = 'fly'; b.flyT = 0; b.flyDur = 5 + Math.random() * 3;
              b.rad = 2.6 + Math.random() * 1.6; b.a0 = Math.atan2(b.pos.z - center.z, b.pos.x - center.x); b.sweep = Math.PI * 2 * (0.9 + Math.random() * 0.5);
              flying++;
            }
          }
          b.timer = 1.2 + Math.random() * 3.5;
        }
        rend.set(i, b.pos, b.yaw, b.pitch, b.open, 0.4);
      } else if (b.mode === 'hop') {
        b.hopT += dt / 0.32;
        const k = Math.min(1, b.hopT);
        cur.lerpVectors(b.from, perches[b.perch].pos, k); cur.y += Math.sin(k * Math.PI) * 0.15;
        const dx = perches[b.perch].pos.x - b.from.x, dz = perches[b.perch].pos.z - b.from.z;
        if (Math.hypot(dx, dz) > 0.02) b.yaw = Math.atan2(dx, dz);
        b.pos.copy(cur);
        rend.set(i, cur, b.yaw, -0.2, 0.7, Math.sin(t * 50) * 0.9);
        if (k >= 1) { b.mode = 'perch'; b.yawT = b.yaw; }
      } else if (b.mode === 'fly') {
        b.flyT += dt / b.flyDur;
        const k = Math.min(1, b.flyT);
        flyPos(b, Math.max(0, k - 0.01), prev); flyPos(b, k, cur);
        vel.subVectors(cur, prev);
        if (vel.lengthSq() > 1e-8) { b.yaw = Math.atan2(vel.x, vel.z); b.pitch = -Math.atan2(vel.y, Math.hypot(vel.x, vel.z)) * 0.7; }
        b.pos.copy(cur);
        const glide = Math.sin(t * 1.7 + i) > 0.6 && k > 0.2 && k < 0.8;
        rend.set(i, cur, b.yaw, b.pitch, 1, glide ? 0.15 : Math.sin(t * 38 + i) * 1.0 + 0.1);
        if (k >= 1) { b.mode = 'perch'; b.timer = 1 + Math.random() * 3; b.yawT = b.yaw; flying--; }
      }
    }
    rend.commit();
  };
  update(0, 0);
  return { group: rend.group, update };
}

// =====================================================================
// 院子：韩屋（木廊、糊纸门、瓦顶）、石砌院墙带瓦顶、酱缸台
// =====================================================================
function buildYard(R, low) {
  const g = new THREE.Group();
  g.name = 'joseon.yard';
  const tiles = []; // 所有筒瓦（实例）：[matrix]
  const tileGeo = new THREE.CylinderGeometry(0.085, 0.085, 1, 6, 1, true, -Math.PI / 2, Math.PI);
  tileGeo.rotateX(Math.PI / 2); // 轴沿 z，半圆朝上

  // ---------- 韩屋 ----------
  const hanok = new THREE.Group();
  hanok.name = 'joseon.hanok';
  hanok.userData.slot = 'joseon.hanok';
  const hb = new Batch();
  const HX = 7.6, HZ = -9.6, HL = 10.4, HD = 4.6; // 中心、长、进深
  const x0 = HX - HL / 2, x1 = HX + HL / 2, zf = HZ + HD / 2, zb = HZ - HD / 2;
  hb.add(new THREE.BoxGeometry(HL + 0.8, 0.45, HD + 0.9), C.stone, mat4([HX, 0.225, HZ]));       // 基坛
  hb.add(new THREE.BoxGeometry(1.2, 0.22, 0.35), '#a39a88', mat4([HX - 1.8, 0.11, zf + 0.62]));  // 踏石
  // 木廊（마루）
  const maruY = 0.78;
  hb.add(new THREE.BoxGeometry(HL - 0.2, 0.12, 1.7), C.maru, mat4([HX, maruY - 0.06, zf - 0.85]));
  // 柱子
  const cols = [];
  for (let i = 0; i <= 4; i++) cols.push(x0 + 0.2 + i * (HL - 0.4) / 4);
  for (const x of cols) {
    hb.add(new THREE.CylinderGeometry(0.12, 0.13, 2.75, 10), C.wood, mat4([x, 0.45 + 1.375, zf - 0.1]));
    hb.add(new THREE.CylinderGeometry(0.12, 0.13, 2.75, 10), C.wood, mat4([x, 0.45 + 1.375, zb + 0.1]));
    hb.add(new THREE.CylinderGeometry(0.2, 0.22, 0.12, 8), '#9c9484', mat4([x, 0.5, zf - 0.1])); // 柱础
  }
  // 梁
  hb.add(new THREE.BoxGeometry(HL, 0.26, 0.24), C.woodDark, mat4([HX, 3.2, zf - 0.1]));
  hb.add(new THREE.BoxGeometry(HL, 0.26, 0.24), C.woodDark, mat4([HX, 3.2, zb + 0.1]));
  for (const x of cols) hb.add(new THREE.BoxGeometry(0.2, 0.22, HD), C.woodDark, mat4([x, 3.32, HZ]));
  // 两端的墙（土墙）和后墙
  hb.add(new THREE.BoxGeometry(0.2, 2.5, HD - 0.3), C.plaster, mat4([x0 + 0.2, 0.45 + 1.25, HZ]));
  hb.add(new THREE.BoxGeometry(0.2, 2.5, HD - 0.3), C.plaster, mat4([x1 - 0.2, 0.45 + 1.25, HZ]));
  hb.add(new THREE.BoxGeometry(HL - 0.4, 2.5, 0.18), C.plaster, mat4([HX, 0.45 + 1.25, zb + 0.12]));
  const hanokMesh = hb.mesh(toon('#ffffff', { vertexColors: true }), 'hanok');
  hanok.add(hanokMesh);
  // 糊纸门（창호지）：木廊后面，左右两间；中间一间是大厅（敞开，深色）
  const doorMat = toon('#ffffff', { map: doorTexture() });
  const doorZ = zf - 1.72;
  const bays = cols.length - 1;
  for (let i = 0; i < bays; i++) {
    const cx = (cols[i] + cols[i + 1]) / 2, w = cols[i + 1] - cols[i] - 0.24;
    const open = i === 1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.2), open ? toon('#5d4a38') : doorMat);
    mesh.position.set(cx, maruY + 1.1, doorZ);
    mesh.userData.noInk = true;
    hanok.add(mesh);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(HL - 0.4, 0.1, 0.12), toon(C.woodDark));
  lintel.position.set(HX, maruY + 2.25, doorZ + 0.02);
  hanok.add(lintel);
  // 瓦顶
  const roof = curvedRoof({ cx: HX, cz: HZ, L: HL + 2.6, D: HD + 2.6, ridgeL: HL - 2.4, eaveY: 3.35, ridgeY: 5.6, upturn: 0.6, sag: 0.38 });
  const roofMesh = new THREE.Mesh(roof.geometry, toon(C.tile, { side: THREE.DoubleSide }));
  roofMesh.name = 'hanok-roof';
  hanok.add(roofMesh);
  // 屋顶上的筒瓦：前后两坡，每列从檐口到屋脊
  for (const side of [1, -1]) {
    const cols2 = Math.round((HL + 2.6) / 0.27);
    for (let i = 0; i <= cols2; i++) {
      const u = i / cols2;
      const segs = 7;
      for (let k = 0; k < segs; k++) {
        const a = roof.slope(side, u, k / segs), b = roof.slope(side, u, (k + 1) / segs);
        tiles.push(tileMatrix(a, b, roof.normal(side, u, (k + 0.5) / segs)));
      }
    }
  }
  // 屋脊和两端翘起的脊头
  const rb = new Batch();
  rb.add(new THREE.BoxGeometry(HL - 2.4 + 0.3, 0.32, 0.36), C.ridge, mat4([HX, 5.62, HZ]));
  rb.add(new THREE.BoxGeometry(HL - 2.4 + 0.3, 0.1, 0.46), '#e8e2d4', mat4([HX, 5.46, HZ]));
  for (const sx of [-1, 1]) rb.add(new THREE.BoxGeometry(0.5, 0.28, 0.34), C.ridge, mat4([HX + sx * (HL - 2.4) / 2 + sx * 0.25, 5.74, HZ], [0, 0, -sx * 0.45]));
  hanok.add(rb.mesh(toon('#ffffff', { vertexColors: true }), 'ridge'));
  g.add(hanok);

  // ---------- 石砌院墙（담장）+ 瓦顶 ----------
  const wallTex = stoneWallTexture();
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  const wb = new Batch();
  const capB = new Batch();
  const WALL_H = 1.9;
  const walls = [
    [[-15, -15.5], [15, -15.5]],
    [[-10.5, -15.5], [-10.5, 9]],
    [[15, -15.5], [15, 2]],
  ];
  for (const [[ax, az], [bx, bz]] of walls) {
    const len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
    const box = new THREE.BoxGeometry(0.45, WALL_H, len);
    const uv = box.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 2.5, uv.getY(i) * WALL_H / 2.5);
    wb.add(box, '#ffffff', mat4([(ax + bx) / 2, WALL_H / 2, (az + bz) / 2], [0, yaw, 0]));
    // 墙帽：小两坡瓦顶
    const cap = new THREE.BoxGeometry(0.8, 0.12, len + 0.3);
    capB.add(cap, C.tileDark, mat4([(ax + bx) / 2, WALL_H + 0.06, (az + bz) / 2], [0, yaw, 0]));
    capB.add(new THREE.BoxGeometry(0.22, 0.2, len + 0.3), C.ridge, mat4([(ax + bx) / 2, WALL_H + 0.3, (az + bz) / 2], [0, yaw, 0]));
    const dir = new THREE.Vector3(bx - ax, 0, bz - az).normalize(), nrm = new THREE.Vector3(dir.z, 0, -dir.x);
    const n = Math.round(len / 0.27);
    for (let i = 0; i <= n; i++) {
      const p = new THREE.Vector3(ax, 0, az).addScaledVector(dir, i * len / n);
      for (const s of [1, -1]) {
        const top = p.clone().add(new THREE.Vector3(0, WALL_H + 0.36, 0)).addScaledVector(nrm, s * 0.04);
        const bot = p.clone().add(new THREE.Vector3(0, WALL_H + 0.08, 0)).addScaledVector(nrm, s * 0.45);
        const up = new THREE.Vector3(0, 1, 0).addScaledVector(nrm, s * 0.9).normalize();
        tiles.push(tileMatrix(bot, top, up));
      }
    }
  }
  const wallMesh = wb.mesh(toon('#ffffff', { map: wallTex, vertexColors: true }), 'walls');
  wallMesh.name = 'joseon.wall';
  wallMesh.userData.slot = 'joseon.wall';
  g.add(wallMesh);
  g.add(capB.mesh(toon('#ffffff', { vertexColors: true }), 'wall-caps'));

  const tileMesh = new THREE.InstancedMesh(tileGeo, toon(C.tileDark, { side: THREE.DoubleSide }), tiles.length);
  tileMesh.name = 'roof-tiles';
  tiles.forEach((m, i) => tileMesh.setMatrixAt(i, m));
  tileMesh.computeBoundingSphere();
  g.add(tileMesh);
  inkTree(tileMesh, { thickness: 0.012, color: INKC, fog: true });

  // ---------- 酱缸台（장독대）----------
  const jars = new THREE.Group();
  jars.name = 'joseon.onggi';
  jars.userData.slot = 'joseon.onggi';
  const JX = -6.2, JZ = -6.4, JW = 4.0, JD = 2.5, JH = 0.4;
  const platGeo = new THREE.BoxGeometry(JW, JH, JD);
  { const uv = platGeo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * JW / 2.5, uv.getY(i) * 0.5); }
  const plat = new THREE.Mesh(platGeo, toon('#d8d0c0', { map: wallTex }));
  plat.position.set(JX, JH / 2, JZ);
  jars.add(plat);
  const jarGeo = new THREE.LatheGeometry([[0, 0], [0.2, 0.0], [0.3, 0.12], [0.4, 0.38], [0.42, 0.5], [0.38, 0.66], [0.27, 0.78], [0.22, 0.8], [0.22, 0.84], [0, 0.84]].map(([r, y]) => new THREE.Vector2(r, y)), 18);
  const lidGeo = new THREE.LatheGeometry([[0, 0.12], [0.12, 0.1], [0.25, 0.04], [0.27, 0.0], [0, 0.0]].map(([r, y]) => new THREE.Vector2(r, y)), 16);
  const jarPos = [];
  const rows = [[-0.78, 4, 1.0], [0.08, 4, 0.78], [0.82, 5, 0.58]];
  for (const [dz, k, s] of rows) for (let i = 0; i < k; i++) jarPos.push([JX - JW / 2 + 0.55 + i * (JW - 1.1) / (k - 1) + (R() - 0.5) * 0.08, JZ + dz, s * (0.94 + R() * 0.08)]);
  const jarMesh = new THREE.InstancedMesh(jarGeo, toon(C.jar), jarPos.length);
  const lidMesh = new THREE.InstancedMesh(lidGeo, toon(C.jarLid), jarPos.length);
  jarMesh.name = 'onggi'; lidMesh.name = 'onggi-lids';
  jarPos.forEach(([x, z, s], i) => {
    jarMesh.setMatrixAt(i, mat4([x, JH, z], [0, R() * 6, 0], s));
    lidMesh.setMatrixAt(i, mat4([x, JH + 0.84 * s, z], [0, 0, 0], s));
  });
  jarMesh.computeBoundingSphere(); lidMesh.computeBoundingSphere();
  jars.add(jarMesh, lidMesh);
  g.add(jars);
  const big = jarPos[1];
  const jarSpot = new THREE.Vector3(big[0], JH + 0.96 * big[2], big[1]);

  // 院子一角的石灯/踏石
  const sb = new Batch();
  for (let i = 0; i < 6; i++) sb.add(new THREE.CylinderGeometry(0.28 + R() * 0.08, 0.32, 0.08, 9), '#b9b1a0', mat4([2.2 + i * 0.75, 0.04, -5.6 + i * 0.35 + (R() - 0.5) * 0.2], [0, R(), 0], [1, 1, 0.75]));
  g.add(sb.mesh(toon('#ffffff', { vertexColors: true }), 'stepping-stones'));

  return { group: g, maruSpot: new THREE.Vector3(HX - 3.4, maruY, zf - 0.7), jarSpot };
}

// 两坡带翘角的瓦顶曲面（前后坡 + 两端的庑殿三角坡），屋檐中间下凹、四角上翘
function curvedRoof({ cx, cz, L, D, ridgeL, eaveY, ridgeY, upturn, sag }) {
  const up = (u) => upturn * Math.pow(Math.abs(2 * u - 1), 3);
  // side=+1 前坡（+z），-1 后坡；u 沿长度 0..1，v 从檐口 0 到屋脊 1
  const slope = (side, u, v, out = new THREE.Vector3()) => {
    const ex = cx - L / 2 + L * u, ez = cz + side * D / 2, ey = eaveY + up(u);
    const rx = cx - ridgeL / 2 + ridgeL * u, rz = cz, ry = ridgeY;
    out.set(ex + (rx - ex) * v, ey + (ry - ey) * v - sag * Math.sin(Math.PI * v) * (1 - 0.5 * Math.abs(2 * u - 1)), ez + (rz - ez) * v);
    return out;
  };
  // 两端的三角坡：s 沿檐口 0..1（从前到后），v 到脊端
  const hip = (end, s, v, out = new THREE.Vector3()) => {
    const ex = cx + end * L / 2, ez = cz + D / 2 - D * s, ey = eaveY + up(s);
    const rx = cx + end * ridgeL / 2, rz = cz, ry = ridgeY;
    out.set(ex + (rx - ex) * v, ey + (ry - ey) * v - sag * 0.7 * Math.sin(Math.PI * v), ez + (rz - ez) * v);
    return out;
  };
  const pos = [];
  const grid = (fn, nu, nv) => {
    const P = [];
    for (let i = 0; i <= nu; i++) { P.push([]); for (let j = 0; j <= nv; j++) P[i].push(fn(i / nu, j / nv)); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const a = P[i][j], b = P[i + 1][j], c = P[i + 1][j + 1], d = P[i][j + 1];
      pos.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...a.toArray(), ...c.toArray(), ...d.toArray());
    }
  };
  grid((u, v) => slope(1, u, v), 24, 8);
  grid((u, v) => slope(-1, 1 - u, v), 24, 8);
  grid((s, v) => hip(1, s, v), 8, 6);
  grid((s, v) => hip(-1, 1 - s, v), 8, 6);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  // 让法线朝外（朝上）
  const n = geo.attributes.normal; let sy = 0; for (let i = 0; i < n.count; i++) sy += n.getY(i);
  if (sy < 0) { for (let i = 0; i < pos.length; i += 9) { for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; } } geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals(); }
  const normal = (side, u, v) => {
    const a = slope(side, u, v), du = slope(side, Math.min(1, u + 0.01), v).sub(a), dv = slope(side, u, Math.min(1, v + 0.01)).sub(a);
    const nn = new THREE.Vector3().crossVectors(du, dv).normalize();
    if (nn.y < 0) nn.negate();
    return nn;
  };
  return { geometry: geo, slope, normal };
}
function tileMatrix(a, b, up) {
  const z = new THREE.Vector3().subVectors(b, a); const len = z.length(); z.divideScalar(len);
  const x = new THREE.Vector3().crossVectors(up, z).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  m.scale(new THREE.Vector3(1, 1, len * 1.04));
  m.setPosition(a.clone().lerp(b, 0.5).addScaledVector(y, 0.02));
  return m;
}

// =====================================================================
// 地面：落叶、草丛
// =====================================================================
function buildGroundCover(R, low) {
  const g = new THREE.Group();
  g.name = 'joseon.ground-cover';
  const col = new THREE.Color();
  // 落叶：树下最密，往外越来越稀
  const n = low ? 140 : 380;
  const leaves = new THREE.InstancedMesh(leafGeometry(0.075), toon('#ffffff', { side: THREE.DoubleSide }), n);
  leaves.name = 'fallen-leaves';
  leaves.userData.noInk = true;
  for (let i = 0; i < n; i++) {
    const r = Math.pow(R(), 0.7) * 7.5, a = R() * Math.PI * 2;
    let x = TREE_BASE.x + 1.2 + Math.cos(a) * r, z = TREE_BASE.z + Math.sin(a) * r * 0.8;
    if (R() < 0.25) { x = -9 + R() * 23; z = -15 + R() * 3.5; } // 墙根下积的叶子
    leaves.setMatrixAt(i, mat4([x, 0.012 + R() * 0.01, z], [(R() - 0.5) * 0.4, R() * 6.28, (R() - 0.5) * 0.4], 0.8 + R() * 0.7));
    leaves.setColorAt(i, col.set(C.leaves[Math.floor(R() * C.leaves.length)]).multiplyScalar(0.92 + R() * 0.12));
  }
  g.add(leaves);
  // 草丛：交叉的两片草叶贴图
  const grassTex = canvas(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const r = rng(77);
    c.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const x = w / 2 + (r() - 0.5) * w * 0.7, top = h * (0.15 + r() * 0.5), bend = (r() - 0.5) * 40;
      c.strokeStyle = r() < 0.5 ? 'rgba(150,156,124,0.85)' : 'rgba(186,182,148,0.85)';
      c.lineWidth = 2 + r() * 2;
      c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + bend * 0.3, (h + top) / 2, x + bend, top); c.stroke();
    }
  });
  const gb = new Batch();
  const quad = new THREE.PlaneGeometry(0.5, 0.32); quad.translate(0, 0.16, 0);
  gb.add(quad, '#ffffff'); gb.add(quad.clone().rotateY(Math.PI / 2), '#ffffff');
  const tuftGeo = gb.geometry();
  const nt = low ? 60 : 170;
  const tufts = new THREE.InstancedMesh(tuftGeo, toon('#ffffff', { map: grassTex, alphaTest: 0.4, side: THREE.DoubleSide }), nt);
  tufts.name = 'grass';
  tufts.userData.noInk = true;
  for (let i = 0; i < nt; i++) {
    let x, z;
    const k = R();
    if (k < 0.45) { const a = R() * 6.28, r = 0.6 + R() * 2.6; x = TREE_BASE.x + Math.cos(a) * r + 0.4; z = TREE_BASE.z + Math.sin(a) * r * 0.6 + 0.2; }
    else if (k < 0.7) { x = -10 + R() * 0.8; z = -15 + R() * 24; }
    else if (k < 0.85) { x = -14 + R() * 28; z = -15.1 + R() * 0.8; }
    else { x = -8 + R() * 14; z = -4 + R() * 6.5; }
    const s = 0.45 + R() * 0.6;
    tufts.setMatrixAt(i, mat4([x, 0, z], [0, R() * 6, 0], [s, s * (0.7 + R() * 0.6), s]));
    tufts.setColorAt(i, col.set(C.grass[Math.floor(R() * C.grass.length)]));
  }
  g.add(tufts);
  return { group: g };
}

// 薄雾：几片很淡的雾带贴着墙根和屋前，缓慢漂移
function buildMist() {
  const g = new THREE.Group();
  g.name = 'joseon.mist';
  const tex = canvas(256, 128, (c, w, h) => {
    const grd = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    grd.addColorStop(0, 'rgba(246,240,226,0.9)'); grd.addColorStop(0.5, 'rgba(246,240,226,0.45)'); grd.addColorStop(1, 'rgba(246,240,226,0)');
    c.fillStyle = grd; c.save(); c.scale(1, 0.5); c.fillRect(0, 0, w, h * 2); c.restore();
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55, fog: false });
  const bands = [[-4, 0.9, -13.8, 18, 3.2], [8, 1.6, -14.2, 16, 3.6], [-8, 0.7, -10.5, 9, 2.2], [12, 2.8, -12.6, 10, 2.6]];
  const meshes = bands.map(([x, y, z, w, h]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    m.userData.noInk = true;
    m.userData.base = x;
    m.renderOrder = 2;
    m.onBeforeRender = (r, sc, cam) => { m.quaternion.copy(cam.quaternion); };
    g.add(m);
    return m;
  });
  return { group: g, update(dt, t) { meshes.forEach((m, i) => { m.position.x = m.userData.base + Math.sin(t * 0.05 + i * 1.7) * 1.5; }); } };
}

// 远山：淡墨层叠的山影，围在院墙外
function buildMountains() {
  const tex = canvas(4096, 512, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const r = rng(1750);
    const ridge = (base, amp, freq, color, alpha) => {
      const pts = [];
      for (let x = 0; x <= w; x += 8) {
        const n = noise2(x * freq, base) * 0.7 + noise2(x * freq * 3.1, base + 5) * 0.3;
        pts.push([x, h * base - n * amp]);
      }
      const grd = c.createLinearGradient(0, h * base - amp, 0, h * base + h * 0.25);
      grd.addColorStop(0, color.replace('A', alpha)); grd.addColorStop(1, color.replace('A', 0));
      c.fillStyle = grd;
      c.beginPath(); c.moveTo(0, h); pts.forEach(([x, y]) => c.lineTo(x, y)); c.lineTo(w, h); c.closePath(); c.fill();
      c.strokeStyle = color.replace('A', alpha * 0.9); c.lineWidth = 2;
      c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      // 皴笔：几道短短的淡墨
      c.strokeStyle = color.replace('A', alpha * 0.5); c.lineWidth = 1.5;
      for (let i = 0; i < 160; i++) { const p = pts[Math.floor(r() * pts.length)]; c.beginPath(); c.moveTo(p[0], p[1] + 4); c.lineTo(p[0] + (r() - 0.5) * 14, p[1] + 14 + r() * 26); c.stroke(); }
    };
    ridge(0.55, h * 0.4, 0.0016, 'rgba(150,152,140,A)', 0.55);
    ridge(0.7, h * 0.3, 0.0028, 'rgba(120,124,112,A)', 0.6);
    ridge(0.86, h * 0.22, 0.005, 'rgba(105,108,96,A)', 0.55);
  });
  tex.wrapS = THREE.RepeatWrapping;
  const geo = new THREE.CylinderGeometry(33, 33, 14, 96, 1, true, Math.PI * 0.35, Math.PI * 1.3);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false }));
  m.position.y = 5.5;
  m.renderOrder = -5;
  m.name = 'mountains';
  m.userData.noInk = true;
  return m;
}

// ---------------- 贴图 ----------------
function groundWashTexture() {
  return canvas(512, 384, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const r = rng(8);
    for (let i = 0; i < 90; i++) {
      const a = r() * 6.28, d = Math.pow(r(), 0.8) * 0.48;
      const x = w / 2 + Math.cos(a) * d * w, y = h / 2 + Math.sin(a) * d * h, rr = 10 + r() * 34;
      const g2 = c.createRadialGradient(x, y, 0, x, y, rr);
      const tone = r() < 0.5 ? '120,128,104' : '138,134,110';
      g2.addColorStop(0, `rgba(${tone},${0.18 + r() * 0.16})`); g2.addColorStop(1, `rgba(${tone},0)`);
      c.fillStyle = g2; c.beginPath(); c.ellipse(x, y, rr * 1.4, rr * 0.8, r() * 3, 0, 6.3); c.fill();
    }
  });
}
function silkSkyTexture() {
  return canvas(1024, 512, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#d9cbaa'); grd.addColorStop(0.42, '#e6dabe'); grd.addColorStop(0.5, '#ece2c9'); grd.addColorStop(1, '#ddd0b2');
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
    const r = rng(5);
    // 旧绢的水渍和斑驳
    for (let i = 0; i < 70; i++) {
      const x = r() * w, y = r() * h, rr = 20 + r() * 90;
      const g2 = c.createRadialGradient(x, y, 0, x, y, rr);
      g2.addColorStop(0, `rgba(170,145,100,${0.04 + r() * 0.05})`); g2.addColorStop(1, 'rgba(170,145,100,0)');
      c.fillStyle = g2; c.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    c.strokeStyle = 'rgba(150,130,95,0.035)';
    for (let y = 0; y < h; y += 2) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + (r() - 0.5) * 2); c.stroke(); }
  });
}
function barkTexture() {
  const t = canvas(256, 512, (c, w, h) => {
    c.fillStyle = '#b3a58f'; c.fillRect(0, 0, w, h);
    const r = rng(31);
    for (let i = 0; i < 380; i++) { // 竖向皴纹
      const x = r() * w, y = r() * h, len = 30 + r() * 120;
      c.strokeStyle = r() < 0.6 ? `rgba(62,50,40,${0.3 + r() * 0.4})` : `rgba(215,205,185,${0.25 + r() * 0.25})`;
      c.lineWidth = 1.5 + r() * 4;
      c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + (r() - 0.5) * 12, y + len * 0.3, x + (r() - 0.5) * 12, y + len * 0.6, x + (r() - 0.5) * 8, y + len); c.stroke();
    }
    for (let i = 0; i < 24; i++) { // 墨点、苔斑
      const x = r() * w, y = r() * h, rr = 4 + r() * 16;
      c.fillStyle = r() < 0.6 ? `rgba(55,45,36,${0.35 + r() * 0.3})` : 'rgba(140,145,115,0.35)';
      c.beginPath(); c.ellipse(x, y, rr * 0.6, rr, 0, 0, 6.3); c.fill();
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 0.6);
  return t;
}
function stoneWallTexture() {
  return canvas(512, 512, (c, w, h) => {
    c.fillStyle = '#d3c8b0'; c.fillRect(0, 0, w, h);
    const r = rng(12);
    const tones = ['#a39b8a', '#b1a690', '#968f80', '#bdb29a', '#a89a80'];
    let y = 8;
    while (y < h) {
      const rowH = 38 + r() * 26;
      let x = -r() * 30;
      while (x < w) {
        const sw = 50 + r() * 60;
        c.fillStyle = tones[Math.floor(r() * tones.length)];
        c.strokeStyle = 'rgba(80,72,60,0.55)'; c.lineWidth = 2;
        c.beginPath(); c.ellipse(x + sw / 2, y + rowH / 2, sw / 2 - 4, rowH / 2 - 3, (r() - 0.5) * 0.2, 0, Math.PI * 2); c.fill(); c.stroke();
        x += sw + 2;
      }
      y += rowH + 2;
    }
  });
}
function doorTexture() {
  return canvas(256, 512, (c, w, h) => {
    c.fillStyle = '#efe6d0'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#7b5c40'; c.lineWidth = 3;
    // 两扇门，每扇是细格子（띠살문）
    for (const x0 of [0, w / 2]) {
      c.lineWidth = 8; c.strokeRect(x0 + 4, 4, w / 2 - 8, h - 8);
      c.lineWidth = 2.5;
      for (let x = x0 + 18; x < x0 + w / 2 - 10; x += 14) { c.beginPath(); c.moveTo(x, 8); c.lineTo(x, h - 8); c.stroke(); }
      for (const yy of [0.12, 0.13, 0.14, 0.5, 0.51, 0.52, 0.86, 0.87, 0.88]) { c.beginPath(); c.moveTo(x0 + 8, h * yy); c.lineTo(x0 + w / 2 - 8, h * yy); c.stroke(); }
    }
  });
}

// =====================================================================
// 放出来：一群麻雀从画里飞出来，在空中盘旋，可以停到某个点上；几片树叶飘落
// props.perchAt(pos)：让麻雀落到 pos 附近（传 null 让停着的麻雀飞走）
// =====================================================================
export function buildReleaseProps() {
  const group = new THREE.Group();
  group.name = 'props:joseon';
  const N = 16;
  const rend = sparrowRenderer(N, 1.0, 'release-sparrows');
  group.add(rend.group);
  inkTree(rend.group, { thickness: 0.004, color: INKC });
  const birds = Array.from({ length: N }, () => ({ mode: 'off' }));
  let next = 0;
  let target = null;
  const FLOOR = 0;

  // 落叶
  const NL = 30;
  const leafMesh = new THREE.InstancedMesh(leafGeometry(0.07), toon('#ffffff', { side: THREE.DoubleSide }), NL);
  leafMesh.frustumCulled = false;
  leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const col = new THREE.Color();
  const lf = Array.from({ length: NL }, (_, i) => { leafMesh.setColorAt(i, col.set(C.leaves[i % C.leaves.length])); return { alive: false }; });
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < NL; i++) leafMesh.setMatrixAt(i, zero);
  group.add(leafMesh);
  let nextLeaf = 0;

  const slotOffset = (k) => { const a = k * 2.39996; const r = k === 0 ? 0 : 0.1 + 0.06 * Math.sqrt(k); return new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r); };
  let slotCounter = 0;
  const assignLanding = (b, delay = 0) => {
    b.mode = 'land'; b.t = -delay; b.from = b.pos.clone();
    b.slot = target.clone().add(slotOffset(slotCounter++ % 12));
    b.dur = 0.9 + Math.random() * 0.5;
  };

  function emit(origin, dir) {
    const d = dir.clone().normalize();
    const center = origin.clone().addScaledVector(d, 1.3).add(new THREE.Vector3(0, 0.45, 0));
    for (let k = 0; k < 9; k++) {
      const b = birds[next]; next = (next + 1) % N;
      Object.assign(b, {
        mode: 'out', t: -k * 0.06, pos: origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.3)),
        vel: d.clone().multiplyScalar(2.2 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 1.2)),
        center: center.clone(), rad: 0.5 + Math.random() * 0.6, w: (1.8 + Math.random() * 0.8) * (Math.random() < 0.8 ? 1 : -1),
        ang: Math.random() * 6.28, bob: Math.random() * 6.28, life: 7 + Math.random() * 3, yaw: 0, pitch: 0, flap: Math.random() * 6, vis: 0,
      });
    }
    for (let k = 0; k < 10; k++) {
      const L = lf[nextLeaf]; nextLeaf = (nextLeaf + 1) % NL;
      Object.assign(L, {
        alive: true, t: 0, life: 6 + Math.random() * 2, landed: false,
        p: origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4)),
        v: d.clone().multiplyScalar(1 + Math.random() * 1.2).add(new THREE.Vector3((Math.random() - 0.5), 0.6 + Math.random() * 0.6, (Math.random() - 0.5))),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), ph: Math.random() * 6.28,
      });
    }
  }

  function perchAt(pos) {
    target = pos ? pos.clone() : null;
    slotCounter = 0;
    birds.forEach((b, i) => {
      if (b.mode === 'off' || b.mode === 'leave') return;
      if (target) assignLanding(b, Math.random() * 0.6);
      else if (b.mode === 'perched' || b.mode === 'land') { b.mode = 'leave'; b.t = 0; b.vel = new THREE.Vector3((Math.random() - 0.5) * 2, 1.6, (Math.random() - 0.5) * 2); }
    });
  }

  const tmp = new THREE.Vector3(), prev = new THREE.Vector3();
  const lm = new THREE.Matrix4(), lq = new THREE.Quaternion(), ls = new THREE.Vector3();
  function update(dt, t) {
    for (let i = 0; i < N; i++) {
      const b = birds[i];
      if (b.mode === 'off') { rend.hide(i); continue; }
      b.t += dt;
      prev.copy(b.pos);
      let open = 1, flap = Math.sin(t * 36 + i) * 1.0 + 0.1;
      if (b.mode === 'out') {
        if (b.t < 0) { rend.hide(i); continue; }
        b.vis = Math.min(1, b.vis + dt * 4);
        b.vel.multiplyScalar(1 - 1.5 * dt);
        b.pos.addScaledVector(b.vel, dt);
        if (b.t > 0.7) { b.mode = 'circle'; b.t = 0; b.ang = Math.atan2(b.pos.z - b.center.z, b.pos.x - b.center.x); b.enter = b.pos.clone(); }
      } else if (b.mode === 'circle') {
        b.ang += b.w * dt;
        tmp.set(b.center.x + Math.cos(b.ang) * b.rad, b.center.y + Math.sin(t * 1.3 + b.bob) * 0.18, b.center.z + Math.sin(b.ang) * b.rad);
        b.pos.lerpVectors(b.enter, tmp, smooth(b.t / 0.8));
        if (Math.sin(t * 2 + i) > 0.7) flap = 0.2; // 偶尔滑翔
        if (target) assignLanding(b, Math.random() * 0.4);
        else if (b.t > b.life) { b.mode = 'leave'; b.t = 0; b.vel = b.pos.clone().sub(b.center).setY(0).normalize().multiplyScalar(2).add(new THREE.Vector3(0, 1.4, 0)); }
      } else if (b.mode === 'land') {
        if (b.t < 0) { b.ang += b.w * dt; b.pos.set(b.center.x + Math.cos(b.ang) * b.rad, b.pos.y, b.center.z + Math.sin(b.ang) * b.rad); b.from.copy(b.pos); }
        else {
          const k = Math.min(1, b.t / b.dur);
          b.pos.lerpVectors(b.from, b.slot, smooth(k)); b.pos.y += Math.sin(k * Math.PI) * 0.25;
          if (k >= 1) { b.mode = 'perched'; b.t = 0; b.hold = 14 + Math.random() * 4; b.timer = 0.5 + Math.random() * 2; b.home = b.slot.clone(); }
        }
      } else if (b.mode === 'perched') {
        open = 0; flap = 0.4;
        b.timer -= dt;
        if (b.hopT != null) {
          b.hopT += dt / 0.28;
          const k = Math.min(1, b.hopT);
          b.pos.lerpVectors(b.hopFrom, b.hopTo, k); b.pos.y += Math.sin(k * Math.PI) * 0.08; open = 0.6; flap = Math.sin(t * 50) * 0.9;
          if (k >= 1) b.hopT = null;
        } else if (b.timer <= 0) {
          const r = Math.random();
          if (r < 0.5) { b.hopFrom = b.pos.clone(); b.hopTo = b.home.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.12, 0, (Math.random() - 0.5) * 0.12)); b.hopT = 0; b.yaw = Math.atan2(b.hopTo.x - b.pos.x, b.hopTo.z - b.pos.z); }
          else b.yaw += (Math.random() - 0.5) * 2;
          b.timer = 0.8 + Math.random() * 2.2;
        }
        if (b.t > b.hold) { b.mode = 'leave'; b.t = 0; b.vel = new THREE.Vector3((Math.random() - 0.5) * 2, 1.6, (Math.random() - 0.5) * 2); }
      } else if (b.mode === 'leave') {
        b.vel.y += 0.4 * dt;
        b.pos.addScaledVector(b.vel, dt);
        b.vis = Math.max(0, 1 - b.t / 2.2);
        if (b.vis <= 0) { b.mode = 'off'; rend.hide(i); continue; }
      }
      if (b.mode !== 'perched') {
        tmp.subVectors(b.pos, prev);
        if (tmp.lengthSq() > 1e-8) { b.yaw = Math.atan2(tmp.x, tmp.z); b.pitch = -Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) * 0.6; }
      } else b.pitch = 0;
      rend.set(i, b.pos, b.yaw, b.pitch, open, flap, b.vis);
    }
    rend.commit();
    for (let i = 0; i < NL; i++) {
      const L = lf[i];
      if (!L.alive) continue;
      L.t += dt;
      if (L.t > L.life) { L.alive = false; leafMesh.setMatrixAt(i, zero); continue; }
      if (!L.landed) {
        L.v.y -= 2.0 * dt; L.v.multiplyScalar(1 - 1.8 * dt);
        L.p.addScaledVector(L.v, dt);
        L.p.x += Math.sin(t * 2.4 + L.ph) * 0.35 * dt; L.p.z += Math.cos(t * 2.1 + L.ph) * 0.35 * dt;
        L.rot.x += dt * 2.5; L.rot.z += dt * 1.8;
        if (L.p.y <= FLOOR + 0.01) { L.p.y = FLOOR + 0.01; L.landed = true; L.rot.x = 0; L.rot.z = 0; }
      }
      lq.setFromEuler(L.rot);
      ls.setScalar((1 - smooth((L.t - L.life + 0.6) / 0.6)) * smooth(L.t / 0.2));
      lm.compose(L.p, lq, ls);
      leafMesh.setMatrixAt(i, lm);
    }
    leafMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    emit,
    perchAt,
    update,
    dispose() { disposeTree(group); group.removeFromParent(); },
  };
}
