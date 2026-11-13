// 程序化猫身：骨架布局（绑定姿势 = 站立）+ 一整张蒙皮网格（躯干、颈、头、耳、四肢、爪、尾巴合成一个 SkinnedMesh）。
// 坐标：单位米，Y 朝上，猫面朝 +Z，+X 是猫的左侧，原点在四脚中间的地面上。
// 所有骨骼在绑定姿势下旋转为单位四元数，所以「骨骼局部偏移 = 绑定姿势下的 rig 空间偏移」。
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 贴图图集分区 [u0, v0, u1, v1]
export const REGION = {
  body: [0, 0.5, 0.5, 1],
  head: [0.5, 0.5, 1, 1],
  tail: [0, 0, 0.25, 0.5],
  fleg: [0.25, 0, 0.5, 0.5],
  hleg: [0.5, 0, 0.75, 0.5],
  ear: [0.75, 0.25, 1, 0.5],
  paw: [0.75, 0, 1, 0.25],
};
const INSET = 0.015;
export function regionUV(region, u, v) {
  const [u0, v0, u1, v1] = REGION[region];
  const k = 1 - 2 * INSET;
  return [u0 + (u1 - u0) * (INSET + k * u), v0 + (v1 - v0) * (INSET + k * v)];
}

// 体型参数（1 = 标准家猫）
export const BASE_PROPS = {
  leg: 1, legT: 1, body: 1, girth: 1, flatX: 1, chest: 1, rump: 1, waist: 1, headLong: 1,
  neck: 1, neckT: 1, head: 1, headW: 1, muzzle: 1, cheeks: 1,
  ear: 1, earTall: 1, earSpread: 1, tail: 1, tailT: 1, paw: 1, tailN: 10,
};

