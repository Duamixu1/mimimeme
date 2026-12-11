// 沙盘上的四座小楼（程序化占位，之后按 userData.slot 换 Tripo GLB）。
// 每栋楼：本地坐标原点在占地中心的地面，正门朝 +Z；宽约 0.2 m。
// 同一材质的零件合并成一个网格，再配一层「法线平滑」的墨线外壳，楼角不会断线。
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, addInkOutline, INK } from '../core/style.js';

// 地图上墨线专用粗细：取一个别人不会用到的值，style.js 会按「颜色|粗细」给它单独一份材质，
// 这样推镜头时可以只调地图的线宽，不影响别的场景。
export const MAP_INK = 0.00131;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

function clean(g) {
  let n = g.index ? g.toNonIndexed() : g;
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  return n;
}

// 凸多面体：faces 是顶点下标列表（三角或四边形），绕向自动校正
function polyGeo(verts, faces) {
  const c = new THREE.Vector3();
  verts.forEach(v => c.add(v)); c.multiplyScalar(1 / verts.length);
  const pos = [];
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), fc = new THREE.Vector3();
  for (let f of faces) {
    const a = verts[f[0]], b = verts[f[1]], cc = verts[f[2]];
    n.crossVectors(ab.subVectors(b, a), ac.subVectors(cc, a));
    fc.set(0, 0, 0); f.forEach(i => fc.add(verts[i])); fc.multiplyScalar(1 / f.length);
    if (n.dot(fc.sub(c)) < 0) f = f.slice().reverse();
    for (let i = 1; i < f.length - 1; i++) for (const k of [f[0], f[i], f[i + 1]]) pos.push(verts[k].x, verts[k].y, verts[k].z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

// 坡屋顶：屋脊沿 X，ridge = 屋脊长度（= w 是两坡顶，< w 是四坡顶）
export function roofGeo(w, d, h, ridge = Math.max(0, w - d)) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const verts = [V(-w / 2, 0, -d / 2), V(w / 2, 0, -d / 2), V(w / 2, 0, d / 2), V(-w / 2, 0, d / 2), V(-ridge / 2, h, 0), V(ridge / 2, h, 0)];
  const faces = [[3, 2, 5, 4], [1, 0, 4, 5], [0, 3, 4], [2, 1, 5], [0, 1, 2, 3]];
  if (ridge < 1e-5) { verts.pop(); return polyGeo(verts, [[3, 2, 4], [1, 0, 4], [0, 3, 4], [2, 1, 4], [0, 1, 2, 3]]); }
  return polyGeo(verts, faces);
}

// 墨线外壳：用焊接顶点后的平滑法线，楼角和贴图接缝处不会断线
export function addSmoothInk(mesh, thickness = MAP_INK) {
  const hullSrc = new THREE.BufferGeometry();
  hullSrc.setAttribute('position', mesh.geometry.attributes.position.clone());
  if (mesh.geometry.index) hullSrc.setIndex(mesh.geometry.index.clone());
  const hull = mergeVertices(hullSrc, 1e-5);
  hullSrc.dispose();
  hull.computeVertexNormals();
  const tmp = new THREE.Mesh(hull);
  const o = addInkOutline(tmp, { thickness, color: INK });
  tmp.remove(o);
  mesh.add(o);
  return o;
}

class Kit {
  constructor(seg = 8) { this.parts = {}; this.seg = seg; }
  add(key, geo, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
    _q.setFromEuler(_e.set(r[0], r[1], r[2]));
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
    const g = clean(geo.clone().applyMatrix4(_m));
    geo.dispose();
    (this.parts[key] ||= []).push(g);
    return this;
  }
  // 长方体：y 是底面高度
  box(key, w, h, d, x = 0, y = 0, z = 0, r) { return this.add(key, new THREE.BoxGeometry(w, h, d), { p: [x, y + h / 2, z], r }); }
  cyl(key, rt, rb, h, x = 0, y = 0, z = 0, seg = this.seg) { return this.add(key, new THREE.CylinderGeometry(rt, rb, h, seg), { p: [x, y + h / 2, z] }); }
  // 拱门：竖向矩形 + 半圆顶，贴在立面上（朝 +Z）
  arch(key, w, h, x, y, z, depth = 0.002) {
    const hr = Math.max(0, h - w / 2);
    if (hr > 0) this.box(key, w, hr, depth, x, y, z);
    return this.add(key, new THREE.CylinderGeometry(w / 2, w / 2, depth, 10, 1, false, 0, Math.PI), { p: [x, y + hr, z], r: [Math.PI / 2, 0, -Math.PI / 2] });
  }
  build(palette, { ink = MAP_INK } = {}) {
    const group = new THREE.Group();
    const materials = {};
    for (const key in this.parts) {
      const geo = mergeGeometries(this.parts[key], false);
      this.parts[key].forEach(g => g.dispose());
      const mat = materials[key] || (materials[key] = toon(palette[key] || '#ff00ff'));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = key;
      group.add(mesh);
      if (ink && !palette._noInk?.includes(key)) addSmoothInk(mesh, ink);
    }
    this.parts = {};
    return { group, materials };
  }
}

// ---------------- 四栋楼 ----------------
// 返回 { group, materials, entrance: Vector3（门洞中心，本地）, height, size: [w, d] }

// 东京国立博物馆本馆：帝冠样式，米色石墙 + 大四坡瓦顶 + 正中凸出的唐破风门廊，门前左侧水池
function tokyo(q) {
  const k = new Kit(q.seg);
  const W = 0.19, D = 0.075, H = 0.046, Y0 = 0.004;
  k.box('plate', 0.23, 0.004, 0.17, 0, 0, 0.02);
  k.box('stone', W + 0.008, 0.006, D + 0.008, 0, Y0, 0);
  k.box('wall', W, H, D, 0, Y0 + 0.006, 0);
  // 两层窗
  for (let row = 0; row < 2; row++) for (let i = 0; i < 10; i++) {
    const x = -0.084 + i * 0.0187;
    if (row === 0 && Math.abs(x) < 0.04) continue;
    k.box('dark', 0.009, 0.011, 0.002, x, Y0 + 0.012 + row * 0.019, D / 2);
  }
  k.box('stone', W + 0.006, 0.0035, D + 0.006, 0, Y0 + 0.006 + H, 0);       // 檐下石带
  const RY = Y0 + 0.006 + H + 0.0035;
  k.add('roof', roofGeo(W + 0.03, D + 0.03, 0.034, W - D - 0.01), { p: [0, RY, 0] });
  k.box('roofDark', W - D + 0.002, 0.004, 0.006, 0, RY + 0.031, 0);           // 屋脊
  // 门廊
  const PZ = D / 2 + 0.017, PW = 0.074, PD = 0.034, PH = 0.03;
  k.box('wall', PW, PH, PD, 0, Y0 + 0.006, PZ);
  for (const x of [-0.024, 0, 0.024]) k.box('dark', 0.016, 0.02, 0.002, x, Y0 + 0.006, PZ + PD / 2);
  k.add('roof', roofGeo(PD + 0.016, PW + 0.02, 0.024, PD + 0.016), { p: [0, Y0 + 0.006 + PH, PZ + 0.004], r: [0, Math.PI / 2, 0] });
  k.add('wall', roofGeo(0.002, PW - 0.004, 0.019, 0.002), { p: [0, Y0 + 0.006 + PH + 0.001, PZ + PD / 2 + 0.008], r: [0, Math.PI / 2, 0] });
  k.box('stone', 0.06, 0.003, 0.016, 0, Y0, PZ + PD / 2 + 0.008);            // 台阶
  // 门前水池和修剪的灌木
  k.cyl('stone', 0.034, 0.034, 0.003, -0.062, Y0, 0.082, 20);
  k.cyl('water', 0.029, 0.029, 0.0034, -0.062, Y0, 0.082, 20);
  for (const [x, z, r] of [[0.074, 0.074, 0.015], [0.094, 0.09, 0.012], [0.064, 0.096, 0.009]]) k.add('green', new THREE.SphereGeometry(r, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), { p: [x, Y0, z], s: [1, 0.55, 1] });
  const b = k.build({ plate: '#efe5cf', stone: '#cbbfa6', wall: '#ddd1b6', dark: '#5a4a3e', roof: '#6b3f35', roofDark: '#3f2620', water: '#7fa9b2', green: '#6f9a4e', _noInk: ['dark', 'water'] });
  return { ...b, entrance: new THREE.Vector3(0, Y0 + 0.016, PZ + PD / 2), height: RY + 0.036, size: [0.23, 0.17] };
}

// 首尔国立中央博物馆：极长的白色横向体量，正中挖空的「开放广场」，顶上圆盘，左端玻璃，门前右侧水池和青瓷色亭子
function seoul(q) {
  const k = new Kit(q.seg);
  const Y0 = 0.004, H = 0.038, D = 0.058;
  k.box('plate', 0.32, 0.004, 0.13, 0, 0, 0.02);
  k.box('glass', 0.04, 0.032, D - 0.004, -0.13, Y0, 0);
  k.box('white', 0.11, H, D, -0.055, Y0, 0);
  k.box('white', 0.1, H, D, 0.1, Y0, 0);
  k.box('white', 0.25, 0.008, D, 0.025, Y0 + H, 0);                  // 横跨的顶板
  k.box('shade', 0.05, 0.003, D - 0.002, 0.025, Y0 + H - 0.003, 0);   // 广场顶棚底面
  k.box('glass', 0.05, H - 0.003, 0.004, 0.025, Y0, -D / 2 + 0.006); // 广场里的玻璃墙
  for (const y of [0.014, 0.027]) for (const [x, w] of [[-0.055, 0.11], [0.1, 0.1]]) k.box('shade', w, 0.0012, 0.0015, x, Y0 + y, D / 2);
  k.cyl('shade', 0.022, 0.022, 0.004, 0.025, Y0 + H + 0.008, -0.004, 24);  // 屋顶圆盘
  k.box('stone', 0.07, 0.003, 0.03, 0.025, Y0, D / 2 + 0.012);         // 广场前台阶
  // 水池 + 亭子
  const px = 0.1, pz = 0.065;
  k.cyl('stone', 0.038, 0.038, 0.003, px, Y0, pz, 20);
  k.cyl('water', 0.033, 0.033, 0.0034, px, Y0, pz, 20);
  k.cyl('red', 0.012, 0.012, 0.004, px + 0.012, Y0, pz - 0.004, 6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.cyl('red', 0.0012, 0.0012, 0.012, px + 0.012 + Math.cos(a) * 0.009, Y0 + 0.004, pz - 0.004 + Math.sin(a) * 0.009, 5); }
  k.add('jade', new THREE.ConeGeometry(0.017, 0.012, 6), { p: [px + 0.012, Y0 + 0.022, pz - 0.004] });
  k.add('gold', new THREE.SphereGeometry(0.0022, 6, 4), { p: [px + 0.012, Y0 + 0.029, pz - 0.004] });
  const b = k.build({ plate: '#efe5cf', white: '#eeece4', shade: '#8d8f8c', glass: '#6ea5b3', stone: '#cfc8b8', water: '#7fa9b2', red: '#b8432f', jade: '#5aa58b', gold: '#d9b44a', _noInk: ['water', 'gold'] });
  return { ...b, entrance: new THREE.Vector3(0.025, Y0 + 0.017, D / 2), height: Y0 + H + 0.012, size: [0.32, 0.13] };
}

// 大英博物馆：希腊复兴式，三级台基、通长柱廊、正中凸出的八柱门廊和三角山花
function london(q) {
  const k = new Kit(q.seg);
  const Y0 = 0.004;
  k.box('plate', 0.23, 0.004, 0.15, 0, 0, 0.01);
  for (let i = 0; i < 3; i++) k.box('stone2', 0.2 - i * 0.006, 0.0025, 0.1 - i * 0.008, 0, Y0 + i * 0.0025, 0.004 - i * 0.002);
  const Y1 = Y0 + 0.0075, CH = 0.04;
  k.box('stone', 0.19, CH + 0.006, 0.058, 0, Y1, -0.02);                   // 主体
  for (const x of [-0.078, -0.06, 0.06, 0.078]) k.box('dark', 0.007, 0.013, 0.002, x, Y1 + 0.012, 0.009);
  k.box('dark', 0.022, 0.024, 0.002, 0, Y1, 0.009);                         // 大门
  // 两翼柱廊
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.cyl('stone', 0.0028, 0.0032, CH, s * (0.058 + i * 0.012), Y1, 0.018);
  // 中央门廊 8 柱
  for (let i = 0; i < 8; i++) k.cyl('stone', 0.0031, 0.0036, CH, -0.0455 + i * 0.013, Y1, 0.034);
  k.box('stone', 0.19, 0.006, 0.03, 0, Y1 + CH, 0.017);                    // 檐部（两翼）
  k.box('stone', 0.104, 0.007, 0.026, 0, Y1 + CH, 0.033);                  // 檐部（门廊）
  k.box('shade', 0.104, 0.0015, 0.0015, 0, Y1 + CH + 0.0035, 0.046);       // 雕带线
  k.add('stone', roofGeo(0.03, 0.11, 0.022, 0.03), { p: [0, Y1 + CH + 0.007, 0.031], r: [0, Math.PI / 2, 0] });
  k.add('shade', roofGeo(0.001, 0.088, 0.016, 0.001), { p: [0, Y1 + CH + 0.0085, 0.0465], r: [0, Math.PI / 2, 0] }); // 山花里的浮雕
  k.add('roof', roofGeo(0.19, 0.06, 0.012), { p: [0, Y1 + CH + 0.006, -0.02] });
  const b = k.build({ plate: '#efe5cf', stone: '#ddd6c6', stone2: '#c9c1ae', dark: '#4e463e', shade: '#a59c88', roof: '#8a8984', _noInk: ['dark'] });
  return { ...b, entrance: new THREE.Vector3(0, Y1 + 0.012, 0.03), height: Y1 + CH + 0.03, size: [0.23, 0.15] };
}

// 大都会艺术博物馆第五大道立面：中央三拱门 + 四对科林斯柱（柱顶是没雕完的石块），宽台阶，两翼拱窗
function newyork(q) {
  const k = new Kit(q.seg);
  const Y0 = 0.004, CW = 0.084, CD = 0.06, CH = 0.058;
  k.box('plate', 0.23, 0.004, 0.15, 0, 0, 0.02);
  k.box('lime', CW, CH, CD, 0, Y0, -0.005);
  k.box('lime2', CW + 0.004, 0.004, CD + 0.004, 0, Y0 + CH, -0.005);       // 檐口
  for (const s of [-1, 1]) {
    k.box('lime', 0.065, 0.044, 0.056, s * 0.074, Y0, -0.01);
    k.box('lime2', 0.067, 0.003, 0.058, s * 0.074, Y0 + 0.044, -0.01);
    for (const x of [0.058, 0.09]) k.arch('dark', 0.009, 0.02, s * x, Y0 + 0.012, 0.0185);
  }
  for (const x of [-0.025, 0, 0.025]) k.arch('dark', 0.014, 0.03, x, Y0 + 0.012, 0.0255);
  // 四对柱子 + 柱顶石块
  for (const x of [-0.037, -0.0125, 0.0125, 0.037]) {
    k.box('lime2', 0.012, 0.008, 0.01, x, Y0 + 0.004, 0.031);
    for (const dx of [-0.003, 0.003]) k.cyl('lime', 0.0024, 0.0027, 0.038, x + dx, Y0 + 0.012, 0.031);
    k.box('lime2', 0.012, 0.004, 0.01, x, Y0 + 0.05, 0.031);
    k.box('lime', 0.009, 0.01, 0.008, x, Y0 + 0.054, 0.031);
  }
  // 台阶
  for (let i = 0; i < 4; i++) k.box('lime2', 0.11 - i * 0.004, 0.003, 0.03 - i * 0.006, 0, Y0 + i * 0.003, 0.045 - i * 0.003);
  const b = k.build({ plate: '#efe5cf', lime: '#e6dac2', lime2: '#cdbfa3', dark: '#463d36', _noInk: ['dark'] });
  return { ...b, entrance: new THREE.Vector3(0, Y0 + 0.022, 0.026), height: Y0 + CH + 0.004, size: [0.23, 0.15] };
}

const BUILDERS = { tokyo, seoul, london, newyork };

export function buildMuseum(city, { quality = 'high' } = {}) {
  const q = { seg: quality === 'low' ? 6 : 10 };
  const b = BUILDERS[city](q);
  b.group.name = 'museum:' + city;
  return b;
}

// 实例化网格用的墨线材质（style.js 的描边材质不支持 instancing）
export function instancedInkMaterial(thickness = MAP_INK, color = INK) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uThickness: { value: thickness } },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec4 p = vec4(position + normalize(normal) * uThickness, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }`,
    fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
  });
}
