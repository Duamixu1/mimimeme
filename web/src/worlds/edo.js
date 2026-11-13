// 江户：歌川广重《名所江户百景 · 浅草田甫酉の町詣》（1857）
// 观众站在吉原一间屋子的二楼，面前是格子窗和深窗台，窗外是黄昏的浅草田圃、富士山、去鹫神社赶酉之市的人。
// 画风：浮世绘平涂（toon + 墨线），色彩取自原作。房间地面 y=0，窗外地面在 GY（二楼往下）。
import * as THREE from 'three';
import { toon, inkAll, skyDome, gradientTexture, paperTexture, disposeTree } from '../core/style.js';
import {
  rng, mat4, Batch, paintVertices, inkInstanced, canvas, hipRoofGeometry, gableRoofGeometry, smooth, clamp01,
} from './_shared-east.js';

const GY = -3.2;            // 窗外地面高度（二楼往下）
const WIN = { x0: -1.6, x1: 1.9, y0: 0.72, y1: 2.36, z: -1.62 }; // 窗洞
const SILL = { y: 0.72, zOut: -1.7, zIn: -1.18 };
const ROOM = { x0: -2.4, x1: 2.4, z1: 3.2, h: 2.7 };
// 原作的地平线比视平线低（画家是坐着往外看的）。为了让站着的观众看到同样的构图，
// 天空的地平线、远景环和富士山都放在视线下方约 4° 的地方。
const EYE = 1.6, HORIZON_DEG = 4;
const HORIZON_Y = (r) => EYE - r * Math.tan(HORIZON_DEG * Math.PI / 180);

// 原作取色
const C = {
  salmon: '#e9a08a', salmonDark: '#d0836f', sillTop: '#efab93',
  navy: '#2a314f', tatami: '#7fae7c', heri: '#252a33',
  shoji: '#f3eee2', shojiFrame: '#cdb48e', wood: '#8a5a40', lacquer: '#262229',
  plaster: '#d8c9ab',
  thatch: '#eed58a', thatchDark: '#c7ab5c', houseWall: '#6f5d4c', plasterOut: '#d9d0bd',
  pine: '#3e6848', pine2: '#557c4f', woods: '#5b625b', woods2: '#6c7268',
  paddy: ['#7a7d78', '#858782', '#6f726e', '#8b8a84', '#757873', '#80837c'],
  earth: '#8e8f88', road: '#a29e90',
  fujiBody: '#4f6489', snow: '#f6f3ec',
  kimono: ['#3b4150', '#4a3f38', '#2f3640', '#5b4a3c', '#7a3a2e', '#3f4a44', '#2b2b30', '#61584c', '#6d6558', '#4f5c6c'],
  torii: '#c1412f', lantern: '#ff9d52',
};
const SKY = [ // 0 = 天顶，0.5 = 天空球的赤道（= 画里的地平线，视线下 4°）
  [0.0, '#0a1534'], [0.25, '#0e1d45'], [0.367, '#142757'], [0.40, '#1f3b75'], [0.428, '#3c69a4'],
  [0.444, '#6f9bc8'], [0.458, '#a9c8de'], [0.469, '#dfe6e6'], [0.475, '#f2ebe2'], [0.4806, '#f4d2bf'],
  [0.485, '#ef9a80'], [0.49, '#e2614d'], [0.4956, '#d4473c'], [0.5, '#c9403a'], [0.52, '#9a4540'],
  [0.6, '#6e4a48'], [1.0, '#3a3838'],
];

export function buildWorld({ quality = 'high' } = {}) {
  const low = quality === 'low';
  const R = rng(1857);
  const group = new THREE.Group();
  group.name = 'world:edo';
  const animators = [];

  // ---------------- 天空：顶部深蓝 → 地平线橙红的「ぼかし」 ----------------
  const SKY_R = 38.5;
  const sky = skyDome(SKY, SKY_R);
  sky.material.map.dispose();
  sky.material.map = gradientTexture(SKY, { height: 1024 });
  sky.position.y = HORIZON_Y(SKY_R);
  sky.name = 'sky';
  group.add(sky);
  // 纸纹：用正片叠底盖在天空上，像印在和纸上的「ぼかし」
  const grain = paperTexture({ base: '#f6f2ea', grain: 20, size: 256 });
  grain.repeat.set(14, 7);
  const paper = new THREE.Mesh(new THREE.SphereGeometry(SKY_R - 0.5, 32, 16), new THREE.MeshBasicMaterial({
    map: grain, side: THREE.BackSide, depthWrite: false, fog: false, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
  }));
  paper.position.copy(sky.position);
  paper.renderOrder = -9;
  paper.userData.noInk = true;
  group.add(paper);

  // ---------------- 灯光（3 盏） ----------------
  const amb = new THREE.AmbientLight('#ffeedd', 1.75);
  const sun = new THREE.DirectionalLight('#ffc89c', 1.55);
  sun.position.set(-6, 7, -14);
  sun.target.position.set(0, 0, 0);
  const andonLight = new THREE.PointLight('#ffad5c', 2.2, 5.5, 1.4);
  andonLight.position.set(1.9, 0.62, 2.62);
  group.add(amb, sun, sun.target, andonLight);

  // ---------------- 室内 ----------------
  const room = buildRoom(R);
  group.add(room.group);
  animators.push(room.update);

  // ---------------- 窗台上的熊手发簪和怀纸 ----------------
  const pins = buildSillPins();
  group.add(pins);

  // ---------------- 窗外 ----------------
  const outside = buildOutside(R, low);
  group.add(outside.group);
  animators.push(outside.update);

  const spawn = {
    position: new THREE.Vector3(0.45, EYE, 0.45),
    target: new THREE.Vector3(0.08, 1.08, -1.62),
  };

  const catSpots = [
    { id: 'sill', label: '窗台', position: new THREE.Vector3(-0.3, SILL.y, -1.44), state: 'sit' },
    { id: 'tatami', label: '榻榻米', position: new THREE.Vector3(0.95, 0, 0.9), state: 'sleep' },
    { id: 'pins', label: '发簪旁', position: new THREE.Vector3(-0.82, SILL.y, -1.4), state: 'paw' },
    { id: 'andon', label: '行灯边', position: new THREE.Vector3(1.45, 0, 2.3), state: 'groom' },
  ];
  const hotspots = [
    { id: 'cat', label: '窗边的白猫', position: new THREE.Vector3(-0.3, SILL.y + 0.42, -1.44) },
    { id: 'pins', label: '熊手发簪', position: new THREE.Vector3(-1.22, SILL.y + 0.12, -1.42) },
    { id: 'crowd', label: '去酉之市的人', position: outside.crowdPoint.clone() },
    { id: 'fuji', label: '远处的富士山', position: outside.fujiPeak.clone() },
  ];

  return {
    group,
    background: new THREE.Color('#2a3354'),
    fog: null,
    spawn,
    catSpots,
    hotspots,
    update(dt, t) { for (const a of animators) a(dt, t); },
    dispose() { disposeTree(group); group.removeFromParent(); },
  };
}

