// createCat：程序化的猫 + 状态机 + walkTo / jumpTo / lookAt。
import * as THREE from 'three';
import { addInkOutline } from '../core/style.js';
import { makeLayout, buildSkeleton, buildCatGeometry, buildBandGeometry, headSurfacePoint, torsoSurfacePoint } from './body.js';
import { CatRig } from './rig.js';
import { POSES, STATES, basePose, clonePose, lerpPose } from './poses.js';
import { styleDef, makeBodyMaterial, makeEyeMaterial, goldMaterial } from './styles.js';
import { eyeDirs } from './paint.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 建好绑定姿势的整只猫（也给猫像复用）
export function buildCatRig(style, { propsOverride } = {}) {
  const def = styleDef(style);
  const layout = makeLayout({ ...def.props, ...propsOverride });
  const rigGroup = new THREE.Group();
  rigGroup.name = 'rig';
  const skel = buildSkeleton(layout);
  rigGroup.add(skel.bones.root);
  rigGroup.updateMatrixWorld(true);
  const geo = buildCatGeometry(layout, skel.boneIndex);
  const skeleton = new THREE.Skeleton(skel.list);
  const mat = makeBodyMaterial(style, layout.collarV ? { collarV: layout.collarV } : {});
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = 'cat-body';
  mesh.frustumCulled = false;
  rigGroup.add(mesh);
  mesh.bind(skeleton, new THREE.Matrix4());
  const rig = new CatRig(layout, skel);
  const H = layout.P.head;

  // 眼睛（挂在头骨上）
  const eyeMat = makeEyeMaterial(style);
  const eyes = [];
  const headJ = layout.joints.head;
  const eyeGeo = makeEyeGeometry(0.0098 * H, 0.0078 * H, 0.0042 * H);
  const closedMat = def.closedEye ? new THREE.MeshBasicMaterial({ color: def.closedEye }) : null;
  eyeDirs().forEach((d, i) => {
    const side = i === 0 ? 1 : -1;
    const g = new THREE.Group();
    g.name = i === 0 ? 'eyeL' : 'eyeR';
    const p = headSurfacePoint(layout, d).addScaledVector(d, -0.0022 * H);
    g.position.copy(p).sub(headJ);
    const fwd = d.clone().lerp(new THREE.Vector3(0, 0, 1), 0.35).normalize();
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd.clone().negate(), new THREE.Vector3(0, 1, 0));
    g.quaternion.setFromRotationMatrix(m);
    g.rotateZ(0.28 * side);
    const em = new THREE.Mesh(eyeGeo, eyeMat);
    em.userData.noInk = true;
    g.add(em);
    let closed = null;
    if (closedMat) {
      const arc = 2.3;
      const tg = new THREE.TorusGeometry(0.0095 * H, 0.0011 * H, 4, 14, arc);
      closed = new THREE.Mesh(tg, closedMat);
      closed.rotation.z = -Math.PI / 2 - arc / 2;
      closed.scale.set(1, 0.5, 1);
      closed.position.set(0, 0.002 * H, 0.0025 * H);
      closed.visible = false;
      closed.userData.noInk = true;
      g.add(closed);
    }
    skel.bones.head.add(g);
    eyes.push({ group: g, mesh: em, closed });
  });

  // 胡须
  if (def.whisker) {
    const pts = [];
    for (const sx of [1, -1]) {
      const pad = headSurfacePoint(layout, new THREE.Vector3(0.27 * sx, -0.4, 0.87)).sub(headJ);
      for (let k = 0; k < 3; k++) {
        const a = pad.clone().add(new THREE.Vector3(0, (k - 1) * 0.0035 * H, -0.002));
        const dir = new THREE.Vector3(sx, 0.16 - 0.14 * k, 0.32).normalize();
        const len = 0.058 * H;
        const mid = a.clone().addScaledVector(dir, len * 0.5);
        const end = a.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, -0.006 * H, -0.006 * H));
        pts.push(a, mid, mid, end);
      }
    }
    const wg = new THREE.BufferGeometry().setFromPoints(pts);
    const wl = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: def.whisker.color, transparent: true, opacity: def.whisker.opacity }));
    wl.name = 'whiskers';
    wl.userData.noInk = true;
    skel.bones.head.add(wl);
  }

  return { def, layout, rigGroup, skeleton, skel, mesh, rig, eyes };
}

function makeEyeGeometry(rx, ry, rz) {
  const g = new THREE.SphereGeometry(1, 18, 12);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    uv.setXY(i, x * 0.5 + 0.5, y * 0.5 + 0.5);
    p.setXYZ(i, x * rx, y * ry, Math.max(z, -0.3) * rz);
  }
  g.computeVertexNormals();
  return g;
}