// ---------- 骨架布局 ----------
export function makeLayout(props = {}) {
  const P = { ...BASE_PROPS, ...props };
  const L = P.leg, B = P.body, G = P.girth, F = P.flatX, H = P.head, N = P.neck;
  const Hc = 0.19 + 0.17 * (L - 1); // 躯干中轴高度
  const ly = (Hc - 0.015) / 0.175;   // 腿的竖向缩放
  const j = {};
  j.root = V(0, 0, 0);
  j.pelvis = V(0, Hc, -0.115 * B);
  j.spine1 = V(0, Hc, -0.045 * B);
  j.spine2 = V(0, Hc + 0.002, 0.025 * B);
  j.chest = V(0, Hc + 0.002, 0.085 * B);
  j.neck1 = V(0, Hc + 0.018, j.chest.z + 0.042);
  j.neck2 = V(0, j.neck1.y + 0.03 * N, j.neck1.z + 0.024 * N);
  j.head = V(0, j.neck2.y + 0.022 * N, j.neck2.z + 0.022 * N);

  const parent = {
    root: null, pelvis: 'root', spine1: 'pelvis', spine2: 'spine1', chest: 'spine2',
    neck1: 'chest', neck2: 'neck1', head: 'neck2', earL: 'head', earR: 'head',
  };
  const order = ['root', 'pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head', 'earL', 'earR'];

  // 头
  const headC = j.head.clone().add(V(0, 0.02 * H, 0.034 * H));
  const headDims = V(0.05 * H * P.headW * F, 0.0435 * H, 0.046 * H * P.headLong);

  // 耳朵基点：头表面上的方向
  const earDir = { L: V(0.5 * P.earSpread, 0.8, 0.16).normalize(), R: V(-0.5 * P.earSpread, 0.8, 0.16).normalize() };
  const shape = makeHeadShape(P);
  for (const s of ['L', 'R']) {
    const d = earDir[s];
    const r = shape.radius(d, headDims);
    j['ear' + s] = headC.clone().addScaledVector(d, r * 0.86);
  }

  // 前腿（s=L 为 +X）
  const legs = {};
  const xF = 0.036 * G * F, xH = 0.041 * G * F;
  for (const s of ['L', 'R']) {
    const sx = s === 'L' ? 1 : -1;
    const contactF = V(sx * xF, 0, j.chest.z + 0.005);
    const shoulder = V(sx * xF, Hc - 0.015, j.chest.z + 0.03);
    const elbow = V(sx * xF, 0.098 * ly, j.chest.z - 0.017);
    const wrist = V(sx * xF, 0.032 * Math.sqrt(ly), contactF.z - 0.002);
    j['upperArm' + s] = shoulder; j['foreArm' + s] = elbow; j['fpaw' + s] = wrist;
    parent['upperArm' + s] = 'chest'; parent['foreArm' + s] = 'upperArm' + s; parent['fpaw' + s] = 'foreArm' + s;
    order.push('upperArm' + s, 'foreArm' + s, 'fpaw' + s);
    legs['f' + s] = { contact: contactF, a: 'upperArm' + s, b: 'foreArm' + s, c: 'fpaw' + s, parent: 'chest', pole: V(0, -0.3, -1).normalize() };

    const contactH = V(sx * xH, 0, j.pelvis.z - 0.013);
    const hip = V(sx * xH, Hc - 0.01, j.pelvis.z - 0.005);
    const knee = V(sx * xH * 1.04, 0.115 * ly, j.pelvis.z + 0.035);
    const hock = V(sx * xH, 0.072 * ly, j.pelvis.z - 0.047);
    const ankle = V(sx * xH, 0.02, contactH.z - 0.014);
    j['thigh' + s] = hip; j['shin' + s] = knee; j['meta' + s] = hock; j['hpaw' + s] = ankle;
    parent['thigh' + s] = 'pelvis'; parent['shin' + s] = 'thigh' + s; parent['meta' + s] = 'shin' + s; parent['hpaw' + s] = 'meta' + s;
    order.push('thigh' + s, 'shin' + s, 'meta' + s, 'hpaw' + s);
    legs['h' + s] = { contact: contactH, a: 'thigh' + s, b: 'shin' + s, c: 'meta' + s, d: 'hpaw' + s, parent: 'pelvis', pole: V(0, -0.25, 1).normalize() };
  }

  // 尾巴：绑定姿势沿 -Z 伸直
  const tailN = P.tailN;
  const tailLen = 0.27 * P.tail;
  const seg = tailLen / tailN;
  const tail0 = V(0, Hc + 0.028 * G, j.pelvis.z - 0.066 * B * P.rump);
  for (let i = 0; i < tailN; i++) {
    const name = 'tail' + i;
    j[name] = tail0.clone().add(V(0, 0, -seg * i));
    parent[name] = i === 0 ? 'pelvis' : 'tail' + (i - 1);
    order.push(name);
  }
  const tailR = (f) => (0.0165 - 0.0055 * f) * P.tailT;

  return { P, Hc, joints: j, parent, order, legs, headC, headDims, shape, earDir, tail: { n: tailN, seg, len: tailLen, radius: tailR } };
}

// ---------- 头形：椭球 + 高斯凸起（脸颊、口鼻、胡须垫、下巴、眼窝） ----------
export function makeHeadShape(P) {
  const bumps = [
    // [方向, 幅度, 宽度]
    [V(0.72, -0.48, 0.5), 0.10 * P.cheeks, 0.10],
    [V(-0.72, -0.48, 0.5), 0.10 * P.cheeks, 0.10],
    [V(0, -0.34, 0.94), 0.2 * P.muzzle, 0.045],
    [V(0.25, -0.42, 0.87), 0.1 * P.muzzle, 0.03],
    [V(-0.25, -0.42, 0.87), 0.1 * P.muzzle, 0.03],
    [V(0, -0.72, 0.69), 0.05, 0.03],
    [V(0.42, 0.14, 0.9), -0.06, 0.018],
    [V(-0.42, 0.14, 0.9), -0.06, 0.018],
    [V(0, 1, 0), -0.06, 0.12],
    [V(0, 0.1, 1), -0.03, 0.015],
    [V(0, -0.35, -0.94), 0.05, 0.12],
    [V(0, 0.55, 0.83), 0.03, 0.05],
  ].map(([d, a, w]) => [d.normalize(), a, w]);
  return {
    radius(d, dims) {
      const r0 = 1 / Math.sqrt((d.x / dims.x) ** 2 + (d.y / dims.y) ** 2 + (d.z / dims.z) ** 2);
      let k = 1;
      for (const [c, a, w] of bumps) k += a * Math.exp((d.dot(c) - 1) / w);
      return r0 * k;
    },
  };
}