// =====================================================================
// 室内：榻榻米、深窗台、格子窗、两侧障子、屏风一角、行灯
// =====================================================================
function buildRoom(R) {
  const g = new THREE.Group();
  g.name = 'edo.room';
  g.userData.slot = 'edo.room';
  const b = new Batch();
  const W = ROOM.x1 - ROOM.x0;

  // 窗台（深出窗）：顶面浅鲑色，前沿稍深
  b.add(new THREE.BoxGeometry(W, 0.1, SILL.zIn - SILL.zOut), C.sillTop, mat4([0, SILL.y - 0.05, (SILL.zIn + SILL.zOut) / 2]));
  b.add(new THREE.BoxGeometry(W, 0.03, 0.04), C.salmonDark, mat4([0, SILL.y - 0.1, SILL.zIn + 0.01]));
  // 踢脚（画里深蓝板下沿的一条鲑色线）
  b.add(new THREE.BoxGeometry(W, 0.045, 0.03), C.salmon, mat4([0, 0.022, SILL.zIn + 0.015]));
  // 格子窗：两层推拉格子，竖棂间距略不等，横档成对
  const zA = WIN.z + 0.02, zB = WIN.z + 0.09;
  const barsA = [-1.6, -1.12, -0.63, -0.1, 0.38];
  const barsB = [0.38, 0.86, 1.4, 1.9];
  for (const x of barsA) b.add(new THREE.BoxGeometry(0.055, WIN.y1 - WIN.y0, 0.05), C.salmon, mat4([x, (WIN.y0 + WIN.y1) / 2, zB]));
  for (const x of barsB) b.add(new THREE.BoxGeometry(0.055, WIN.y1 - WIN.y0, 0.05), C.salmon, mat4([x, (WIN.y0 + WIN.y1) / 2, zA]));
  for (const y of [1.88, 1.94]) b.add(new THREE.BoxGeometry(2.0, 0.024, 0.03), C.salmon, mat4([-0.61, y, zB]));
  for (const y of [1.76, 1.82]) b.add(new THREE.BoxGeometry(1.55, 0.024, 0.03), C.salmon, mat4([1.14, y, zA]));
  // 窗台上的推拉槽（原作窗台上三条深线和一条黄线）
  for (const [z, c] of [[-1.645, '#3a2a22'], [-1.575, '#3a2a22'], [-1.505, '#3a2a22'], [-1.47, '#e3a842']]) b.add(new THREE.BoxGeometry(WIN.x1 - WIN.x0, 0.004, 0.008), c, mat4([(WIN.x0 + WIN.x1) / 2, SILL.y + 0.001, z]));
  b.add(new THREE.BoxGeometry(2.0, 0.04, 0.05), C.salmon, mat4([-0.61, WIN.y0 + 0.03, zB]));
  b.add(new THREE.BoxGeometry(1.55, 0.04, 0.05), C.salmon, mat4([1.14, WIN.y0 + 0.03, zA]));
  // 窗框柱、上槛（鸭居）
  b.add(new THREE.BoxGeometry(0.1, ROOM.h, 0.12), C.salmonDark, mat4([WIN.x0 - 0.05, ROOM.h / 2, WIN.z + 0.04]));
  b.add(new THREE.BoxGeometry(0.1, ROOM.h, 0.12), C.salmonDark, mat4([WIN.x1 + 0.05, ROOM.h / 2, WIN.z + 0.04]));
  b.add(new THREE.BoxGeometry(W, 0.09, 0.14), C.salmonDark, mat4([0, WIN.y1 + 0.045, WIN.z + 0.05]));
  b.add(new THREE.BoxGeometry(0.08, ROOM.h, 0.08), C.wood, mat4([ROOM.x0 + 0.04, ROOM.h / 2, WIN.z + 0.05]));
  b.add(new THREE.BoxGeometry(0.08, ROOM.h, 0.08), C.wood, mat4([ROOM.x1 - 0.04, ROOM.h / 2, WIN.z + 0.05]));
  // 天井边的回缘
  b.add(new THREE.BoxGeometry(W, 0.06, 0.06), C.wood, mat4([0, ROOM.h - 0.03, ROOM.z1 - 0.03]));
  b.add(new THREE.BoxGeometry(0.06, 0.06, ROOM.z1 - WIN.z), C.wood, mat4([ROOM.x0 + 0.03, ROOM.h - 0.03, (ROOM.z1 + WIN.z) / 2]));
  b.add(new THREE.BoxGeometry(0.06, 0.06, ROOM.z1 - WIN.z), C.wood, mat4([ROOM.x1 - 0.03, ROOM.h - 0.03, (ROOM.z1 + WIN.z) / 2]));
  // 两侧障子的木框
  for (const [x0, x1] of [[ROOM.x0, WIN.x0 - 0.1], [WIN.x1 + 0.1, ROOM.x1]]) {
    const w = x1 - x0, cx = (x0 + x1) / 2;
    b.add(new THREE.BoxGeometry(w, 0.04, 0.04), C.shojiFrame, mat4([cx, WIN.y0 + 0.02, WIN.z + 0.03]));
    b.add(new THREE.BoxGeometry(w, 0.04, 0.04), C.shojiFrame, mat4([cx, WIN.y1 - 0.02, WIN.z + 0.03]));
  }
  // 窗台右侧：青花碗和搭在窗沿上的手巾（原作右下）
  const bowl = new THREE.LatheGeometry([[0, 0], [0.035, 0.002], [0.06, 0.02], [0.075, 0.06], [0.072, 0.062], [0.055, 0.025], [0, 0.012]].map(p => new THREE.Vector2(p[0], p[1])), 18);
  paintVertices(bowl, (x, y) => new THREE.Color(y > 0.028 && y < 0.05 ? '#2f4f8f' : '#f1f0ea'));
  b.add(bowl.index ? bowl.toNonIndexed() : bowl, null, mat4([1.62, SILL.y, -1.5], [0, 0, 0], 1.35));
  const towel = new THREE.BoxGeometry(0.2, 0.012, 0.5, 1, 1, 10);
  { // 一半搭在窗台上、一半从窗台内沿垂下来
    const p = towel.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (z > 0.1) { const k = z - 0.1; p.setXYZ(i, x + k * 0.12, -k - 0.006, 0.1 + 0.006 + y); }
    }
    towel.computeVertexNormals();
    paintVertices(towel, (x, y, z) => new THREE.Color((y < -0.07 && y > -0.1) || (y > -0.01 && z > -0.06 && z < -0.02) ? '#2b4c8c' : '#c9dcea'));
  }
  b.add(towel, null, mat4([1.35, SILL.y + 0.008, SILL.zIn - 0.1 + 0.002]));
  // 屏风黑漆框（屏风画面单独做）
  const byobu = buildByobu();
  for (const p of byobu.frames) b.add(p.geo, C.lacquer, p.m);
  // 行灯框
  const AX = 1.9, AZ = 2.62;
  for (const [dx, dz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) b.add(new THREE.BoxGeometry(0.025, 0.82, 0.025), C.lacquer, mat4([AX + dx, 0.41, AZ + dz]));
  b.add(new THREE.BoxGeometry(0.32, 0.025, 0.32), C.lacquer, mat4([AX, 0.83, AZ]));
  b.add(new THREE.BoxGeometry(0.32, 0.04, 0.32), C.lacquer, mat4([AX, 0.12, AZ]));
  // 烟草盆（小木盒）
  b.add(new THREE.BoxGeometry(0.28, 0.16, 0.2), C.wood, mat4([-0.9, 0.08, 1.9], [0, 0.3, 0]));
  b.add(new THREE.CylinderGeometry(0.05, 0.045, 0.06, 10), '#3a3a3a', mat4([-0.95, 0.19, 1.9]));

  const roomGrain = paperTexture({ base: '#ffffff', grain: 16, size: 128 });
  const roomMesh = b.mesh(toon('#ebe2d6', { vertexColors: true, map: roomGrain }), 'room-wood');
  g.add(roomMesh);

  // ---- 平面（贴图，不描边） ----
  const flat = [];
  const addPlane = (w, h, mat, m) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); mesh.applyMatrix4(m); mesh.userData.noInk = true; g.add(mesh); flat.push(mesh); return mesh; };
  // 榻榻米
  addPlane(W, ROOM.z1 - SILL.zIn, toon('#c9c3b4', { map: tatamiTexture(W, ROOM.z1 - SILL.zIn) }), mat4([0, 0, (ROOM.z1 + SILL.zIn) / 2], [-Math.PI / 2, 0, 0]));
  // 窗下深蓝板（白色福良雀纹）
  addPlane(W, SILL.y - 0.1, new THREE.MeshBasicMaterial({ map: navyTexture(W, SILL.y - 0.1), color: '#c8c8d0' }), mat4([0, (SILL.y - 0.1) / 2, SILL.zIn]));
  // 窗上方墙
  addPlane(W, ROOM.h - WIN.y1, toon(C.plaster), mat4([0, (ROOM.h + WIN.y1) / 2, WIN.z]));
  // 两侧障子：黄昏的光从外面透进来，纸面用不受光照的白
  const shojiMat = new THREE.MeshBasicMaterial({ map: shojiTexture(), color: '#f0e6d6' });
  addPlane(WIN.x0 - 0.1 - ROOM.x0, WIN.y1 - WIN.y0, shojiMat, mat4([(ROOM.x0 + WIN.x0 - 0.1) / 2, (WIN.y0 + WIN.y1) / 2, WIN.z + 0.01]));
  addPlane(ROOM.x1 - WIN.x1 - 0.1, WIN.y1 - WIN.y0, shojiMat, mat4([(ROOM.x1 + WIN.x1 + 0.1) / 2, (WIN.y0 + WIN.y1) / 2, WIN.z + 0.01]));
  // 侧墙：襖
  const fusuma = toon('#aea392', { map: fusumaTexture(false) });
  addPlane(ROOM.z1 - WIN.z, ROOM.h, fusuma, mat4([ROOM.x0, ROOM.h / 2, (ROOM.z1 + WIN.z) / 2], [0, Math.PI / 2, 0]));
  addPlane(ROOM.z1 - WIN.z, ROOM.h, fusuma, mat4([ROOM.x1, ROOM.h / 2, (ROOM.z1 + WIN.z) / 2], [0, -Math.PI / 2, 0]));
  // 窗台下两侧的墙（侧墙低于窗台、窗台进深那段）
  addPlane(W, ROOM.h, toon('#aea392', { map: fusumaTexture(true) }), mat4([0, ROOM.h / 2, ROOM.z1], [0, Math.PI, 0]));
  // 天井
  addPlane(W, ROOM.z1 - WIN.z, toon('#9a8f82', { map: ceilingTexture() }), mat4([0, ROOM.h, (ROOM.z1 + WIN.z) / 2], [Math.PI / 2, 0, 0]));
  // 屏风画面
  byobu.panels.forEach(p => { p.userData.noInk = true; g.add(p); });
  // 行灯纸罩（自发光）
  const andonPaper = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.5, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ffd59a', side: THREE.DoubleSide }));
  andonPaper.position.set(AX, 0.52, AZ);
  andonPaper.userData.noInk = true;
  g.add(andonPaper);

  inkAll(g, { thickness: 0.007 });

  return {
    group: g,
    update(dt, t) {
      const f = 0.92 + 0.05 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 13.1 + 1);
      andonPaper.material.color.setRGB(1 * f, 0.84 * f, 0.6 * f);
    },
  };
}

