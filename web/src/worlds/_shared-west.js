// 场景师 B（埃及、美国）共用的小工具：合并染色几何、程序化贴图、灯火光点、真猫、放出道具的发射器。
// 只依赖 three 和 core/style.js，别的场景也可以拿去用。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

// 可复现的伪随机数
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 把一个几何体变换、染上顶点色，变成可合并的非索引几何（只留 position/normal/uv/color）。
// p 位置，r 欧拉角，q 四元数（优先于 r），s 缩放（数字或数组），dir 让几何体的 +Y 轴对准这个方向。
export function part(geo, color, { p, r, q, s, dir } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.dispose();
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (q) _q.copy(q);
  else if (dir) _q.setFromUnitVectors(_up, _p.set(dir[0] ?? dir.x, dir[1] ?? dir.y, dir[2] ?? dir.z).normalize());
  else { _e.set(...(r || [0, 0, 0])); _q.setFromEuler(_e); }
  if (p && p.isVector3) _p.copy(p); else _p.set(...(p || [0, 0, 0]));
  if (typeof s === 'number') _s.setScalar(s); else _s.set(...(s || [1, 1, 1]));
  _m.compose(_p, _q, _s);
  g.applyMatrix4(_m);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.clearGroups();
  return g;
}

// 合并一组 part()，返回一个几何体
export function merge(parts) {
  const list = parts.filter(Boolean);
  const g = mergeGeometries(list, false);
  list.forEach(p => p.dispose());
  g.computeBoundingSphere();
  return g;
}

// 一个几何体沿 a→b 放置（圆柱、管子之类，几何体的 +Y 轴对准 a→b）
export function between(makeGeo, color, a, b) {
  const A = a.isVector3 ? a : new THREE.Vector3(...a);
  const B = b.isVector3 ? b : new THREE.Vector3(...b);
  const d = new THREE.Vector3().subVectors(B, A);
  const len = d.length();
  return part(makeGeo(len), color, { p: A.clone().addScaledVector(d, 0.5), dir: d });
}