// 金饰：项圈（随颈部蒙皮）+ 挂坠 + 一只耳环
function addBastetGold(parts) {
  const { layout, skel, skeleton, rigGroup } = parts;
  const gold = goldMaterial();
  const v = layout.collarV;
  const band = new THREE.SkinnedMesh(buildBandGeometry(layout, skel.boneIndex, v - 0.016, v + 0.016, 1.06, 0.0022), gold);
  band.name = 'gold-collar';
  band.frustumCulled = false;
  rigGroup.add(band);
  band.bind(skeleton, new THREE.Matrix4());
  // 挂坠：喉部
  const n = new THREE.Vector3();
  const p = torsoSurfacePoint(layout, v - 0.006, 0, new THREE.Vector3(), n);
  const pend = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0075, 0.0022, 20), gold);
  pend.name = 'gold-pendant';
  pend.position.copy(p).addScaledVector(n, 0.004).sub(layout.joints.neck1).add(new THREE.Vector3(0, -0.009, 0));
  pend.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
  skel.bones.neck1.add(pend);
  // 左耳金耳环
  const ring = makeEarring(layout, 'L', gold, 0.0058);
  skel.bones.earL.add(ring);
  return [band, pend, ring];
}

export function makeEarring(layout, s, mat, r = 0.006) {
  const f = layout['earFrame' + s];
  const base = layout.joints['ear' + s];
  const edge = base.clone().addScaledVector(f.side, (s === 'L' ? 1 : -1) * f.W * 0.86).addScaledVector(f.up, f.H * 0.22);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.2, 8, 20), mat);
  ring.name = 'gold-earring-' + s;
  const c = edge.clone().addScaledVector(f.up, -r * 0.85).addScaledVector(f.side, (s === 'L' ? 1 : -1) * r * 0.3);
  ring.position.copy(c).sub(base);
  // 环面 = side/up 平面
  const m = new THREE.Matrix4().makeBasis(f.side, f.up, new THREE.Vector3().crossVectors(f.side, f.up));
  ring.quaternion.setFromRotationMatrix(m);
  return ring;
}

function addTrimmedInk(mesh, skeleton, opts) {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, src.attributes[k]);
  g.setIndex(src.userData.inkIndex || src.index.array);
  const proxy = new THREE.SkinnedMesh(g, mesh.material);
  proxy.bind(skeleton, mesh.bindMatrix);
  const o = addInkOutline(proxy, opts);
  mesh.add(o);
  o.frustumCulled = false;
  return o;
}

let _uid = 0;