// 屏风：四扇金屏风，折成锯齿立在左侧墙边（屏风一角）
function buildByobu() {
  const tex = canvas(1024, 872, (c, w, h) => {
    c.fillStyle = '#c9a24e'; c.fillRect(0, 0, w, h);
    // 金箔方格
    c.strokeStyle = 'rgba(150,110,40,0.35)'; c.lineWidth = 1;
    for (let x = 0; x < w; x += 46) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y < h; y += 46) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    // 金云（すやり霞）
    const band = (x, y, len, th) => {
      c.fillStyle = '#e2c779'; c.strokeStyle = '#9c7a35'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(x + th / 2, y); c.lineTo(x + len - th / 2, y); c.arc(x + len - th / 2, y + th / 2, th / 2, -Math.PI / 2, Math.PI / 2);
      c.lineTo(x + th / 2, y + th); c.arc(x + th / 2, y + th / 2, th / 2, Math.PI / 2, Math.PI * 1.5); c.fill(); c.stroke();
    };
    band(-40, 60, 520, 70); band(380, 150, 700, 60); band(-30, 700, 600, 80); band(520, 760, 600, 60);
    // 水
    c.fillStyle = '#3f5f8c'; c.beginPath(); c.moveTo(560, h); c.bezierCurveTo(640, 560, 820, 600, w, 520); c.lineTo(w, h); c.closePath(); c.fill();
    c.strokeStyle = '#e8e2d0'; c.lineWidth = 3;
    for (let i = 0; i < 9; i++) { const y = 600 + i * 30; c.beginPath(); for (let x = 600 + (8 - i) * 12; x < w; x += 40) { c.moveTo(x, y); c.quadraticCurveTo(x + 10, y - 14, x + 20, y); } c.stroke(); }
    // 老松
    c.strokeStyle = '#4a3324'; c.lineCap = 'round';
    c.lineWidth = 34; c.beginPath(); c.moveTo(120, h); c.bezierCurveTo(200, 620, 90, 470, 260, 330); c.stroke();
    c.lineWidth = 18; c.beginPath(); c.moveTo(230, 360); c.bezierCurveTo(330, 300, 420, 330, 520, 280); c.stroke();
    c.beginPath(); c.moveTo(180, 520); c.bezierCurveTo(100, 480, 60, 430, 20, 440); c.stroke();
    const needles = (x, y, s) => { c.fillStyle = '#2e4a34'; c.strokeStyle = '#1d2f22'; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y, s, s * 0.42, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = 'rgba(120,160,110,0.6)'; for (let k = -4; k <= 4; k++) { c.beginPath(); c.moveTo(x + k * s * 0.2, y + s * 0.3); c.lineTo(x + k * s * 0.18, y - s * 0.32); c.stroke(); } };
    needles(270, 300, 90); needles(470, 255, 80); needles(560, 290, 55); needles(60, 420, 70); needles(200, 230, 60);
  });
  const panels = [], frames = [];
  const pw = 0.5, ph = 1.7, n = 4;
  let P = new THREE.Vector3(-2.18, 0, -1.02);
  for (let i = 0; i < n; i++) {
    const th = i % 2 ? -0.5 : 0.5;
    const dir = new THREE.Vector3(Math.sin(th), 0, Math.cos(th));
    const Q = P.clone().addScaledVector(dir, pw);
    const mid = P.clone().lerp(Q, 0.5);
    const yaw = th + Math.PI / 2;
    const geo = new THREE.PlaneGeometry(pw, ph);
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 1 - uv.getX(k)) / n);
    const m = new THREE.Mesh(geo, toon('#ffffff', { map: tex, side: THREE.DoubleSide }));
    m.position.set(mid.x, ph / 2 + 0.04, mid.z);
    m.rotation.y = yaw;
    if (i === 0) m.userData.slot = 'edo.byobu';
    panels.push(m);
    const fm = mat4([mid.x, ph / 2 + 0.04, mid.z], [0, yaw, 0]);
    frames.push({ geo: new THREE.BoxGeometry(pw + 0.03, 0.035, 0.03).translate(0, ph / 2, 0), m: fm });
    frames.push({ geo: new THREE.BoxGeometry(pw + 0.03, 0.035, 0.03).translate(0, -ph / 2, 0), m: fm });
    frames.push({ geo: new THREE.BoxGeometry(0.03, ph, 0.03).translate(pw / 2, 0, 0), m: fm });
    if (i === n - 1) frames.push({ geo: new THREE.BoxGeometry(0.03, ph, 0.03).translate(-pw / 2, 0, 0), m: fm });
    P = Q;
  }
  return { panels, frames };
}

// ---------------- 熊手发簪 ----------------
// 熊手（竹耙）形：柄沿 -x，耙齿扇形朝 +x 展开，扇面在 XZ 平面上（平放）
export function kumadeGeometry({ handle = 0.15, handleR = 0.003, fanR = 0.06, tines = 6, tineR = 0.0028, spread = 1.8, deco = true, handleColor = '#5b3420' } = {}) {
  const b = new Batch();
  b.add(new THREE.CylinderGeometry(handleR, handleR * 0.75, handle, 6), handleColor, mat4([-handle / 2, 0, 0], [0, 0, Math.PI / 2]));
  for (let i = 0; i < tines; i++) {
    const a = -spread / 2 + spread * i / (tines - 1);
    b.add(new THREE.BoxGeometry(fanR, tineR * 2, tineR * 2), '#d9b86e', mat4([Math.cos(a) * fanR / 2, 0, Math.sin(a) * fanR / 2], [0, -a, 0]));
    b.add(new THREE.BoxGeometry(tineR * 5, tineR * 2, tineR * 2.4), '#c49a52', mat4([Math.cos(a) * fanR, -tineR, Math.sin(a) * fanR], [0, -a + 0.5, 0.4]));
  }
  b.add(new THREE.BoxGeometry(tineR * 2.4, tineR * 2.4, fanR * 1.25), '#c49a52', mat4([fanR * 0.5, tineR, 0]));
  if (deco) {
    b.add(new THREE.SphereGeometry(fanR * 0.17, 8, 6), '#c8312b', mat4([fanR * 0.42, tineR * 4, fanR * 0.16]));
    b.add(new THREE.SphereGeometry(fanR * 0.15, 8, 6), '#f4ead6', mat4([fanR * 0.3, tineR * 4, -fanR * 0.18]));
    b.add(new THREE.BoxGeometry(fanR * 0.28, tineR * 2, fanR * 0.2), '#e0b43c', mat4([fanR * 0.66, tineR * 3, -fanR * 0.02], [0, 0.4, 0]));
    b.add(new THREE.BoxGeometry(fanR * 0.12, tineR * 1.5, fanR * 0.3), '#3d7a4a', mat4([fanR * 0.2, tineR * 3, fanR * 0.02], [0, -0.3, 0]));
  }
  return b.geometry();
}

function buildSillPins() {
  const g = new THREE.Group();
  g.name = 'edo.kumade-hairpins';
  g.userData.slot = 'edo.kumade-hairpins';
  const b = new Batch();
  // 一叠怀纸
  for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.24, 0.006, 0.17), i % 2 ? '#f6f2e6' : '#ebe5d4', mat4([-1.2 + i * 0.006, SILL.y + 0.003 + i * 0.006, -1.43 + i * 0.004], [0, 0.08 - i * 0.04, 0]));
  const paper = b.mesh(toon('#ffffff', { vertexColors: true }), 'kaishi');
  g.add(paper);
  const pinGeo = kumadeGeometry({ handle: 0.16, fanR: 0.065 });
  const pinMat = toon('#ffffff', { vertexColors: true });
  const S = 1.25;
  const place = [
    [-1.26, 0.03, -1.47, 0.5, 0], [-1.18, 0.035, -1.38, -0.3, 0], [-1.05, 0.03, -1.5, 2.6, 0],
    [-1.36, 0.06, -1.36, 1.2, 0.35], // 被抽出来看过的那一支，斜搭在纸上
  ];
  for (const [x, y, z, yaw, tilt] of place) {
    const m = new THREE.Mesh(pinGeo, pinMat);
    m.position.set(x, SILL.y + y, z);
    m.rotation.set(0, yaw, tilt);
    m.scale.setScalar(S);
    g.add(m);
  }
  inkAll(g, { thickness: 0.0025 });
  return g;
}