// ---------- 网格拼装 ----------
class GeoBuilder {
  constructor(boneIndex) {
    this.boneIndex = boneIndex;
    this.pos = []; this.uv = []; this.si = []; this.sw = []; this.idx = []; this.parts = [];
  }
  // rows 行 × (cols+1) 列（列方向闭合，接缝处顶点重复）
  // inkRow(i) 返回 false 的行不进描边外壳（埋在身体里的腿根、尾根等，否则外壳会从皮肤下透出来）
  grid(rows, cols, fn, inkRow = null) {
    const base = this.pos.length / 3;
    const triStart = this.idx.length;
    for (let i = 0; i < rows; i++) {
      for (let k = 0; k <= cols; k++) {
        const { p, uv, w } = fn(i, k);
        this.pos.push(p.x, p.y, p.z);
        this.uv.push(uv[0], uv[1]);
        const ws = w.slice(0, 4);
        let sum = 0; ws.forEach(e => (sum += e[1]));
        for (let q = 0; q < 4; q++) {
          if (q < ws.length) { this.si.push(this.boneIndex[ws[q][0]]); this.sw.push(ws[q][1] / sum); }
          else { this.si.push(0); this.sw.push(0); }
        }
      }
    }
    const C = cols + 1;
    for (let i = 0; i < rows - 1; i++) {
      for (let k = 0; k < cols; k++) {
        const a = base + i * C + k, b = a + 1, c = a + C, d = c + 1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    this.parts.push({ v0: base, v1: base + rows * C, t0: triStart, t1: this.idx.length, C, rows, inkRow });
  }
  build() {
    const pos = this.pos, idx = this.idx;
    // 每个部件按有符号体积确定朝外
    for (const part of this.parts) {
      let cx = 0, cy = 0, cz = 0;
      const nv = part.v1 - part.v0;
      for (let v = part.v0; v < part.v1; v++) { cx += pos[v * 3]; cy += pos[v * 3 + 1]; cz += pos[v * 3 + 2]; }
      cx /= nv; cy /= nv; cz /= nv;
      let vol = 0;
      for (let t = part.t0; t < part.t1; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ax = pos[a] - cx, ay = pos[a + 1] - cy, az = pos[a + 2] - cz;
        const bx = pos[b] - cx, by = pos[b + 1] - cy, bz = pos[b + 2] - cz;
        const qx = pos[c] - cx, qy = pos[c + 1] - cy, qz = pos[c + 2] - cz;
        vol += ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx);
      }
      if (vol < 0) for (let t = part.t0; t < part.t1; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(idx);
    g.computeVertexNormals();
    for (const part of this.parts) weldNormals(g, part.v0, part.v1);
    g.computeBoundingSphere();
    // 描边用的索引子集
    const ink = [];
    for (const part of this.parts) {
      for (let t = part.t0; t < part.t1; t += 3) {
        if (part.inkRow) {
          const row = Math.floor((idx[t] - part.v0) / part.C);
          if (!part.inkRow(row) || !part.inkRow(row + 1)) continue;
        }
        ink.push(idx[t], idx[t + 1], idx[t + 2]);
      }
    }
    g.userData.inkIndex = ink;
    return g;
  }
}

// 同一位置的顶点共享法线（接缝、极点），描边外壳才不会裂开
export function weldNormals(g, v0 = 0, v1 = g.attributes.position.count) {
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  const map = new Map();
  for (let v = v0; v < v1; v++) {
    const key = Math.round(p[v * 3] * 1e5) + ',' + Math.round(p[v * 3 + 1] * 1e5) + ',' + Math.round(p[v * 3 + 2] * 1e5);
    let e = map.get(key);
    if (!e) { e = { list: [], x: 0, y: 0, z: 0 }; map.set(key, e); }
    e.list.push(v); e.x += n[v * 3]; e.y += n[v * 3 + 1]; e.z += n[v * 3 + 2];
  }
  for (const e of map.values()) {
    if (e.list.length < 2) continue;
    const l = Math.hypot(e.x, e.y, e.z) || 1;
    for (const v of e.list) { n[v * 3] = e.x / l; n[v * 3 + 1] = e.y / l; n[v * 3 + 2] = e.z / l; }
  }
  g.attributes.normal.needsUpdate = true;
}

function crScalar(vals, x) {
  const n = vals.length;
  if (n === 1) return vals[0];
  x = Math.max(0, Math.min(n - 1, x));
  const i = Math.min(n - 2, Math.floor(x));
  const t = x - i;
  const p0 = vals[Math.max(0, i - 1)], p1 = vals[i], p2 = vals[i + 1], p3 = vals[Math.min(n - 1, i + 2)];
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 关节链上的连续参数 σ → 骨骼权重（关节处两根骨各一半，平滑过渡）
function chainWeights(sigma, bones, blend) {
  const n = bones.length;
  const x = sigma - 0.5;
  const k = Math.floor(x);
  if (k < 0) return [[bones[0], 1]];
  if (k >= n - 1) return [[bones[n - 1], 1]];
  const f = x - k;
  const h = blend / 2;
  const w1 = smooth(0.5 - h, 0.5 + h, f);
  if (w1 <= 0.001) return [[bones[k], 1]];
  if (w1 >= 0.999) return [[bones[k + 1], 1]];
  return [[bones[k], 1 - w1], [bones[k + 1], w1]];
}

function projectSigma(p, joints) {
  let best = Infinity, sigma = 0;
  const ab = new THREE.Vector3(), ap = new THREE.Vector3(), q = new THREE.Vector3();
  for (let k = 0; k < joints.length - 1; k++) {
    ab.subVectors(joints[k + 1], joints[k]);
    ap.subVectors(p, joints[k]);
    let t = ap.dot(ab) / ab.lengthSq();
    const lo = k === 0 ? -5 : 0, hi = k === joints.length - 2 ? 5 : 1;
    t = Math.max(lo, Math.min(hi, t));
    q.copy(joints[k]).addScaledVector(ab, t);
    const d = q.distanceToSquared(p);
    if (d < best - 1e-12) { best = d; sigma = k + t; }
  }
  if (joints.length === 1) sigma = 0;
  return sigma;
}

// 放样：沿曲线生成截面（椭圆，上下半径可不同），两端可圆滑收口
// radii: 每个控制点 [rx, rN+, rN-]（N = T×X：躯干上为上方、向下的腿为前方、向后的尾巴为下方）
export function loft(gb, o) {
  const curve = new THREE.CatmullRomCurve3(o.points, false, 'centripetal');
  const n = o.points.length;
  const len = curve.getLength();
  const rings = o.rings, segs = o.segs;
  const rx = o.radii.map(r => r[0]), rt = o.radii.map(r => r[1]), rb = o.radii.map(r => r[2]);
  const X = V(1, 0, 0);
  const C = new THREE.Vector3(), T = new THREE.Vector3(), Bv = new THREE.Vector3(), Nv = new THREE.Vector3();
  const ringData = [];
  for (let i = 0; i < rings; i++) {
    const u = i / (rings - 1);
    const t = curve.getUtoTmapping(u);
    curve.getPoint(t, C);
    curve.getTangent(t, T).normalize();
    Bv.copy(X).addScaledVector(T, -T.x).normalize();
    Nv.crossVectors(T, Bv).normalize();
    const kx = t * (n - 1);
    const dS = u * len, dE = (1 - u) * len;
    let f = 1;
    if (o.capStart && dS < o.capStart) f *= Math.sqrt(Math.max(0, 1 - (1 - dS / o.capStart) ** 2));
    if (o.capEnd && dE < o.capEnd) f *= Math.sqrt(Math.max(0, 1 - (1 - dE / o.capEnd) ** 2));
    const sig = o.joints ? projectSigma(C, o.joints) : 0;
    const w = o.joints ? chainWeights(sig, o.bones, o.blend ?? 0.9) : [[o.bone, 1]];
    ringData.push({ C: C.clone(), B: Bv.clone(), N: Nv.clone(), rx: crScalar(rx, kx) * f, rt: crScalar(rt, kx) * f, rb: crScalar(rb, kx) * f, u, w });
  }
  const P = new THREE.Vector3();
  const fx = o.flatX ?? 1;
  gb.grid(rings, segs, (i, k) => {
    const r = ringData[i];
    const phi = (k / segs) * Math.PI * 2;
    const s = Math.sin(phi), c = -Math.cos(phi);
    let rad = 1;
    if (o.shapeFn) rad = o.shapeFn(phi, r.u);
    const ry = c > 0 ? r.rt : r.rb;
    P.copy(r.C).addScaledVector(r.B, r.rx * s * fx * rad).addScaledVector(r.N, ry * c * rad);
    return { p: P, uv: regionUV(o.region, k / segs, r.u), w: r.w };
  }, (o.inkFrom || o.inkTo) ? (i) => { const u = ringData[Math.min(i, rings - 1)].u; return u >= (o.inkFrom || 0) && u <= (o.inkTo ?? 1); } : null);
  return { curve, length: len };
}

// 弧长分数：曲线上第 k 个控制点处
export function arcFractionAt(curve, k) {
  const n = curve.points.length;
  const lengths = curve.getLengths(400);
  const idx = Math.round((k / (n - 1)) * 400);
  return lengths[idx] / lengths[400];
}

// ---------- 整猫网格 ----------
export function buildCatGeometry(layout, boneIndex) {
  const { P, joints: j, Hc } = layout;
  const G = P.girth, F = P.flatX, B = P.body, T = P.legT;
  const gb = new GeoBuilder(boneIndex);
  const pz = j.pelvis.z;
  const R = (a, b, c) => [a * G, b * G, c * G];

  // 躯干 + 颈：从臀部末端到头里
  const ch = P.chest, rp = P.rump, wa = P.waist, nt = P.neckT;
  const torsoPts = [
    V(0, Hc - 0.008, pz - 0.084 * B * rp),
    V(0, Hc - 0.004, pz - 0.05 * B),
    V(0, Hc - 0.003, pz + 0.004),
    V(0, Hc - 0.006, -0.025 * B),
    V(0, Hc - 0.008, 0.058 * B),
    V(0, Hc + 0.0, j.chest.z + 0.03),
    V(0, Hc + 0.026, j.neck1.z + 0.008),
    V(0, j.neck2.y + 0.002, j.neck2.z + 0.006),
    V(0, j.head.y + 0.012, j.head.z + 0.018),
  ];
  const torsoR = [
    R(0.058 * rp, 0.055 * rp, 0.058 * rp),
    R(0.068 * rp, 0.062 * rp, 0.066 * rp),
    R(0.071 * rp, 0.063 * rp, 0.072 * rp),
    R(0.060 * wa, 0.058 * wa, 0.062 * wa),
    R(0.066 * ch, 0.062 * ch, 0.082 * ch),
    R(0.058 * ch, 0.056, 0.07 * ch),
    [0.043 * nt, 0.042 * nt, 0.048 * nt],
    [0.038 * nt, 0.037 * nt, 0.04 * nt],
    [0.033 * nt, 0.032 * nt, 0.032 * nt],
  ];
  const torso = loft(gb, {
    points: torsoPts, radii: torsoR, rings: 36, segs: 18, region: 'body', flatX: F,
    capStart: 0.045 * rp, capEnd: 0.02, inkTo: 0.94,
    joints: ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'].map(n => j[n]),
    bones: ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'], blend: 1,
  });
  layout.torsoCurve = torso.curve;
  layout.torsoRadii = torsoR;
  layout.collarV = arcFractionAt(torso.curve, 6.15);

  // 头
  const hd = layout.headDims, hc = layout.headC, shape = layout.shape;
  const HR = 20, HC = 28;
  const d = new THREE.Vector3(), p = new THREE.Vector3();
  gb.grid(HR, HC, (i, k) => {
    const th = (i / (HR - 1)) * Math.PI;
    const az = (k / HC) * Math.PI * 2 - Math.PI; // 接缝在脑后
    d.set(Math.sin(th) * Math.sin(az), Math.cos(th), Math.sin(th) * Math.cos(az));
    const r = shape.radius(d, hd);
    p.copy(hc).addScaledVector(d, r);
    return { p, uv: regionUV('head', k / HC, 1 - i / (HR - 1)), w: [['head', 1]] };
  });

  // 耳朵：月牙截面向上收尖，正面内凹
  for (const s of ['L', 'R']) earGeometry(gb, layout, s);

  // 腿
  for (const s of ['L', 'R']) {
    const sh = j['upperArm' + s], el = j['foreArm' + s], wr = j['fpaw' + s];
    const sx = s === 'L' ? 1 : -1;
    const shTop = sh.clone().add(V(-sx * 0.012, 0.03, -0.02));
    loft(gb, {
      points: [shTop, sh, el, wr, wr.clone().add(V(0, -0.008, 0.002))],
      radii: [[0.02 * T, 0.024 * T, 0.024 * T], [0.028 * T, 0.033 * T, 0.03 * T], [0.0185 * T, 0.018 * T, 0.021 * T], [0.0125 * T, 0.0125 * T, 0.012 * T], [0.012 * T, 0.012 * T, 0.012 * T]],
      rings: 15, segs: 12, region: 'fleg', capStart: 0.02, capEnd: 0.012, inkFrom: 0.2,
      joints: [shTop, sh, el, wr], bones: ['chest', 'upperArm' + s, 'foreArm' + s, 'fpaw' + s], blend: 0.9,
    });
    const c = layout.legs['f' + s].contact;
    const pw = P.paw;
    loft(gb, {
      points: [wr.clone().add(V(0, 0.004, -0.002)), c.clone().add(V(0, 0.017, -0.004)), c.clone().add(V(0, 0.0125, 0.011 * pw)), c.clone().add(V(0, 0.0105, 0.026 * pw))],
      radii: [[0.0125 * T, 0.0125 * T, 0.0125 * T], [0.0135 * pw, 0.012 * pw, 0.012 * pw], [0.0165 * pw, 0.0098 * pw, 0.0098 * pw], [0.015 * pw, 0.0085 * pw, 0.0095 * pw]],
      rings: 11, segs: 12, region: 'paw', capStart: 0.006, capEnd: 0.016 * pw, bone: 'fpaw' + s, inkFrom: 0.15,
    });

    const hp = j['thigh' + s], kn = j['shin' + s], hk = j['meta' + s], an = j['hpaw' + s];
    const hipTop = hp.clone().add(V(-sx * 0.014, 0.03, 0.012));
    loft(gb, {
      points: [hipTop, hp, kn, hk, an, an.clone().add(V(0, -0.006, 0.002))],
      radii: [[0.026 * T, 0.03 * T, 0.027 * T], [0.038 * T, 0.048 * T, 0.042 * T], [0.02 * T, 0.021 * T, 0.022 * T], [0.0115 * T, 0.011 * T, 0.0125 * T], [0.011 * T, 0.011 * T, 0.0105 * T], [0.0105 * T, 0.0105 * T, 0.0105 * T]],
      rings: 18, segs: 12, region: 'hleg', capStart: 0.025, capEnd: 0.01, inkFrom: 0.24,
      joints: [hipTop, hp, kn, hk, an], bones: ['pelvis', 'thigh' + s, 'shin' + s, 'meta' + s, 'hpaw' + s], blend: 0.8,
    });
    const ch2 = layout.legs['h' + s].contact;
    loft(gb, {
      points: [an.clone().add(V(0, 0.004, -0.002)), ch2.clone().add(V(0, 0.014, -0.008)), ch2.clone().add(V(0, 0.0115, 0.008 * pw)), ch2.clone().add(V(0, 0.0098, 0.024 * pw))],
      radii: [[0.011 * T, 0.011 * T, 0.011 * T], [0.0125 * pw, 0.011 * pw, 0.0105 * pw], [0.0152 * pw, 0.009 * pw, 0.009 * pw], [0.014 * pw, 0.008 * pw, 0.0088 * pw]],
      rings: 11, segs: 12, region: 'paw', capStart: 0.006, capEnd: 0.015 * pw, bone: 'hpaw' + s, inkFrom: 0.15,
    });
  }

  // 尾巴
  const tn = layout.tail.n;
  const tj = [];
  for (let i = 0; i < tn; i++) tj.push(j['tail' + i]);
  const tailStart = tj[0].clone().add(V(0, -0.012, 0.036));
  const tip = tj[tn - 1].clone().add(V(0, 0, -layout.tail.seg));
  const tpts = [tailStart, ...tj, tip];
  const tr = tpts.map((_, i) => { const f = Math.max(0, (i - 1) / tn); const r = layout.tail.radius(f); return [r, r, r]; });
  tr[0] = [0.02 * P.tailT, 0.02 * P.tailT, 0.02 * P.tailT];
  loft(gb, {
    points: tpts, radii: tr, rings: 28, segs: 10, region: 'tail', capStart: 0.012, capEnd: 0.013 * P.tailT, inkFrom: 0.1,
    joints: [tailStart, ...tj], bones: ['pelvis', ...tj.map((_, i) => 'tail' + i)], blend: 1,
  });

  return gb.build();
}

function earGeometry(gb, layout, s) {
  const { P, joints: j, headC } = layout;
  const sx = s === 'L' ? 1 : -1;
  const H = 0.06 * P.ear * P.earTall, W = 0.029 * P.ear, D = 0.013 * P.ear;
  const base = j['ear' + s];
  // 耳朵自身坐标：up 竖直略外倾，front 朝前略外
  const dir = layout.earDir[s];
  const up = dir.clone().lerp(V(0, 1, 0), 0.45).normalize();
  const front = V(sx * 0.42, 0, 1).normalize();
  front.addScaledVector(up, -front.dot(up)).normalize();
  const side = new THREE.Vector3().crossVectors(up, front); // 指向 +X 侧（对左耳是外侧）
  const ROWS = 12, COLS = 16;
  const p = new THREE.Vector3();
  gb.grid(ROWS, COLS, (i, k) => {
    // i=0 是埋进头里的收口，i=1 是耳根，最后一行是耳尖
    const t = i === 0 ? 0 : (i - 1) / (ROWS - 2);
    const w = i === 0 ? 0 : W * Math.pow(1 - t, 0.8) * (1 + 0.12 * t);
    const dd = i === 0 ? 0 : D * (1 - t) + 0.0008;
    const phi = (k / COLS) * Math.PI * 2;
    const cx = Math.cos(phi);
    const xn = cx; // -1..1
    let z;
    if (phi <= Math.PI) z = -dd * (1 - xn * xn) * 0.95 - dd * 0.05; // 背面（凸）
    else z = -dd * 0.5 * (1 - xn * xn) + dd * 0.05;                    // 正面（内凹）
    const x = w * xn + sx * 0.12 * W * t; // 耳尖略向外
    const y = i === 0 ? -0.01 : t * H;
    p.copy(base).addScaledVector(side, x).addScaledVector(up, y).addScaledVector(front, z + (i === 0 ? -D * 0.3 : 0));
    return { p, uv: regionUV('ear', k / COLS, t), w: [['ear' + s, 1]] };
  }, (i) => i >= 2);
  layout['earFrame' + s] = { up, front, side, H, W };
}

// 金项圈等需要贴着颈部变形的环带：沿躯干曲线在 v 处放样一小段
export function buildBandGeometry(layout, boneIndex, v0, v1, grow = 1.08, extra = 0.0015) {
  const gb = new GeoBuilder(boneIndex);
  const curve = layout.torsoCurve;
  const n = curve.points.length;
  const R = layout.torsoRadii;
  const j = layout.joints;
  const joints = ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'].map(nm => j[nm]);
  const bones = ['pelvis', 'spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'];
  const rings = 6, segs = 24;
  const C = new THREE.Vector3(), T = new THREE.Vector3(), Bv = new THREE.Vector3(), Nv = new THREE.Vector3(), Pp = new THREE.Vector3();
  const ringData = [];
  for (let i = 0; i < rings; i++) {
    const f = i / (rings - 1);
    const u = v0 + (v1 - v0) * f;
    const t = curve.getUtoTmapping(u);
    curve.getPoint(t, C); curve.getTangent(t, T).normalize();
    Bv.set(1, 0, 0).addScaledVector(T, -T.x).normalize();
    Nv.crossVectors(T, Bv).normalize();
    const kx = t * (n - 1);
    const bulge = Math.sin(f * Math.PI) * 0.6 + 0.4;
    const fx = layout.P.flatX;
    const g = (r) => crScalar(R.map(q => q[r]), kx) * grow + extra * bulge;
    const sig = projectSigma(C, joints);
    ringData.push({ C: C.clone(), B: Bv.clone(), N: Nv.clone(), rx: g(0) * fx, rt: g(1), rb: g(2), w: chainWeights(sig, bones, 1), f });
  }
  // 两端收口：首末行半径为 0.85 倍，形成圆润边
  gb.grid(rings, segs, (i, k) => {
    const r = ringData[i];
    const phi = (k / segs) * Math.PI * 2;
    const s = Math.sin(phi), c = -Math.cos(phi);
    const e = (i === 0 || i === rings - 1) ? 0.92 : 1;
    Pp.copy(r.C).addScaledVector(r.B, r.rx * s * e).addScaledVector(r.N, (c > 0 ? r.rt : r.rb) * c * e);
    return { p: Pp, uv: [k / segs, r.f], w: r.w };
  });
  return gb.build();
}

// 贴着躯干曲线取一个表面点（用于挂坠、护身牌等）：v 弧长分数，phi 截面角（0 下方/腹侧，π 上方/背侧）
export function torsoSurfacePoint(layout, v, phi, out = new THREE.Vector3(), normalOut) {
  const curve = layout.torsoCurve;
  const n = curve.points.length;
  const t = curve.getUtoTmapping(v);
  const C = curve.getPoint(t), T = curve.getTangent(t).normalize();
  const Bv = V(1, 0, 0).addScaledVector(T, -T.x).normalize();
  const Nv = new THREE.Vector3().crossVectors(T, Bv).normalize();
  const kx = t * (n - 1);
  const R = layout.torsoRadii;
  const g = (r) => crScalar(R.map(q => q[r]), kx);
  const s = Math.sin(phi), c = -Math.cos(phi);
  out.copy(C).addScaledVector(Bv, g(0) * s * layout.P.flatX).addScaledVector(Nv, (c > 0 ? g(1) : g(2)) * c);
  if (normalOut) normalOut.copy(Bv).multiplyScalar(s).addScaledVector(Nv, c).normalize();
  return out;
}

// 头表面点
export function headSurfacePoint(layout, dir, out = new THREE.Vector3()) {
  const d = dir.clone().normalize();
  return out.copy(layout.headC).addScaledVector(d, layout.shape.radius(d, layout.headDims));
}

export function buildSkeleton(layout) {
  const bones = {}, list = [];
  for (const name of layout.order) {
    const b = new THREE.Bone();
    b.name = name;
    const par = layout.parent[name];
    const p = layout.joints[name].clone();
    if (par) { p.sub(layout.joints[par]); bones[par].add(b); }
    b.position.copy(p);
    bones[name] = b;
    list.push(b);
  }
  const boneIndex = {};
  list.forEach((b, i) => (boneIndex[b.name] = i));
  return { bones, list, boneIndex };
}