// 程序化画布贴图
export function canvasTex(w, h, draw, { repeat, wrap = false, srgb = true, mipmaps = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (wrap || repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.generateMipmaps = mipmaps;
  return t;
}

// 给画布加噪点（石头、布、木头的颗粒）
export function grain(g, w, h, amount = 14, seed = 7) {
  const R = rng(seed);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (R() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// 等距柱状的环境贴图（给金属反射用，不需要 renderer）
// bands: [[0,'#top'],[0.5,'#horizon'],[1,'#bottom']]；spots: [{u,v,r,color}] 亮斑（灯火）
export function envTexture(bands, spots = []) {
  const t = canvasTex(256, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    bands.forEach(([o, c]) => grd.addColorStop(o, c));
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (const s of spots) {
      const x = s.u * w, y = s.v * h, r = s.r * w;
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, s.color); rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// 一团柔和的光点（油灯、火把、萤火）：一个 draw call，带闪烁
export function glowPoints(items, { flicker = 0.18, speed = 1 } = {}) {
  const n = items.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), phase = new Float32Array(n);
  const R = rng(91);
  items.forEach((it, i) => {
    pos.set([it.position.x, it.position.y, it.position.z], i * 3);
    _c.set(it.color || '#ffb050').multiplyScalar(it.intensity ?? 1);
    col.set([_c.r, _c.g, _c.b], i * 3);
    size[i] = it.size ?? 0.4;
    phase[i] = R() * 100;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uScale: { value: 700 }, uFlicker: { value: flicker }, uSpeed: { value: speed }, uFade: { value: 1 } },
    vertexShader: `
      attribute float size; attribute float phase; attribute vec3 color;
      uniform float uTime, uScale, uFlicker, uSpeed;
      varying vec3 vColor; varying float vF;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float t = uTime * uSpeed;
        float f = 1.0 - uFlicker + uFlicker * (0.5 + 0.5 * sin(t * 9.1 + phase) * sin(t * 5.3 + phase * 1.7));
        gl_PointSize = size * f * uScale / max(-mv.z, 0.05);
        gl_Position = projectionMatrix * mv;
        vColor = color; vF = f;
      }`,
    fragmentShader: `
      uniform float uFade;
      varying vec3 vColor; varying float vF;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(1.0 - d, 0.0), 2.2);
        gl_FragColor = vec4(vColor * a * vF * uFade, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.userData.noInk = true;
  const v2 = new THREE.Vector2();
  pts.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(v2);
    const fov = camera.isPerspectiveCamera ? camera.fov : 70;
    mat.uniforms.uScale.value = v2.y / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
  };
  pts.update = t => { mat.uniforms.uTime.value = t; };
  return pts;
}

// 程序化真猫（装饰用，不是角色师的主角猫）：一个合并网格，原点在地面，面朝 +Z。
// pose: 'curl' 蜷睡 | 'loaf' 揣手 | 'sit' 坐 | 'side' 侧躺；coat: { base, dark, light, nose }
export function catGeometry(pose = 'loaf', coat = {}) {
  const base = coat.base || '#b08850', dark = coat.dark || '#5a4028', light = coat.light || base, ear = coat.ear || '#c08070';
  const P = [];
  const ears = (hx, hy, hz, r, tilt = 0) => {
    for (const sgn of [-1, 1]) {
      P.push(part(new THREE.ConeGeometry(r * 0.55, r * 1.1, 4), dark, { p: [hx + sgn * r * 0.55, hy + r * 0.85, hz], r: [tilt, 0, -sgn * 0.3], s: [1, 1, 0.55] }));
    }
  };
  const stripes = (cx, cy, cz, rx, ry, rz, n) => {
    if (!coat.stripes) return;
    for (let i = 0; i < n; i++) {
      const z = cz - rz * 0.7 + (i / (n - 1)) * rz * 1.4;
      P.push(part(new THREE.TorusGeometry(1, 0.08, 4, 12, Math.PI), dark, { p: [cx, cy, z], r: [0, Math.PI / 2, 0], s: [rx * 1.0, ry * 1.02, 1] }));
    }
  };
  if (pose === 'curl') {
    P.push(part(new THREE.SphereGeometry(1, 14, 10), base, { p: [0, 0.085, 0], s: [0.19, 0.09, 0.16] }));
    P.push(part(new THREE.SphereGeometry(0.07, 12, 9), base, { p: [0.11, 0.09, 0.1], s: [1, 0.9, 1] }));
    P.push(part(new THREE.SphereGeometry(0.03, 8, 6), light, { p: [0.15, 0.075, 0.15] }));
    ears(0.11, 0.1, 0.09, 0.05, -0.5);
    const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.17, 0.05, -0.04), new THREE.Vector3(-0.15, 0.04, 0.13), new THREE.Vector3(0.0, 0.035, 0.18), new THREE.Vector3(0.15, 0.04, 0.17)]);
    P.push(part(new THREE.TubeGeometry(tail, 12, 0.028, 6), dark));
    stripes(0, 0.085, 0, 0.19, 0.09, 0.12, 4);
  } else if (pose === 'loaf') {
    P.push(part(new THREE.SphereGeometry(1, 14, 10), base, { p: [0, 0.1, -0.02], s: [0.11, 0.1, 0.2] }));
    P.push(part(new THREE.SphereGeometry(1, 10, 8), light, { p: [0, 0.07, 0.13], s: [0.08, 0.06, 0.08] }));
    P.push(part(new THREE.SphereGeometry(0.068, 12, 9), base, { p: [0, 0.2, 0.17] }));
    P.push(part(new THREE.SphereGeometry(0.03, 8, 6), light, { p: [0, 0.185, 0.225] }));
    ears(0, 0.21, 0.16, 0.05);
    const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, -0.2), new THREE.Vector3(0.1, 0.03, -0.12), new THREE.Vector3(0.12, 0.03, 0.04), new THREE.Vector3(0.07, 0.03, 0.14)]);
    P.push(part(new THREE.TubeGeometry(tail, 10, 0.026, 6), dark));
    stripes(0, 0.1, -0.02, 0.11, 0.1, 0.2, 5);
  } else if (pose === 'side') {
    P.push(part(new THREE.SphereGeometry(1, 14, 10), base, { p: [0, 0.085, 0], s: [0.085, 0.085, 0.22] }));
    P.push(part(new THREE.SphereGeometry(1, 10, 8), light, { p: [0.03, 0.06, 0.02], s: [0.06, 0.06, 0.16] }));
    P.push(part(new THREE.SphereGeometry(0.066, 12, 9), base, { p: [0.02, 0.08, 0.26] }));
    P.push(part(new THREE.SphereGeometry(0.03, 8, 6), light, { p: [0.03, 0.07, 0.31] }));
    for (const z of [0.12, -0.12]) for (const dz of [0, 0.04]) {
      P.push(part(new THREE.CylinderGeometry(0.02, 0.018, 0.16, 6), base, { p: [0.1, 0.04, z + dz], r: [0, 0, Math.PI / 2 - 0.2] }));
    }
    P.push(part(new THREE.ConeGeometry(0.03, 0.055, 4), dark, { p: [-0.01, 0.13, 0.25], r: [0.3, 0, 0.6], s: [1, 1, 0.55] }));
    P.push(part(new THREE.ConeGeometry(0.03, 0.055, 4), dark, { p: [0.05, 0.13, 0.27], r: [0.3, 0, -0.5], s: [1, 1, 0.55] }));
    const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.07, -0.2), new THREE.Vector3(0.05, 0.03, -0.32), new THREE.Vector3(0.14, 0.025, -0.4)]);
    P.push(part(new THREE.TubeGeometry(tail, 10, 0.024, 6), dark));
    stripes(0, 0.085, 0, 0.085, 0.085, 0.22, 5);
  } else { // sit
    P.push(part(new THREE.SphereGeometry(1, 14, 10), base, { p: [0, 0.1, -0.04], s: [0.1, 0.1, 0.12] }));
    P.push(part(new THREE.CylinderGeometry(0.065, 0.085, 0.2, 10), base, { p: [0, 0.2, 0.02], r: [-0.3, 0, 0] }));
    P.push(part(new THREE.SphereGeometry(1, 10, 8), light, { p: [0, 0.22, 0.07], s: [0.055, 0.07, 0.04] }));
    for (const x of [-0.035, 0.035]) {
      P.push(part(new THREE.CylinderGeometry(0.018, 0.016, 0.2, 6), base, { p: [x, 0.1, 0.08] }));
      P.push(part(new THREE.SphereGeometry(0.024, 6, 5), light, { p: [x, 0.012, 0.095], s: [1, 0.6, 1.3] }));
    }
    P.push(part(new THREE.SphereGeometry(0.07, 12, 9), base, { p: [0, 0.33, 0.06] }));
    P.push(part(new THREE.SphereGeometry(0.03, 8, 6), light, { p: [0, 0.315, 0.115] }));
    ears(0, 0.34, 0.05, 0.05);
    const tail = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.03, -0.14), new THREE.Vector3(0.12, 0.02, -0.08), new THREE.Vector3(0.12, 0.02, 0.06), new THREE.Vector3(0.06, 0.02, 0.13)]);
    P.push(part(new THREE.TubeGeometry(tail, 10, 0.024, 6), dark));
    stripes(0, 0.1, -0.04, 0.1, 0.1, 0.1, 3);
  }
  // 鼻子
  return merge(P);
}

// 「放出道具」的发射器。kinds: [{ count, create(): { object, materials }, mode: 'spin'|'flutter', speed:[a,b], life:[a,b] }]
// emit(origin, dir) 从 origin 朝 dir 喷出；几秒后落到 floorY（默认 origin 下方 1.5 m）并淡出；可多次 emit。
export function createEmitter(kinds, { maxAlive = 90 } = {}) {
  const group = new THREE.Group();
  group.name = 'release-props';
  const alive = [];
  const pools = new Map();
  const R = Math.random;
  const tmp = new THREE.Vector3(), side = new THREE.Vector3(), up2 = new THREE.Vector3();

  function take(kind) {
    let pool = pools.get(kind);
    if (!pool) pools.set(kind, pool = []);
    let it = pool.pop();
    if (!it) {
      const made = kind.create();
      it = { kind, object: made.object, materials: made.materials, vel: new THREE.Vector3(), spin: new THREE.Vector3(), base: new THREE.Euler() };
      it.materials.forEach(m => { m.transparent = true; it.baseOpacity = m.opacity; });
    }
    group.add(it.object);
    return it;
  }
  function release(i) {
    const it = alive[i];
    group.remove(it.object);
    pools.get(it.kind).push(it);
    alive.splice(i, 1);
  }

  const api = {
    group,
    floorY: null, // 设成数字可以指定落地高度
    emit(origin, dir = new THREE.Vector3(0, 0, 1)) {
      const d = tmp.copy(dir).normalize();
      side.crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
      up2.crossVectors(side, d).normalize();
      const floor = api.floorY ?? origin.y - 1.5;
      for (const kind of kinds) {
        for (let k = 0; k < kind.count; k++) {
          if (alive.length >= maxAlive) release(0);
          const it = take(kind);
          const sp = kind.speed[0] + R() * (kind.speed[1] - kind.speed[0]);
          const a = R() * Math.PI * 2, spread = (kind.spread ?? 0.55) * Math.sqrt(R());
          it.vel.copy(d).multiplyScalar(sp)
            .addScaledVector(side, Math.cos(a) * spread * sp)
            .addScaledVector(up2, Math.sin(a) * spread * sp);
          it.vel.y += kind.up ?? 1.2;
          it.object.position.copy(origin).addScaledVector(side, (R() - 0.5) * 0.2).addScaledVector(up2, (R() - 0.5) * 0.2);
          it.object.rotation.set(R() * 0.6 - 0.3, R() * Math.PI * 2, R() * 0.6 - 0.3);
          it.base.copy(it.object.rotation);
          it.spin.set((R() - 0.5) * 2, (kind.spinY ?? 3) * (0.6 + R() * 0.8) * (R() < 0.5 ? -1 : 1), (R() - 0.5) * 2);
          it.age = 0;
          it.life = kind.life[0] + R() * (kind.life[1] - kind.life[0]);
          it.phase = R() * 100;
          it.scale = (kind.scale?.[0] ?? 1) + R() * ((kind.scale?.[1] ?? 1) - (kind.scale?.[0] ?? 1));
          it.floor = floor + (kind.rest ?? 0.01);
          it.landed = false;
          it.object.scale.setScalar(0.001);
          it.materials.forEach(m => { m.opacity = it.baseOpacity ?? 1; });
          alive.push(it);
        }
      }
    },
    update(dt, t) {
      for (let i = alive.length - 1; i >= 0; i--) {
        const it = alive[i];
        const o = it.object;
        it.age += dt;
        if (it.age >= it.life) { release(i); continue; }
        const flutter = it.kind.mode === 'flutter';
        if (!it.landed) {
          it.vel.y += (it.kind.gravity ?? (flutter ? -1.4 : -1.6)) * dt;
          it.vel.multiplyScalar(Math.exp(-(flutter ? 1.5 : 0.55) * dt));
          if (flutter) {
            if (it.vel.y < -0.45) it.vel.y = -0.45;
            it.vel.x += Math.cos(t * 2.1 + it.phase) * 1.1 * dt;
            it.vel.z += Math.sin(t * 1.7 + it.phase) * 1.1 * dt;
          }
          o.position.addScaledVector(it.vel, dt);
          if (flutter) {
            o.rotation.x = it.base.x + Math.sin(t * 2.6 + it.phase) * 0.9;
            o.rotation.z = it.base.z + Math.cos(t * 2.1 + it.phase * 1.3) * 0.7;
            o.rotation.y += it.spin.y * 0.35 * dt;
          } else {
            o.rotation.y += it.spin.y * dt;
            o.rotation.x += it.spin.x * 0.4 * dt;
            o.rotation.z += it.spin.z * 0.4 * dt;
          }
          if (o.position.y <= it.floor && it.vel.y < 0) {
            o.position.y = it.floor;
            it.landed = true;
            it.life = Math.min(Math.max(it.life, it.age + 1.2), it.age + 1.8);
          }
        } else {
          // 落地后平躺下来
          const k = 1 - Math.exp(-8 * dt);
          const targetX = it.kind.lieX ?? (flutter ? -Math.PI / 2 : Math.PI / 2);
          o.rotation.x += (targetX - o.rotation.x) * k;
          o.rotation.z += (0 - o.rotation.z) * k;
        }
        const x = Math.min(it.age / 0.35, 1) - 1; // easeOutBack：弹出来
        const s = it.scale * (1 + 2.70158 * x * x * x + 1.70158 * x * x);
        o.scale.setScalar(Math.max(s, 0.001));
        const fade = Math.min(1, (it.life - it.age) / 1.1);
        it.materials.forEach(m => { m.opacity = (it.baseOpacity ?? 1) * fade; });
      }
    },
    dispose() {
      const seen = new Set();
      const all = [...alive, ...[...pools.values()].flat()];
      all.forEach(it => it.object.traverse(o => {
        if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
      }));
      all.forEach(it => it.materials.forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } } m.dispose(); }));
      kinds.forEach(k => k.dispose?.());
      alive.length = 0; pools.clear();
      group.clear();
    },
  };
  return api;
}

// 释放：几何体、材质、贴图各释放一次（共享的也只释放一次）
export function disposeOnce(root) {
  const seen = new Set();
  root.traverse(o => {
    if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach(m => {
      if (seen.has(m)) return;
      seen.add(m);
      for (const k in m) { const v = m[k]; if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } }
      if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } }
      m.dispose();
    });
  });
}