// =====================================================================
// 窗外：稻田、田埂上的人、富士山、雁、神社和灯笼
// 原作窗外几乎是单色的灰（黄昏），只有地平线一条红；近处右下有黄色茅草顶和绿树。
// =====================================================================
function buildOutside(R, low) {
  const g = new THREE.Group();
  g.name = 'edo.outside';
  const updates = [];
  const col = new THREE.Color();

  // 地面
  const groundTex = canvas(256, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    const r = rng(4);
    for (let i = 0; i < 1600; i++) { c.fillStyle = `rgba(60,60,55,${0.05 + r() * 0.08})`; c.fillRect(r() * w, r() * h, 1 + r() * 3, 1); }
  });
  groundTex.wrapS = groundTex.wrapT = THREE.RepeatWrapping;
  groundTex.repeat.set(14, 14);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(34, 48), toon(C.earth, { map: groundTex }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GY;
  ground.userData.noInk = true;
  g.add(ground);

  // 去鹫神社的大路（略高出田面的田埂路），从左往右横过窗外
  const road = new THREE.CatmullRomCurve3([
    [-34, -12.5], [-22, -15.0], [-10, -17.6], [0, -19.0], [10, -20.6], [20, -22.6], [32, -24.5],
  ].map(([x, z]) => new THREE.Vector3(x, GY + 0.28, z)), false, 'centripetal');
  const nearB = new Batch(), farB = new Batch();
  farB.add(ribbonGeometry(road, 2.2, 0.28, 140), C.road);
  // 路边一段矮篱笆（原作中段）
  for (let s = 0.36; s < 0.6; s += 0.008) {
    const p = road.getPointAt(s), tn = road.getTangentAt(s);
    const nx = tn.z, nz = -tn.x; // 靠观众一侧
    farB.add(new THREE.BoxGeometry(0.08, 0.75, 0.08), '#6a655c', mat4([p.x + nx * 1.25, p.y + 0.37, p.z + nz * 1.25]));
  }
  {
    const pts = []; for (let s = 0.36; s <= 0.6; s += 0.02) { const p = road.getPointAt(s), tn = road.getTangentAt(s); pts.push(new THREE.Vector3(p.x + tn.z * 1.25, 0, p.z - tn.x * 1.25)); }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], L = a.distanceTo(b), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (const hh of [0.35, 0.62]) farB.add(new THREE.BoxGeometry(0.04, 0.05, L), '#6a655c', mat4([(a.x + b.x) / 2, road.points[0].y + hh, (a.z + b.z) / 2], [0, yaw, 0]));
    }
  }

  // 稻田：收割后的田块，按田埂格子排开（灰色调，带一排排稻茬）
  const paddyTex = canvas(128, 128, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(40,40,36,0.22)';
    for (let y = 5; y < h; y += 10) for (let x = 3; x < w; x += 6) c.fillRect(x + (y % 20 ? 2 : 0), y, 2, 2);
  });
  const plots = [];
  const tmpP = new THREE.Vector3();
  for (let z = -6.5; z > -33; z -= 2.3) {
    for (let x = -33; x < 33; x += 3.5) {
      const px = x + (R() - 0.5) * 0.7, pz = z + (R() - 0.5) * 0.3;
      if (Math.hypot(px, pz) > 32.5) continue;
      if (px > 0.5 && px < 12 && pz > -13.5) continue; // 近处的农家
      road.getPointAt(clamp01((px + 34) / 66), tmpP);
      if (Math.abs(pz - tmpP.z) < 2.3) continue;
      if (px > 10 && px < 21 && pz < -24 && pz > -32) continue; // 神社
      plots.push([px, pz, 3.0 + R() * 0.4, 1.8 + R() * 0.3, (R() - 0.5) * 0.05]);
    }
  }
  const paddyMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.08, 1), toon('#ffffff', { map: paddyTex }), plots.length);
  paddyMesh.name = 'paddies';
  plots.forEach(([x, z, w, d, yaw], i) => {
    paddyMesh.setMatrixAt(i, mat4([x, GY + 0.04, z], [0, yaw, 0], [w, 1, d]));
    paddyMesh.setColorAt(i, col.set(C.paddy[Math.floor(R() * C.paddy.length)]));
  });
  g.add(paddyMesh);
  inkInstanced(paddyMesh, { thickness: 0.03, color: '#4a4b47' });

  // 树：两种实例——灰色枯树（细枝）和深色松团，排成一道道林带
  const bareGeo = bareTreeGeometry(rng(21));
  const pineGeo = (() => {
    const b = new Batch();
    b.add(new THREE.CylinderGeometry(0.06, 0.1, 1.6, 5), '#3f3a35', mat4([0, 0.8, 0]));
    b.add(new THREE.IcosahedronGeometry(0.75, 0), '#ffffff', mat4([0, 1.55, 0], [0, 0, 0], [1.3, 0.5, 1]));
    b.add(new THREE.IcosahedronGeometry(0.6, 0), '#eeeeee', mat4([0.35, 1.95, 0.1], [0.3, 0.5, 0], [1.3, 0.45, 1]));
    b.add(new THREE.IcosahedronGeometry(0.45, 0), '#f6f6f6', mat4([-0.25, 2.25, -0.1], [0.3, 0.5, 0], [1.2, 0.45, 1]));
    return b.geometry();
  })();
  const bare = [], pines = [];
  const k = low ? 2.0 : 1.0;
  const belt = (zc, x0, x1, step, scl, pinesShare, jitter = 1.2) => {
    for (let x = x0; x < x1; x += step * k * (0.6 + R() * 0.8)) {
      const z = zc + (R() - 0.5) * jitter + x * 0.0;
      if (Math.hypot(x, z) > 32.5) continue;
      if (x > 10 && x < 21 && z < -24) continue;
      const s = scl * (0.75 + R() * 0.5);
      (R() < pinesShare ? pines : bare).push([x, z, s]);
    }
  };
  // 近中景：左边田里零星几棵
  belt(-12.0, -30, -8, 3.2, 0.9, 0.2, 3.0);
  // 路后面的林带
  road.getPoints(50).forEach((p) => { if (R() < (low ? 0.3 : 0.6)) (R() < 0.35 ? pines : bare).push([p.x + (R() - 0.5) * 2.5, p.z - 4.2 - R() * 2.0, 0.85 + R() * 0.35]); });
  belt(-26.5, -31, 10, 0.9, 1.25, 0.35, 2.0);
  belt(-28.0, 20, 31, 1.0, 1.3, 0.4, 2.0);
  belt(-30.5, -24, 24, 0.75, 1.35, 0.45, 1.2);
  // 神社的森
  for (let i = 0; i < (low ? 8 : 16); i++) pines.push([12 + R() * 8, -29.5 + (R() - 0.5) * 3, 1.5 + R() * 0.5]);
  const bareMesh = new THREE.InstancedMesh(bareGeo, toon('#ffffff', { vertexColors: true }), bare.length);
  bareMesh.name = 'bare-trees';
  bare.forEach(([x, z, s], i) => {
    bareMesh.setMatrixAt(i, mat4([x, GY, z], [0, R() * 6.28, 0], [s, s * (0.85 + R() * 0.35), s]));
    bareMesh.setColorAt(i, col.set(['#6b6a64', '#5f5f5a', '#75736b'][i % 3]));
  });
  const pineMesh = new THREE.InstancedMesh(pineGeo, toon('#ffffff', { vertexColors: true }), pines.length);
  pineMesh.name = 'pines';
  pines.forEach(([x, z, s], i) => {
    pineMesh.setMatrixAt(i, mat4([x, GY, z], [0, R() * 6.28, 0], [s, s * (0.9 + R() * 0.3), s]));
    pineMesh.setColorAt(i, col.set(['#454b45', '#3c423d', '#50564e'][i % 3]));
  });
  g.add(bareMesh, pineMesh);
  inkInstanced(bareMesh, { thickness: 0.018, color: '#33332f' });
  inkInstanced(pineMesh, { thickness: 0.05, color: '#23241f' });

  // 近处的农家：就在窗下，黄色茅草顶从窗台上方露出来（原作右下）
  const houses = [[4.4, -6.0, 0.25, 4.0, 3.0], [8.4, -8.0, -0.1, 4.4, 3.2], [12.2, -10.8, 0.2, 3.8, 3.0], [1.6, -6.4, 0.1, 3.0, 2.6]];
  for (const [x, z, yaw, w, d] of houses) {
    const wallH = 1.2;
    nearB.add(new THREE.BoxGeometry(w * 0.86, wallH, d * 0.8), C.houseWall, mat4([x, GY + wallH / 2, z], [0, yaw, 0]));
    nearB.add(new THREE.BoxGeometry(w * 0.86 + 0.02, 0.45, d * 0.8 + 0.02), C.plasterOut, mat4([x, GY + wallH - 0.35, z], [0, yaw, 0]));
    const roof = hipRoofGeometry(w * 1.1, d * 1.15, 1.6, 0.7);
    paintVertices(roof, (px, py) => new THREE.Color(py > 1.45 ? C.thatchDark : C.thatch));
    nearB.add(roof, null, mat4([x, GY + wallH - 0.05, z], [0, yaw, 0]));
    nearB.add(new THREE.BoxGeometry((w * 1.1 - d * 1.15 * 0.7) + 0.3, 0.2, 0.34), C.thatchDark, mat4([x, GY + wallH + 1.55, z], [0, yaw, 0]));
  }
  // 近处的绿树
  const greenAt = (x, z, s) => {
    nearB.add(new THREE.CylinderGeometry(0.1 * s, 0.16 * s, 2.0 * s, 5), '#4a3b30', mat4([x, GY + 1.0 * s, z], [0, 0, 0.08]));
    for (let i = 0; i < 5; i++) {
      const a = R() * 6.28, rr = 0.55 * s;
      nearB.add(new THREE.IcosahedronGeometry(0.85 * s, 0), i % 2 ? C.pine : C.pine2, mat4([x + Math.cos(a) * rr, GY + (1.7 + i * 0.42) * s, z + Math.sin(a) * rr], [R(), R(), 0], [1.3, 0.6, 1.1]));
    }
  };
  greenAt(6.6, -4.4, 0.9); greenAt(10.8, -6.2, 0.95); greenAt(14.2, -8.6, 1.0);
  // 左前方的枯树（原作左下细枝）
  const twigB = new Batch();
  for (const [x, z, s] of [[-6.4, -6.2, 1.0], [-9.0, -8.2, 0.9], [-4.6, -8.8, 0.75]]) {
    const geo = bareTreeGeometry(R, s * 3.6, 0.55);
    twigB.add(geo, '#5a544c', mat4([x, GY, z], [0, R() * 6, 0]));
  }

  // 神社（鹫神社）：鸟居、拝殿
  const shrine = new THREE.Group();
  shrine.name = 'edo.shrine';
  shrine.userData.slot = 'edo.shrine';
  const sb = new Batch();
  const TX = 12.6, TZ = -24.6;
  sb.add(new THREE.CylinderGeometry(0.16, 0.18, 3.0, 8), C.torii, mat4([TX - 1.3, GY + 1.5, TZ]));
  sb.add(new THREE.CylinderGeometry(0.16, 0.18, 3.0, 8), C.torii, mat4([TX + 1.3, GY + 1.5, TZ]));
  sb.add(new THREE.BoxGeometry(3.7, 0.2, 0.3), '#2a2624', mat4([TX, GY + 3.12, TZ]));
  sb.add(new THREE.BoxGeometry(3.3, 0.18, 0.26), C.torii, mat4([TX, GY + 2.9, TZ]));
  sb.add(new THREE.BoxGeometry(3.0, 0.14, 0.18), C.torii, mat4([TX, GY + 2.35, TZ]));
  const HX = 15.6, HZ = -28.6;
  sb.add(new THREE.BoxGeometry(4.6, 0.5, 3.6), '#8f8a7c', mat4([HX, GY + 0.25, HZ], [0, -0.2, 0]));
  sb.add(new THREE.BoxGeometry(4.0, 2.0, 3.0), '#6e3b2c', mat4([HX, GY + 1.5, HZ], [0, -0.2, 0]));
  sb.add(gableRoofGeometry(5.4, 4.4, 1.9), '#3a4643', mat4([HX, GY + 2.5, HZ], [0, -0.2, 0]));
  sb.add(new THREE.BoxGeometry(5.6, 0.18, 0.3), '#2f3533', mat4([HX, GY + 4.42, HZ], [0, -0.2, 0]));
  shrine.add(sb.mesh(toon('#ffffff', { vertexColors: true }), 'shrine'));
  g.add(shrine);

  // 灯笼：沿路一侧，和神社前一排
  const lanternPos = [];
  for (let s = 0.66; s < 0.9; s += 0.035) {
    const p = road.getPointAt(s), tn = road.getTangentAt(s);
    lanternPos.push(new THREE.Vector3(p.x - tn.z * 1.35, p.y, p.z + tn.x * 1.35));
  }
  for (let i = 0; i < 6; i++) lanternPos.push(new THREE.Vector3(HX - 2.6 + i * 1.0, GY + 0.3, HZ + 2.4));
  for (const p of lanternPos) farB.add(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 4), '#3b2f28', mat4([p.x, p.y + 0.95, p.z]));
  const lanterns = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.34, 8), new THREE.MeshBasicMaterial({ color: C.lantern }), lanternPos.length);
  lanterns.name = 'lanterns';
  lanternPos.forEach((p, i) => lanterns.setMatrixAt(i, mat4([p.x, p.y + 2.05, p.z])));
  lanterns.userData.noInk = true;
  g.add(lanterns);
  const lanternTops = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.2, 0.08, 8), new THREE.MeshBasicMaterial({ color: '#2b2522' }), lanternPos.length);
  lanternPos.forEach((p, i) => lanternTops.setMatrixAt(i, mat4([p.x, p.y + 2.3, p.z])));
  lanternTops.userData.noInk = true;
  g.add(lanternTops);
  updates.push((dt, t) => {
    const f = 0.9 + 0.08 * Math.sin(t * 5.1) + 0.04 * Math.sin(t * 11.7);
    lanterns.material.color.set(C.lantern).multiplyScalar(f);
  });

  const nearMesh = nearB.mesh(toon('#ffffff', { vertexColors: true }), 'near-houses');
  g.add(nearMesh);
  const twigMesh = twigB.mesh(toon('#ffffff', { vertexColors: true }), 'near-bare-trees');
  g.add(twigMesh);
  inkAll(twigMesh, { thickness: 0.01 });
  const farMesh = farB.mesh(toon('#ffffff', { vertexColors: true }), 'road');
  g.add(farMesh);

  // 富士山
  const fuji = buildFuji();
  g.add(fuji.mesh);

  // 远景环：远山、远林和村落剪影
  g.add(buildBackdrop());

  // 人群：扛着熊手去酉之市
  const crowd = buildCrowd(road, low ? 26 : 64, R);
  g.add(crowd.group);
  updates.push(crowd.update);

  // 雁
  const geese = buildGeese(low ? 7 : 10);
  g.add(geese.mesh);
  updates.push(geese.update);

  // 描边：近景细、远景粗（屏幕上看起来差不多粗）
  inkAll(nearMesh, { thickness: 0.025 });
  inkAll(farMesh, { thickness: 0.045 });
  inkAll(shrine, { thickness: 0.06 });
  inkAll(fuji.mesh, { thickness: 0.09 });

  return {
    group: g,
    crowdPoint: road.getPointAt(0.5).add(new THREE.Vector3(0, 2.4, 0)),
    fujiPeak: fuji.peak,
    update(dt, t) { for (const u of updates) u(dt, t); },
  };
}