export function createCat({ style = 'ukiyo-white', scale = 1, glb = null } = {}) {
  const parts = buildCatRig(style);
  const { def, layout, rigGroup, mesh, rig, eyes, skel } = parts;
  const object = new THREE.Group();
  object.name = 'cat:' + style;
  const scaler = new THREE.Group();
  scaler.name = 'cat-scale';
  object.add(scaler);
  scaler.add(rigGroup);

  // 描边（在绑定之后）。外壳用裁掉「埋在身体里的部分」的索引，避免从皮肤下透出黑块
  const inks = [];
  if (def.ink) { const o = addTrimmedInk(mesh, parts.skeleton, def.ink); inks.push(o); }
  if (def.gold) {
    const gold = addBastetGold(parts);
    if (def.ink) for (const g of gold) { const o = addInkOutline(g, { thickness: def.ink.thickness * 0.8, color: def.ink.color }); o.frustumCulled = false; }
  }
  scaler.scale.setScalar(scale);

  // 头顶锚点（给对话气泡用）
  const headTop = new THREE.Object3D();
  headTop.name = 'anchor-head';
  headTop.position.copy(layout.headC).sub(layout.joints.head).add(new THREE.Vector3(0, layout.headDims.y + 0.05, 0));
  skel.bones.head.add(headTop);

  const base = basePose(layout);
  const rnd = mulberry(++_uid * 9301 + style.length * 49297);

  const mouthL = headSurfacePoint(layout, new THREE.Vector3(0, -0.55, 0.84)).sub(layout.joints.head);
  const cheekL = headSurfacePoint(layout, new THREE.Vector3(-0.78, -0.2, 0.6)).sub(layout.joints.head);
  const earL = headSurfacePoint(layout, new THREE.Vector3(-0.62, 0.55, 0.35)).sub(layout.joints.head);

  const st = {
    state: 'idle', tau: 0, time: 0,
    snap: null, blend: 1, blendDur: 0.3,
    pose: clonePose(base),
    phase: 0, moveSpeed: 0, turning: false,
    blinkIn: 1 + rnd() * 3, blinkT: -1,
    earIn: { l: 2 + rnd() * 4, r: 3 + rnd() * 5 }, earFlick: { l: -1, r: -1 },
    look: { target: null, yaw: 0, pitch: 0, w: 0 },
    task: null,
    air: 0, airSlope: 0,
    headM: new THREE.Matrix4(), chestM: new THREE.Matrix4(),
  };
  // 初始化一次头部矩阵
  rig.apply(st.pose);
  rig.headRigMatrix(st.headM);
  rig.chestRigMatrix(st.chestM);

  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  function setStateInternal(name, dur = 0.3) {
    if (name === st.state) return;
    st.snap = clonePose(st.pose);
    st.blend = 0;
    st.blendDur = dur;
    st.state = name;
    st.tau = 0;
  }
  function cancelTask() {
    if (st.task) { const r = st.task.resolve; st.task = null; st.moveSpeed = 0; st.turning = false; r(false); }
  }

  function gaitParams() {
    const sc = scaler.scale.x || 1;
    const run = st.state === 'run';
    const duty = run ? 0.36 : 0.62;
    if (st.turning) return { R: 0.04, T: 0.42 };
    const v = (st.task ? st.moveSpeed : (run ? 1.2 : 0.4)) / sc;
    const R = run ? clamp(0.12 + 0.07 * v, 0.12, 0.26) : clamp(0.05 + 0.13 * v, 0.05, 0.13);
    const T = clamp((R / duty) / Math.max(0.05, v), 0.28, 1.4);
    return { R, T };
  }

  function update(dt, t) {
    dt = clamp(dt || 0, 0, 0.1);
    st.time += dt;
    st.tau += dt;
    if (st.task) st.task.step(dt);

    // 步态相位
    const gp = gaitParams();
    if (st.state === 'walk' || st.state === 'run') st.phase = (st.phase + dt / gp.T) % 1;

    // 眨眼、耳朵抖
    st.blinkIn -= dt;
    if (st.blinkIn <= 0 && st.blinkT < 0) { st.blinkT = 0; st.blinkIn = 2.2 + rnd() * 4.5; }
    let blink = 1;
    if (st.blinkT >= 0) { st.blinkT += dt; const s = st.blinkT / 0.17; blink = 1 - Math.sin(Math.PI * clamp(s, 0, 1)); if (s >= 1) st.blinkT = -1; }
    for (const k of ['l', 'r']) {
      st.earIn[k] -= dt;
      if (st.earIn[k] <= 0 && st.earFlick[k] < 0) { st.earFlick[k] = 0; st.earIn[k] = 2.5 + rnd() * 6; }
      if (st.earFlick[k] >= 0) { st.earFlick[k] += dt / 0.22; if (st.earFlick[k] > 1) st.earFlick[k] = -1; }
    }

    const p = clonePose(base);
    const headM = st.headM;
    const ctx = {
      L: layout, t: st.time, tau: st.tau, phase: st.phase, gaitR: gp.R, cycleT: gp.T,
      earFlick: st.earFlick, air: st.air, airSlope: st.airSlope,
      mouth: mouthL.clone().applyMatrix4(headM), cheek: cheekL.clone().applyMatrix4(headM), earPt: earL.clone().applyMatrix4(headM),
      shoulderR: rig.debug.targets.fR?.A, reachF: rig.legData.fR.l1 + rig.legData.fR.l2, wristOff: rig.legData.fR.pawOffset,
    };
    (POSES[st.state] || POSES.idle)(p, ctx);
    if (st.snap && st.blend < 1) {
      st.blend = Math.min(1, st.blend + dt / st.blendDur);
      lerpPose(p, st.snap, p, sstep(st.blend));
    }

    // 视线
    const L = st.look;
    const wantW = L.target ? p.look : 0;
    L.w += (wantW - L.w) * (1 - Math.exp(-dt * 5));
    if (L.target) {
      tmpV.copy(L.target);
      scaler.updateWorldMatrix(true, false);
      scaler.worldToLocal(tmpV);  // rig 空间
      tmpV2.setFromMatrixPosition(headM);
      tmpV.sub(tmpV2);
      tmpQ.setFromRotationMatrix(st.chestM).invert();
      tmpV.applyQuaternion(tmpQ);
      const yawD = clamp(Math.atan2(tmpV.x, tmpV.z), -1.25, 1.25);
      const pitD = -Math.atan2(tmpV.y, Math.hypot(tmpV.x, tmpV.z));
      const y0 = p.neck1[1] + p.neck2[1] + p.head[1];
      const p0 = p.neck1[0] + p.neck2[0] + p.head[0] + p.chest[0] * 0;
      const ry = yawD - y0;
      const rp = clamp(pitD - p0, -0.75, 0.55);
      const k = 1 - Math.exp(-dt * 7);
      L.yaw += (ry - L.yaw) * k;
      L.pitch += (rp - L.pitch) * k;
    }
    if (L.w > 0.001) {
      p.neck1[1] += 0.28 * L.yaw * L.w; p.neck2[1] += 0.32 * L.yaw * L.w; p.head[1] += 0.4 * L.yaw * L.w;
      p.neck1[0] += 0.2 * L.pitch * L.w; p.neck2[0] += 0.3 * L.pitch * L.w; p.head[0] += 0.5 * L.pitch * L.w;
      p.earL[1] += 0.2 * L.yaw * L.w; p.earR[1] += 0.2 * L.yaw * L.w;
    }

    rig.tailPhase += dt * TAU * (p.tailFreq || 1);
    rig.apply(p);
    rig.headRigMatrix(st.headM);
    rig.chestRigMatrix(st.chestM);

    const open = clamp(p.eyes * blink, 0, 1);
    for (const e of eyes) {
      const closed = open < 0.2 && e.closed;
      e.mesh.visible = !closed;
      if (e.closed) e.closed.visible = closed;
      e.mesh.scale.y = closed ? 1 : Math.max(0.12, open);
    }
    st.pose = p;
    if (glbState.mixer) glbState.mixer.update(dt);
  }

  // ---- walkTo ----
  function walkTo(target, { speed = 0.5 } = {}) {
    cancelTask();
    const goal = target.clone();
    const obj = object;
    return new Promise((resolve) => {
      let phase = 'start';
      const startY = obj.position.y;
      const total = Math.hypot(goal.x - obj.position.x, goal.z - obj.position.z);
      st.moveSpeed = 0;
      st.task = {
        resolve,
        step(dt) {
          const pos = obj.position;
          const dx = goal.x - pos.x, dz = goal.z - pos.z;
          const dist = Math.hypot(dx, dz);
          const want = Math.atan2(dx, dz);
          const dYaw = wrapAngle(want - obj.rotation.y);
          if (phase === 'start') {
            phase = (Math.abs(dYaw) > 0.35 && dist > 0.02) ? 'turn' : 'go';
          }
          if (phase === 'turn') {
            st.turning = true;
            setStateInternal('walk', 0.25);
            const rate = 2.4 * dt;
            obj.rotation.y += clamp(dYaw, -rate, rate);
            if (Math.abs(dYaw) < 0.06) { phase = 'go'; st.turning = false; }
            return;
          }
          if (dist < 0.004) return finish();
          obj.rotation.y += clamp(dYaw, -2.2 * dt, 2.2 * dt);
          const decel = Math.sqrt(2 * 1.0 * dist) + 0.04;
          const v = Math.min(speed, st.moveSpeed + 1.6 * dt, decel);
          st.moveSpeed = v;
          setStateInternal(speed > 0.85 && v > 0.7 ? 'run' : 'walk', 0.3);
          const stepLen = Math.min(dist, v * dt);
          pos.x += Math.sin(obj.rotation.y) * stepLen;
          pos.z += Math.cos(obj.rotation.y) * stepLen;
          const prog = total > 1e-4 ? 1 - Math.hypot(goal.x - pos.x, goal.z - pos.z) / total : 1;
          pos.y = startY + (goal.y - startY) * clamp(prog, 0, 1);
          if (dist - stepLen < 0.004) finish();
        },
      };
      function finish() {
        obj.position.x = goal.x; obj.position.z = goal.z; obj.position.y = goal.y;
        st.task = null; st.moveSpeed = 0; st.turning = false;
        setStateInternal('idle', 0.35);
        resolve(true);
      }
    });
  }

  // ---- jumpTo ----
  function jumpTo(target, { height = 0.3, duration = 0.65 } = {}) {
    cancelTask();
    const goal = target.clone();
    const obj = object;
    return new Promise((resolve) => {
      let phase = 'turn', tt = 0;
      let start = obj.position.clone();
      st.task = {
        resolve,
        step(dt) {
          tt += dt;
          const pos = obj.position;
          if (phase === 'turn') {
            const dx = goal.x - pos.x, dz = goal.z - pos.z;
            const dYaw = Math.hypot(dx, dz) > 0.02 ? wrapAngle(Math.atan2(dx, dz) - obj.rotation.y) : 0;
            if (Math.abs(dYaw) > 0.08) {
              st.turning = true;
              setStateInternal('walk', 0.25);
              obj.rotation.y += clamp(dYaw, -3 * dt, 3 * dt);
              return;
            }
            st.turning = false;
            phase = 'crouch'; tt = 0;
            setStateInternal('crouch', 0.25);
            return;
          }
          if (phase === 'crouch') {
            if (tt > 0.45) { phase = 'air'; tt = 0; start = pos.clone(); st.air = 0; setStateInternal('air', 0.1); }
            return;
          }
          if (phase === 'air') {
            const s = Math.min(1, tt / duration);
            pos.lerpVectors(start, goal, s);
            pos.y += 4 * height * s * (1 - s);
            const horiz = Math.max(0.05, Math.hypot(goal.x - start.x, goal.z - start.z));
            const dyds = (goal.y - start.y) + 4 * height * (1 - 2 * s);
            st.airSlope = Math.atan2(dyds, horiz);
            st.air = s;
            if (s >= 1) { pos.copy(goal); phase = 'land'; tt = 0; setStateInternal('land', 0.06); }
            return;
          }
          if (phase === 'land') {
            if (tt > 0.26) { phase = 'settle'; tt = 0; setStateInternal('sit', 0.35); }
            return;
          }
          if (phase === 'settle' && tt > 0.35) { st.task = null; resolve(true); }
        },
      };
    });
  }

  // ---- GLB 替换（可选）----
  const glbState = { model: null, mixer: null, actions: {} };
  if (glb) {
    import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => {
      new GLTFLoader().load(glb, (gltf) => {
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = box.getSize(new THREE.Vector3());
        const target = layout.headC.y + layout.headDims.y + 0.04;
        const k = target / Math.max(1e-4, size.y);
        model.scale.setScalar(k);
        model.position.set(-(box.min.x + box.max.x) / 2 * k, -box.min.y * k, -(box.min.z + box.max.z) / 2 * k);
        rigGroup.visible = false;
        scaler.add(model);
        glbState.model = model;
        if (gltf.animations?.length) {
          glbState.mixer = new THREE.AnimationMixer(model);
          for (const clip of gltf.animations) glbState.actions[clip.name.toLowerCase()] = glbState.mixer.clipAction(clip);
          playGlb(st.state);
        }
      }, undefined, (err) => console.warn('[cat] GLB 加载失败，继续用程序化模型', glb, err));
    });
  }
  function playGlb(name) {
    if (!glbState.mixer) return;
    const a = Object.entries(glbState.actions).find(([k]) => k.includes(name))?.[1] || Object.values(glbState.actions)[0];
    if (!a || a === glbState.current) return;
    a.reset().fadeIn(0.3).play();
    if (glbState.current) glbState.current.fadeOut(0.3);
    glbState.current = a;
  }

  const api = {
    object,
    style,
    slot: 'cat.' + style,
    states: STATES.slice(),
    get state() { return st.state; },
    anchors: { head: headTop },
    triangles: countTriangles(rigGroup),
    setState(name) {
      if (!POSES[name]) { console.warn('[cat] 未知状态', name); return; }
      cancelTask();
      setStateInternal(name, 0.3);
      playGlb(name);
    },
    walkTo, jumpTo,
    lookAt(worldPos) { st.look.target = worldPos ? (st.look.target || new THREE.Vector3()).copy(worldPos) : null; },
    update,
    dispose() {
      cancelTask();
      object.removeFromParent();
      disposeCat(object);
    },
    // 调试用
    _debug: { rig, layout, st, mesh, parts },
  };
  update(0, 0);
  return api;
}

export function countTriangles(root, withInk = false) {
  let n = 0;
  root.traverse(o => {
    if (!o.isMesh) return;
    if (o.userData.isInk && !withInk) return;
    const g = o.geometry;
    n += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
  });
  return Math.round(n);
}

export function disposeCat(root) {
  const geos = new Set(), mats = new Set();
  root.traverse(o => {
    if (o.geometry) geos.add(o.geometry);
    if (o.userData.isInk) return; // 描边材质在 style.js 里全局缓存
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach(m => mats.add(m));
  });
  geos.forEach(g => g.dispose());
  mats.forEach(m => {
    for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.userData?.shared && k !== 'gradientMap') v.dispose(); }
    m.dispose();
  });
}

function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
