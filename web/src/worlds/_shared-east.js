// 江户 / 朝鲜两个场景共用的小工具（场景师 A）：
// 固定种子随机数、按顶点色合批、实例化网格的墨线描边、带雾的墨线、虬曲枝干管道、程序化画布贴图。
// 只依赖 three 和 core/style.js，不改 style.js 的接口。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { INK } from '../core/style.js';

// ---------- 随机数 / 噪声 ----------
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
// 0..1 平滑值噪声
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---------- 变换 ----------
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
export function mat4(pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
  _e.set(rot[0] || 0, rot[1] || 0, rot[2] || 0, rot[3] || 'XYZ');
  _q.setFromEuler(_e);
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  return new THREE.Matrix4().compose(new THREE.Vector3(...pos), _q.clone(), s);
}

// ---------- 合批：多个几何体按顶点色合成一个网格，一种材质只占一个 draw call ----------
const KEEP = ['position', 'normal', 'uv', 'color'];
export function prepGeometry(geo, color, matrix) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {};
  g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (matrix) g.applyMatrix4(matrix);
  if (!g.attributes.color || color != null) {
    const c = new THREE.Color(color ?? '#ffffff');
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return g;
}
export class Batch {
  constructor() { this.parts = []; }
  // color 为 null 时保留几何体自带的顶点色
  add(geo, color, matrix) { this.parts.push(prepGeometry(geo, color, matrix)); return this; }
  get empty() { return this.parts.length === 0; }
  geometry() {
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach(p => p.dispose());
    this.parts = [];
    g.computeBoundingSphere();
    return g;
  }
  mesh(material, name) {
    const m = new THREE.Mesh(this.geometry(), material);
    if (name) m.name = name;
    return m;
  }
}
// 按函数给几何体逐顶点上色：fn(x,y,z,nx,ny,nz) → THREE.Color
export function paintVertices(geo, fn) {
  const g = geo;
  const p = g.attributes.position, nrm = g.attributes.normal;
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = fn(p.getX(i), p.getY(i), p.getZ(i), nrm ? nrm.getX(i) : 0, nrm ? nrm.getY(i) : 1, nrm ? nrm.getZ(i) : 0);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// ---------- 墨线：支持实例化网格和雾 ----------
// style.js 的 inkAll 用的描边着色器不处理 instanceMatrix，也不进雾；这里补一个同样「反向外壳法」的版本。
const _inkMats = new Map();
export function inkMaterial(color = INK, thickness = 0.006, fog = false) {
  const key = color + '|' + thickness + '|' + fog;
  if (_inkMats.has(key)) return _inkMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(color) }, uThickness: { value: thickness },
    }]),
    vertexShader: /* glsl */`
      uniform float uThickness;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = vec4(position + normalize(normal) * uThickness, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    side: THREE.BackSide,
    fog,
  });
  _inkMats.set(key, m);
  return m;
}
export function disposeInkMaterials() { _inkMats.forEach(m => m.dispose()); _inkMats.clear(); }

// 给实例化网格加描边：共用同一份 instanceMatrix，动画时自动跟随
export function inkInstanced(inst, { thickness = 0.006, color = INK, fog = false } = {}) {
  const o = new THREE.InstancedMesh(inst.geometry, inkMaterial(color, thickness, fog), inst.instanceMatrix.count);
  o.instanceMatrix = inst.instanceMatrix;
  o.count = inst.count;
  o.frustumCulled = inst.frustumCulled;
  o.name = (inst.name || 'inst') + ':ink';
  o.userData.isInk = true;
  o.renderOrder = inst.renderOrder - 1;
  o.onBeforeRender = () => { o.count = inst.count; };
  inst.userData.noInk = true;
  inst.add(o);
  return o;
}
// 带雾的墨线（朝鲜场景用：远处的墨线随雾淡出），普通网格和实例化网格都可以
export function inkTree(root, { thickness = 0.006, color = INK, fog = false } = {}) {
  const list = [];
  root.traverse(o => { if (o.isMesh && !o.userData.isInk && !o.userData.noInk) list.push(o); });
  for (const m of list) {
    if (m.isInstancedMesh) { inkInstanced(m, { thickness, color, fog }); continue; }
    const o = new THREE.Mesh(m.geometry, inkMaterial(color, thickness, fog));
    o.name = (m.name || 'mesh') + ':ink';
    o.userData.isInk = true;
    o.renderOrder = m.renderOrder - 1;
    m.add(o);
  }
}

// ---------- 画布贴图 ----------
export function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---------- 几何体 ----------
// 庑殿顶（四坡）：宽 w（x）、进深 d（z）、高 h，屋脊长 w - d*ridgeK；底面在 y=0，带出檐
export function hipRoofGeometry(w, d, h, ridgeK = 0.9) {
  const rx = Math.max(0.01, (w - d * ridgeK) / 2);
  const A = [-w / 2, 0, -d / 2], B = [w / 2, 0, -d / 2], C = [w / 2, 0, d / 2], D = [-w / 2, 0, d / 2];
  const R1 = [-rx, h, 0], R2 = [rx, h, 0];
  const tris = [
    D, C, R2, D, R2, R1, // 前坡
    B, A, R1, B, R1, R2, // 后坡
    C, B, R2,            // 右侧
    A, D, R1,            // 左侧
    A, B, C, A, C, D,    // 底
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  const uv = new Float32Array(tris.length * 2);
  for (let i = 0; i < tris.length; i++) { uv[i * 2] = (tris[i][0] / w) + 0.5; uv[i * 2 + 1] = tris[i][1] / h; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// 人字顶：屋脊沿 x，长 w，进深 d，高 h
export function gableRoofGeometry(w, d, h) {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

// 虬曲管道：沿一串点做 Catmull-Rom 曲线，半径按 radii 插值，并加树皮起伏噪声
// 返回 { geometry, curve }
export function gnarledTube(points, radii, { radial = 10, segments = 24, bumps = 0.18, seed = 0, flare = 0 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const frames = curve.computeFrenetFrames(segments, false);
  const pos = [], uv = [], idx = [];
  const len = curve.getLength();
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, P);
    const fr = t * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(fr));
    let r = radii[k] + (radii[k + 1] - radii[k]) * (fr - k);
    if (flare) r *= 1 + flare * Math.pow(Math.max(0, 1 - t * 6), 2);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const nz = noise2(Math.cos(a) * 1.7 + seed, t * len * 2.2 + seed * 3.1) - 0.5;
      const nz2 = noise2(Math.sin(a) * 3.1 + seed * 2, t * len * 5 + 7) - 0.5;
      const rr = r * (1 + bumps * (nz * 1.4 + nz2 * 0.6));
      N.copy(frames.normals[i]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[i], Math.sin(a));
      pos.push(P.x + N.x * rr, P.y + N.y * rr, P.z + N.z * rr);
      uv.push(j / radial, t * len);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = (i + 1) * (radial + 1) + j;
      idx.push(a, a + 1, b, b, a + 1, b + 1); // 法线朝外
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { geometry: g, curve };
}

// 简单的可复用对象池计时
export function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
export function smooth(x) { x = clamp01(x); return x * x * (3 - 2 * x); }