// 路面：沿曲线的一条带子，两侧斜坡（田埂高出田面）
function ribbonGeometry(curve, width, height, n) {
  const pos = [], idx = [];
  const P = new THREE.Vector3(), T = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, P); curve.getTangentAt(i / n, T);
    const l = Math.hypot(T.x, T.z), nx = -T.z / l, nz = T.x / l;
    const w = width / 2, wb = width / 2 + height * 1.5;
    pos.push(P.x - nx * wb, P.y - height, P.z - nz * wb);
    pos.push(P.x - nx * w, P.y, P.z - nz * w);
    pos.push(P.x + nx * w, P.y, P.z + nz * w);
    pos.push(P.x + nx * wb, P.y - height, P.z + nz * wb);
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) {
      const a = i * 4 + j, b = (i + 1) * 4 + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal;
  let up = 0; for (let i = 0; i < nrm.count; i++) up += nrm.getY(i);
  if (up < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
  return g;
}

// 枯树：主干 + 向上张开的枝 + 细梢（细圆柱，墨线一描就像木版上的细枝）
function bareTreeGeometry(R, h = 2.4, spreadK = 0.6) {
  const b = new Batch();
  const colT = '#ffffff';
  const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const seg = (a, bb, r0, r1) => {
    const d = new THREE.Vector3().subVectors(bb, a), L = d.length();
    q.setFromUnitVectors(up, d.normalize());
    const m = new THREE.Matrix4().compose(a.clone().lerp(bb, 0.5), q, new THREE.Vector3(1, 1, 1));
    b.add(new THREE.CylinderGeometry(r1, r0, L, 4, 1, true), colT, m);
  };
  const top = new THREE.Vector3((R() - 0.5) * 0.3, h, (R() - 0.5) * 0.3);
  seg(new THREE.Vector3(0, 0, 0), top, 0.07 * h / 2.4, 0.025 * h / 2.4);
  for (let i = 0; i < 6; i++) {
    const t = 0.4 + i * 0.1;
    const p0 = new THREE.Vector3().lerpVectors(new THREE.Vector3(), top, t);
    const a = i * 2.4 + R();
    const L = h * (0.35 + R() * 0.2) * (1.1 - t * 0.5);
    const p1 = p0.clone().add(new THREE.Vector3(Math.cos(a) * L * spreadK, L * 0.8, Math.sin(a) * L * spreadK));
    seg(p0, p1, 0.03 * h / 2.4, 0.01 * h / 2.4);
    for (let j = 0; j < 2; j++) {
      const a2 = a + (j ? 0.7 : -0.7);
      const p2 = p1.clone().add(new THREE.Vector3(Math.cos(a2) * L * 0.35, L * 0.45, Math.sin(a2) * L * 0.35));
      seg(p1.clone().lerp(p0, 0.3), p2, 0.012 * h / 2.4, 0.004);
    }
  }
  return b.geometry();
}

function buildFuji() {
  // 原作的富士：小而远，坡度平缓，白顶长长地往下拖
  const prof = [[7.6, -3.4], [6.4, -2.4], [5.1, -1.3], [4.0, -0.5], [2.8, 0.35], [1.7, 1.15], [0.95, 1.72], [0.55, 1.95], [0.25, 1.9], [0, 1.92]];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 56);
  const tex = canvas(512, 256, (c, w, h) => {
    const grd = c.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#8a9ab4'); grd.addColorStop(0.5, '#5d6f90'); grd.addColorStop(1, '#46546e');
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
    const r = rng(36);
    c.fillStyle = C.snow;
    c.beginPath(); c.moveTo(0, 0);
    for (let x = 0; x <= w; x += 3) c.lineTo(x, h * 0.3 + Math.pow(r(), 2.5) * h * 0.22 + Math.sin(x * 0.09) * 4);
    c.lineTo(w, 0); c.closePath(); c.fill();
  });
  const mesh = new THREE.Mesh(geo, toon('#ffffff', { map: tex }));
  mesh.name = 'edo.fuji';
  mesh.userData.slot = 'edo.fuji';
  mesh.position.set(-14.5, 0, -33.5);
  mesh.scale.set(1, 1, 0.4);
  return { mesh, peak: new THREE.Vector3(-14.5, 1.95, -33.5) };
}

function buildBackdrop() {
  const tex = canvas(4096, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const r = rng(1856);
    const layer = (top, amp, color, freq, treeK) => {
      c.fillStyle = color;
      c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const n = Math.sin(x * freq) * 0.5 + Math.sin(x * freq * 2.7 + 1.3) * 0.3 + (r() - 0.5) * treeK;
        c.lineTo(x, top - n * amp);
      }
      c.lineTo(w, h); c.closePath(); c.fill();
    };
    // 远山（淡青灰的一道低山）→ 远林 → 林带
    layer(h * 0.3, h * 0.18, '#9298a8', 0.0025, 0.15);
    layer(h * 0.42, h * 0.1, '#7c8290', 0.008, 0.9);
    layer(h * 0.55, h * 0.08, '#666b72', 0.02, 1.3);
    c.strokeStyle = 'rgba(45,47,52,0.45)'; c.lineWidth = 2;
    for (let i = 0; i < 1400; i++) { const x = r() * w, y = h * (0.5 + r() * 0.25); c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 3, y - 6 - r() * 16); c.stroke(); }
    for (let i = 0; i < 50; i++) {
      const x = r() * w, y = h * (0.6 + r() * 0.1), s = 8 + r() * 14;
      c.fillStyle = r() < 0.5 ? '#8f8b7c' : '#6f6b60';
      c.beginPath(); c.moveTo(x - s, y); c.lineTo(x, y - s * 0.55); c.lineTo(x + s, y); c.closePath(); c.fill();
    }
    const grd = c.createLinearGradient(0, h * 0.66, 0, h);
    grd.addColorStop(0, '#73766f'); grd.addColorStop(1, '#878983');
    c.fillStyle = grd; c.fillRect(0, h * 0.68, w, h * 0.32);
    c.strokeStyle = 'rgba(50,52,48,0.5)'; c.lineWidth = 1;
    for (let y = h * 0.71; y < h; y += 5 + (y - h * 0.68) * 0.12) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
  });
  tex.wrapS = THREE.RepeatWrapping;
  const top = HORIZON_Y(33) + 0.7, height = top - GY;
  const geo = new THREE.CylinderGeometry(33, 33, height, 96, 1, true, Math.PI * 0.4, Math.PI * 1.2);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, alphaTest: 0.5, fog: false }));
  mesh.position.y = GY + height / 2;
  mesh.name = 'backdrop';
  mesh.userData.noInk = true;
  return mesh;
}

// 人：衣服一层（按人变色），头、斗笠、熊手一层（两种拿法：高举 / 扛肩）
function buildCrowd(road, n, R) {
  const group = new THREE.Group();
  group.name = 'edo.crowd';
  group.userData.slot = 'edo.crowd-figure';
  const bodyB = new Batch();
  bodyB.add(new THREE.CylinderGeometry(0.15, 0.23, 1.05, 7), '#ffffff', mat4([0, 0.64, 0]));
  bodyB.add(new THREE.CylinderGeometry(0.21, 0.18, 0.32, 7), '#ffffff', mat4([0, 1.3, 0]));
  bodyB.add(new THREE.BoxGeometry(0.56, 0.24, 0.2), '#e8e8e8', mat4([0, 1.24, 0.02]));
  const base = () => {
    const b = new Batch();
    b.add(new THREE.BoxGeometry(0.1, 0.14, 0.18), '#2a2420', mat4([-0.08, 0.07, 0.03]));
    b.add(new THREE.BoxGeometry(0.1, 0.14, 0.18), '#2a2420', mat4([0.08, 0.07, 0.03]));
    b.add(new THREE.SphereGeometry(0.11, 8, 6), '#d9b48c', mat4([0, 1.55, 0.02]));
    b.add(new THREE.ConeGeometry(0.25, 0.15, 10), '#cdb46c', mat4([0, 1.69, 0.02]));
    return b;
  };
  const kumade = () => kumadeGeometry({ handle: 1.5, handleR: 0.02, fanR: 0.42, tines: 7, tineR: 0.02, spread: 2.0, handleColor: '#b89a5e' });
  // 熊手面竖着朝向身体侧面，这样从窗口看过去是一把把张开的扇
  const carry = (D, root) => {
    const X = D.clone().normalize(), Y = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3().crossVectors(X, Y);
    return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(root);
  };
  const aB = base(); // 高举
  aB.add(kumade(), null, carry(new THREE.Vector3(0, 1, 0.28), new THREE.Vector3(0.2, 2.45, 0.42)));
  const bB = base(); // 扛肩
  bB.add(kumade(), null, carry(new THREE.Vector3(0, 0.6, -1), new THREE.Vector3(0.18, 2.05, -0.75)));
  const mat = toon('#ffffff', { vertexColors: true });
  const body = new THREE.InstancedMesh(bodyB.geometry(), mat, n);
  const variant = Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 1 : 0));
  const nA = variant.filter(v => v === 0).length, nB = n - nA;
  const accA = new THREE.InstancedMesh(aB.geometry(), mat, nA);
  const accB = new THREE.InstancedMesh(bB.geometry(), mat, nB);
  for (const m of [body, accA, accB]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; }
  body.name = 'crowd-body'; accA.name = 'crowd-kumade-raised'; accB.name = 'crowd-kumade-shoulder';
  const col = new THREE.Color();
  const people = [];
  const groups = Math.max(4, Math.round(n / 5));
  let ia = 0, ib = 0;
  for (let i = 0; i < n; i++) {
    const gi = i % groups;
    const back = gi % 5 === 4; // 有一组是买完往回走的
    people.push({
      s: (gi / groups + Math.floor(i / groups) * 0.009 + R() * 0.008) % 1,
      v: (back ? -1 : 1) * (0.85 + R() * 0.25),
      lane: (R() - 0.5) * 1.3,
      ph: R() * 6.28,
      sc: 0.8 + R() * 0.14,
      slot: variant[i] ? ib++ : ia++,
      variant: variant[i],
    });
    body.setColorAt(i, col.set(C.kimono[Math.floor(R() * C.kimono.length)]));
  }
  group.add(body, accA, accB);
  inkInstanced(body, { thickness: 0.035 });
  inkInstanced(accA, { thickness: 0.022 });
  inkInstanced(accB, { thickness: 0.022 });
  const len = road.getLength();
  const P = new THREE.Vector3(), T = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), m = new THREE.Matrix4();
  const update = (dt, t) => {
    for (let i = 0; i < n; i++) {
      const p = people[i];
      p.s += p.v * dt / len;
      if (p.s > 1) p.s -= 1; if (p.s < 0) p.s += 1;
      road.getPointAt(p.s, P); road.getTangentAt(p.s, T);
      const step = t * 5.4 * Math.abs(p.v) + p.ph;
      P.x += -T.z * p.lane; P.z += T.x * p.lane;
      P.y += Math.abs(Math.sin(step)) * 0.05;
      const sg = Math.sign(p.v);
      e.set(0, Math.atan2(T.x * sg, T.z * sg), Math.sin(step) * 0.045);
      q.setFromEuler(e);
      sc.setScalar(p.sc);
      m.compose(P, q, sc);
      body.setMatrixAt(i, m);
      (p.variant ? accB : accA).setMatrixAt(p.slot, m);
    }
    body.instanceMatrix.needsUpdate = accA.instanceMatrix.needsUpdate = accB.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return { group, update };
}

const GOOSE = [
  0, 0, 0.3, -0.07, 0, 0, 0.07, 0, 0,
  -0.07, 0, 0.05, -0.75, 1, -0.25, 0, 0, -0.18,
  0.07, 0, 0.05, 0, 0, -0.18, 0.75, 1, -0.25,
  -0.06, 0, -0.1, 0.06, 0, -0.1, 0, 0, -0.38,
];
function gooseGeometry() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(GOOSE, 3));
  geo.computeVertexNormals();
  return geo;
}
// 雁：人字形，翼尖 y=1，用实例矩阵的 y 缩放来扇翅；斜着排成一行往右上飞
function buildGeese(n) {
  const mesh = new THREE.InstancedMesh(gooseGeometry(), new THREE.MeshBasicMaterial({ color: '#262a36', side: THREE.DoubleSide }), n);
  mesh.name = 'geese';
  mesh.userData.noInk = true;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const span = 48, speed = 1.5, dir = new THREE.Vector3(1, 0.12, 0.08).normalize();
  const update = (dt, t) => {
    const lead = ((t * speed + 20) % span) - span / 2;
    for (let i = 0; i < n; i++) {
      const d = lead - i * 1.35;
      P.set(d * dir.x + (i % 2) * 0.3, 4.6 + d * dir.y - i * 0.05 + Math.sin(t * 0.8 + i) * 0.06, -24 + d * dir.z + i * 0.4);
      e.set(-0.1, Math.PI / 2 - 0.08, 0.1);
      q.setFromEuler(e);
      S.set(1.0, 0.36 * Math.sin(t * 4.0 - i * 0.6) + 0.05, 1.0);
      m.compose(P, q, S);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  update(0, 0);
  return { mesh, update };
}

// ---------------- 室内贴图 ----------------
function tatamiTexture(W, D) {
  const ppm = 200;
  return canvas(Math.round(W * ppm), Math.round(D * ppm), (c, w, h) => {
    c.fillStyle = C.tatami; c.fillRect(0, 0, w, h);
    const r = rng(3);
    // 畳：0.9 x 1.8，长边沿 x，一行错开半张
    const mw = 1.8 * ppm, mh = 0.9 * ppm;
    for (let row = 0; row * mh < h; row++) {
      const off = row % 2 ? -mw / 2 : 0;
      for (let x = off; x < w; x += mw) {
        // 织纹
        c.strokeStyle = 'rgba(60,90,55,0.18)'; c.lineWidth = 1;
        for (let yy = row * mh + 4; yy < (row + 1) * mh; yy += 5) { c.beginPath(); c.moveTo(x, yy + (r() - 0.5)); c.lineTo(x + mw, yy); c.stroke(); }
        c.fillStyle = 'rgba(255,255,230,0.06)'; c.fillRect(x + 2, row * mh + 2, mw - 4, mh - 4);
        // 缘（heri）：长边两条深色布边
        c.fillStyle = C.heri;
        c.fillRect(x, row * mh, mw, 6); c.fillRect(x, (row + 1) * mh - 6, mw, 6);
        c.fillStyle = 'rgba(30,40,30,0.45)'; c.fillRect(x - 1, row * mh, 2, mh);
      }
    }
  });
}
function navyTexture(W, H) {
  const ppm = 220;
  return canvas(Math.round(W * ppm), Math.round(H * ppm), (c, w, h) => {
    c.fillStyle = C.navy; c.fillRect(0, 0, w, h);
    const r = rng(11);
    c.strokeStyle = 'rgba(70,82,120,0.35)'; c.lineWidth = 2;
    for (let i = 0; i < 26; i++) { const y = r() * h; c.beginPath(); c.moveTo(0, y); for (let x = 0; x < w; x += 40) c.lineTo(x, y + Math.sin(x * 0.01 + i) * 5); c.stroke(); }
    // 雀纹：圆头朝下，三片翅/尾围成一圈（原作深蓝底上的白色雀纹，有实心也有空心）
    const crest = (x, y, s, rot, filled) => {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
      c.fillStyle = '#f2efe6'; c.strokeStyle = '#f2efe6'; c.lineWidth = 2.2;
      const seg = (a0, a1) => { c.beginPath(); c.arc(0, 0, 19, a0, a1); c.arc(0, 0, 11, a1, a0, true); c.closePath(); filled ? c.fill() : c.stroke(); };
      seg(Math.PI * 0.62, Math.PI * 1.18);  // 左翅
      seg(Math.PI * 1.28, Math.PI * 1.72);  // 尾
      seg(Math.PI * 1.82, Math.PI * 2.38);  // 右翅
      c.beginPath(); c.arc(0, 1, 8, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(-3, 8); c.lineTo(0, 14); c.lineTo(3, 8); c.closePath(); c.fill();
      c.fillStyle = C.navy; c.beginPath(); c.arc(-3, 0, 1.4, 0, 6.3); c.arc(3, 0, 1.4, 0, 6.3); c.fill();
      c.restore();
    };
    for (let i = 0; i < 13; i++) crest(50 + (i + r() * 0.5) * (w - 100) / 13, h * (0.3 + r() * 0.45), 0.95 + r() * 0.25, (r() - 0.5) * 0.5, r() < 0.6);
  });
}
function shojiTexture() {
  return canvas(256, 512, (c, w, h) => {
    c.fillStyle = C.shoji; c.fillRect(0, 0, w, h);
    c.strokeStyle = C.shojiFrame; c.lineWidth = 4;
    for (let x = 0; x <= w; x += w / 3) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = 0; y <= h; y += h / 7) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    c.lineWidth = 12; c.strokeRect(0, 0, w, h);
  });
}
function fusumaTexture(back) {
  return canvas(1024, 512, (c, w, h) => {
    const r = rng(back ? 5 : 9);
    const top = h * 0.24;
    c.fillStyle = '#b9a47c'; c.fillRect(0, 0, w, top);           // 土墙
    c.fillStyle = 'rgba(120,95,60,0.18)';
    for (let i = 0; i < 400; i++) c.fillRect(r() * w, r() * top, 2, 2);
    c.fillStyle = '#e2d6bc'; c.fillRect(0, top, w, h - top);      // 襖纸
    // 金云带（すやり霞）
    const band = (x, y, len, th) => {
      c.fillStyle = '#d9bd78'; c.strokeStyle = '#a8894a'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(x + th / 2, y); c.lineTo(x + len - th / 2, y); c.arc(x + len - th / 2, y + th / 2, th / 2, -Math.PI / 2, Math.PI / 2);
      c.lineTo(x + th / 2, y + th); c.arc(x + th / 2, y + th / 2, th / 2, Math.PI / 2, Math.PI * 1.5); c.fill(); c.stroke();
    };
    for (let i = 0; i < 7; i++) band(r() * w * 0.8 - 60, top + 20 + r() * (h - top - 60), 160 + r() * 260, 22 + r() * 14);
    // 襖框、引手
    c.fillStyle = '#3b2e25';
    c.fillRect(0, top - 6, w, 10);
    for (let i = 0; i <= 4; i++) c.fillRect(Math.min(w - 6, Math.max(0, i * w / 4 - 3)), top, 6, h - top);
    c.fillRect(0, h - 8, w, 8);
    c.fillStyle = '#2a221d';
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(i * w / 4 + (i % 2 ? 22 : w / 4 - 22), top + (h - top) * 0.55, 7, 0, 6.3); c.fill(); }
  });
}
function ceilingTexture() {
  return canvas(512, 512, (c, w, h) => {
    c.fillStyle = '#6b4f3a'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#4a3527'; c.lineWidth = 3;
    for (let x = 0; x < w; x += 42) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    c.strokeStyle = 'rgba(40,28,20,0.3)'; c.lineWidth = 1;
    const r = rng(2);
    for (let i = 0; i < 120; i++) { const x = r() * w; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.6, x + 3, h); c.stroke(); }
  });
}

// =====================================================================
// 放出来：熊手发簪旋转飘落、小熊手、一行雁、暖色光点
// =====================================================================
export function buildReleaseProps() {
  const group = new THREE.Group();
  group.name = 'props:edo';
  const R = rng(99);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const FLOOR = 0;

  const mkPool = (geo, mat, n, name) => {
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) mesh.setMatrixAt(i, _m);
    group.add(mesh);
    return { mesh, items: Array.from({ length: n }, () => ({ alive: false })), next: 0 };
  };
  const pins = mkPool(kumadeGeometry({ handle: 0.16, fanR: 0.065 }), toon('#ffffff', { vertexColors: true }), 30, 'pins');
  const rakes = mkPool(kumadeGeometry({ handle: 0.26, handleR: 0.006, fanR: 0.11, tines: 7, tineR: 0.005, handleColor: '#b89a5e' }), toon('#ffffff', { vertexColors: true }), 10, 'rakes');
  inkInstanced(pins.mesh, { thickness: 0.003 });
  inkInstanced(rakes.mesh, { thickness: 0.004 });
  // 雁
  const ggeo = gooseGeometry();
  const geese = mkPool(ggeo, new THREE.MeshBasicMaterial({ color: '#2a2e3a', side: THREE.DoubleSide }), 15, 'geese');

  // 光点
  const NM = 160;
  const mPos = new Float32Array(NM * 3), mA = new Float32Array(NM), mSize = new Float32Array(NM);
  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3).setUsage(THREE.DynamicDrawUsage));
  mgeo.setAttribute('alpha', new THREE.BufferAttribute(mA, 1).setUsage(THREE.DynamicDrawUsage));
  mgeo.setAttribute('size', new THREE.BufferAttribute(mSize, 1));
  const mmat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color('#ffc46b') }, uScale: { value: 600 } },
    vertexShader: `attribute float alpha; attribute float size; varying float vA; uniform float uScale;
      void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uColor; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float a = smoothstep(0.5, 0.0, r); a = a*a; gl_FragColor = vec4(uColor * (0.6 + 0.8*a), a * vA); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(mgeo, mmat);
  motes.frustumCulled = false;
  motes.name = 'motes';
  group.add(motes);
  const moteItems = Array.from({ length: NM }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 1, tw: 0 }));
  let moteNext = 0;

  const take = (pool) => { const it = pool.items[pool.next]; it.idx = pool.next; pool.next = (pool.next + 1) % pool.items.length; return it; };
  const side = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

  function emit(origin, dir) {
    const d = dir.clone().normalize();
    side.crossVectors(d, up); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize();
    const launch = (pool, k, speed, opts) => {
      for (let i = 0; i < k; i++) {
        const it = take(pool);
        it.alive = true; it.age = 0; it.life = opts.life + R() * 1.5; it.landed = false;
        it.p = origin.clone().addScaledVector(side, (R() - 0.5) * 0.4).add(new THREE.Vector3(0, (R() - 0.5) * 0.3, 0));
        it.v = d.clone().multiplyScalar(speed * (0.7 + R() * 0.6)).addScaledVector(side, (R() - 0.5) * 1.6).add(new THREE.Vector3(0, 0.8 + R() * 1.2, 0));
        it.rot = new THREE.Euler(R() * 6, R() * 6, R() * 6);
        it.spin = new THREE.Vector3((R() - 0.5) * 9, (R() - 0.5) * 7, (R() - 0.5) * 9);
        it.scale = opts.scale;
        it.ph = R() * 6.28;
      }
    };
    launch(pins, 7, 2.2, { life: 6.5, scale: 1.4 });
    launch(rakes, 2, 1.8, { life: 6.5, scale: 1 });
    // 雁：从画里排成一行飞出来，往上往外飞走
    for (let i = 0; i < 5; i++) {
      const it = take(geese);
      it.alive = true; it.age = -i * 0.12; it.life = 5.5;
      it.p = origin.clone().addScaledVector(side, (i - 2) * 0.25 + (R() - 0.5) * 0.05).addScaledVector(d, -Math.abs(i - 2) * 0.18);
      const out = d.clone().multiplyScalar(1.2).addScaledVector(side, (i - 2) * 0.25).add(new THREE.Vector3(0, 0.55, 0)).normalize();
      it.v = out.multiplyScalar(1.5 + R() * 0.2);
      it.ph = i * 0.6;
    }
    for (let i = 0; i < 40; i++) {
      const it = moteItems[moteNext]; moteNext = (moteNext + 1) % NM;
      it.alive = true; it.age = 0; it.life = 2.5 + R() * 3;
      it.p.copy(origin).add(new THREE.Vector3((R() - 0.5) * 0.5, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5));
      it.v.copy(d).multiplyScalar(0.4 + R() * 1.0).add(new THREE.Vector3((R() - 0.5) * 0.8, (R() - 0.2) * 0.6, (R() - 0.5) * 0.8));
      it.tw = R() * 6.28;
      it.size = 0.03 + R() * 0.05;
    }
  }

  const stepFall = (pool, dt, t) => {
    const { mesh, items } = pool;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.alive) continue;
      it.age += dt;
      if (!it.landed) {
        // 像纸片一样：阻力大、左右飘
        it.v.y -= 3.2 * dt;
        it.v.multiplyScalar(1 - 1.6 * dt);
        it.p.addScaledVector(it.v, dt);
        it.p.x += Math.sin(t * 3 + it.ph) * 0.25 * dt;
        it.p.z += Math.cos(t * 2.6 + it.ph) * 0.25 * dt;
        it.rot.x += it.spin.x * dt; it.rot.y += it.spin.y * dt; it.rot.z += it.spin.z * dt;
        if (it.p.y <= FLOOR + 0.01) { it.p.y = FLOOR + 0.01; it.landed = true; it.rot.x = 0; it.rot.z = 0; }
      }
      const fade = 1 - smooth((it.age - (it.life - 0.6)) / 0.6);
      const grow = smooth(it.age / 0.25);
      if (it.age > it.life) { it.alive = false; _m.makeScale(0, 0, 0); mesh.setMatrixAt(i, _m); continue; }
      _q.setFromEuler(it.rot);
      _s.setScalar(it.scale * fade * grow);
      _m.compose(it.p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };

  function update(dt, t) {
    stepFall(pins, dt, t);
    stepFall(rakes, dt, t);
    // 雁
    for (let i = 0; i < geese.items.length; i++) {
      const it = geese.items[i];
      if (!it.alive) continue;
      it.age += dt;
      if (it.age > it.life) { it.alive = false; _m.makeScale(0, 0, 0); geese.mesh.setMatrixAt(i, _m); continue; }
      const a = Math.max(0, it.age);
      if (it.age > 0) { it.p.addScaledVector(it.v, dt); it.v.y += 0.12 * dt; }
      const yaw = Math.atan2(it.v.x, it.v.z), pitch = -Math.atan2(it.v.y, Math.hypot(it.v.x, it.v.z)) * 0.6;
      _e.set(pitch, yaw, 0, 'YXZ'); _q.setFromEuler(_e);
      const k = smooth(a / 0.4) * (1 - smooth((it.age - it.life + 1) / 1));
      const flap = Math.sin(t * 9 + it.ph);
      _s.set(0.28 * k, 0.1 * flap * k + 0.01, 0.28 * k);
      _m.compose(it.p, _q, _s);
      geese.mesh.setMatrixAt(i, _m);
    }
    geese.mesh.instanceMatrix.needsUpdate = true;
    // 光点
    for (let i = 0; i < NM; i++) {
      const it = moteItems[i];
      if (!it.alive) { mA[i] = 0; continue; }
      it.age += dt;
      if (it.age > it.life) { it.alive = false; mA[i] = 0; continue; }
      it.v.multiplyScalar(1 - 0.9 * dt);
      it.v.y += 0.12 * dt;
      it.p.addScaledVector(it.v, dt);
      it.p.x += Math.sin(t * 1.3 + it.tw) * 0.05 * dt;
      mPos[i * 3] = it.p.x; mPos[i * 3 + 1] = it.p.y; mPos[i * 3 + 2] = it.p.z;
      const f = smooth(it.age / 0.3) * (1 - smooth((it.age - it.life + 1.2) / 1.2));
      mA[i] = f * (0.65 + 0.35 * Math.sin(t * 7 + it.tw));
      mSize[i] = it.size;
    }
    mgeo.attributes.position.needsUpdate = true;
    mgeo.attributes.alpha.needsUpdate = true;
    mgeo.attributes.size.needsUpdate = true;
  }

  return {
    group,
    emit,
    update,
    dispose() { disposeTree(group); group.removeFromParent(); },
  };
}
