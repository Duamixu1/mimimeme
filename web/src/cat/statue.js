// 盖尔-安德森猫（大英博物馆 EA 64391，埃及晚期约公元前 600 年，青铜，原像高 42 cm）
// 复用程序化猫的骨架和网格，摆成端坐姿势后烘焙成静态网格，再加：两只金耳环、金鼻环、
// 胸前银质荷鲁斯之眼（wedjat）护身牌、胸前刻的有翼圣甲虫、头顶小圣甲虫、刻纹宽项圈（画在贴图里）、底座。
// 返回 THREE.Object3D：原点在底座底面中心，面朝 +Z；scale=1 时猫像本身高 0.42 m（不含底座）。
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { metal } from '../core/style.js';
import { buildCatRig, makeEarring, disposeCat, countTriangles } from './cat.js';
import { basePose, POSES } from './poses.js';
import { weldNormals, headSurfacePoint, torsoSurfacePoint } from './body.js';
import { goldMaterial, silverMaterial } from './styles.js';
import { wedjatTexture, wingedScarabTexture, envTexture } from './paint.js';

export const STATUE_KINDS = ['gayer-anderson'];

export function statuePose(layout) {
  const p = basePose(layout);
  const ctx = { L: layout, t: 0, tau: 0, phase: 0, earFlick: { l: -1, r: -1 } };
  POSES.sit(p, ctx);
  // 更挺拔：胸更直、颈竖直、头平视
  p.pelvis[1] -= 0.004; p.pelvis[2] -= 0.004;
  p.pelvisRot = [-1.08, 0, 0];
  p.spine1 = [0.1, 0, 0];
  p.spine2 = [0.06, 0, 0];
  p.chest = [0.02, 0, 0];
  p.neck1 = [0.06, 0, 0];
  p.neck2 = [0.1, 0, 0];
  p.head = [0.52, 0, 0];
  p.shoulder = [-0.006, -0.034, -0.036];
  const fx = layout.legs.fL.contact.x;
  // 前腿并拢、笔直
  p.lf = [fx * 0.62, 0, layout.legs.fL.contact.z - 0.025, 0];
  p.rf = [-fx * 0.62, 0, layout.legs.fL.contact.z - 0.025, 0];
  // 尾巴从右侧绕到前爪边
  p.tail = [-1.35, -0.02, -0.1, -3.7, 0.55, 0, 1, 1, 0.4];
  p.earL = [0, 0, 0]; p.earR = [0, 0, 0];
  p.eyes = 1;
  return p;
}

// 把蒙皮网格按当前骨骼姿势烘焙成静态几何
function bakeSkinned(mesh) {
  const src = mesh.geometry;
  const g = new THREE.BufferGeometry();
  const pos = src.attributes.position;
  const out = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    mesh.applyBoneTransform(i, v);
    out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
  }
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.setAttribute('uv', src.attributes.uv.clone());
  g.setIndex(src.index.clone());
  g.computeVertexNormals();
  weldNormals(g);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// 绑定姿势里的一个点 → 烘焙后的位置/法线（取最近顶点）
function bakedPointNear(bindGeo, bakedGeo, p) {
  const a = bindGeo.attributes.position;
  let best = Infinity, bi = 0;
  for (let i = 0; i < a.count; i++) {
    const dx = a.getX(i) - p.x, dy = a.getY(i) - p.y, dz = a.getZ(i) - p.z;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < best) { best = d; bi = i; }
  }
  return {
    p: new THREE.Vector3().fromBufferAttribute(bakedGeo.attributes.position, bi),
    n: new THREE.Vector3().fromBufferAttribute(bakedGeo.attributes.normal, bi),
  };
}

function decal(mesh, p, n, w, h, mat, up = new THREE.Vector3(0, 1, 0)) {
  const helper = new THREE.Object3D();
  helper.up.copy(up);
  helper.position.copy(p);
  helper.lookAt(p.clone().add(n));
  const g = new DecalGeometry(mesh, p, helper.rotation, new THREE.Vector3(w, h, Math.max(w, h) * 0.9));
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 1;
  return m;
}

function scarab(mat) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 8), mat);
  body.scale.set(0.0062, 0.0032, 0.0082);
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), mat);
  head.scale.set(0.0042, 0.0024, 0.0028);
  head.position.set(0, 0.0004, 0.009);
  const line = new THREE.Mesh(new THREE.BoxGeometry(0.0006, 0.0012, 0.009), metal('#0e1410', { roughness: 0.8, metalness: 0.2 }));
  line.position.set(0, 0.0028, -0.001);
  g.add(body, head, line);
  return g;
}

export function createStatue({ kind = 'gayer-anderson', scale = 1 } = {}) {
  if (kind !== 'gayer-anderson') console.warn('[statue] 只实现了 gayer-anderson，收到', kind);
  const parts = buildCatRig('statue-bronze');
  const { layout, rigGroup, mesh, rig, skel } = parts;

  // 摆姿势
  rig.tailPhase = 0;
  rig.apply(statuePose(layout));
  rigGroup.updateMatrixWorld(true);

  const gold = goldMaterial();
  const bronzeDetail = metal('#4d7a63', { roughness: 0.5, metalness: 0.5, envMap: envTexture(), envMapIntensity: 0.9 });

  // 挂在骨骼上的饰物（烘焙前挂，烘焙后转到静态根节点下）
  const attach = [];
  for (const s of ['L', 'R']) {
    const ring = makeEarring(layout, s, gold, 0.0068);
    skel.bones['ear' + s].add(ring);
    attach.push(ring);
  }
  const headJ = layout.joints.head;
  // 鼻环：穿过鼻中隔，环面是矢状面
  const nose = headSurfacePoint(layout, new THREE.Vector3(0, -0.24, 0.97)).sub(headJ);
  const noseRing = new THREE.Mesh(new THREE.TorusGeometry(0.0072, 0.0014, 8, 22), gold);
  noseRing.name = 'gold-nose-ring';
  noseRing.position.copy(nose).add(new THREE.Vector3(0, -0.0068, 0.0022));
  noseRing.rotation.y = Math.PI / 2;
  skel.bones.head.add(noseRing);
  attach.push(noseRing);
  // 头顶圣甲虫（两耳之间）
  const topDir = new THREE.Vector3(0, 0.96, 0.28).normalize();
  const top = headSurfacePoint(layout, topDir).sub(headJ);
  const sc = scarab(bronzeDetail);
  sc.name = 'scarab-head';
  sc.position.copy(top).addScaledVector(topDir, -0.0008);
  sc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), topDir);
  skel.bones.head.add(sc);
  attach.push(sc);
  // 眼睛
  for (const e of parts.eyes) attach.push(e.group);

  // 烘焙
  const bakedGeo = bakeSkinned(mesh);
  const body = new THREE.Mesh(bakedGeo, mesh.material);
  body.name = 'statue-body';

  const cat = new THREE.Group();
  cat.name = 'statue-cat';
  cat.add(body);
  rigGroup.updateMatrixWorld(true);
  for (const o of attach) cat.attach(o);
  mesh.geometry.dispose();
  // 骨骼不再需要
  rigGroup.removeFromParent();

  // 胸前：银质荷鲁斯之眼护身牌 + 刻的有翼圣甲虫（贴花投影到烘焙网格上）
  cat.updateMatrixWorld(true);
  const bindGeo = mesh.geometry; // 已 dispose 的 GPU 资源不影响 CPU 端数据
  const v = layout.collarV;
  const plaque = bakedPointNear(bindGeo, bakedGeo, torsoSurfacePoint(layout, v - 0.075, 0));
  const plaqueMat = silverMaterial(wedjatTexture());
  Object.assign(plaqueMat, { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const pl = decal(body, plaque.p, plaque.n, 0.024, 0.024, plaqueMat);
  pl.name = 'wedjat-amulet';
  cat.add(pl);
  const sc2 = bakedPointNear(bindGeo, bakedGeo, torsoSurfacePoint(layout, v - 0.165, 0));
  const engrMat = metal('#ffffff', { map: wingedScarabTexture(), transparent: true, depthWrite: false, roughness: 0.55, metalness: 0.3, envMap: envTexture(), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const en = decal(body, sc2.p, sc2.n, 0.064, 0.04, engrMat);
  en.name = 'winged-scarab';
  cat.add(en);

  // 量高度，缩放到 0.42 m
  const box = new THREE.Box3().setFromObject(cat);
  const h = box.max.y - Math.max(0, box.min.y);
  const k = 0.42 / h;
  cat.scale.setScalar(k);

  // 底座
  const fw = (box.max.x - box.min.x) * k, fd = (box.max.z - box.min.z) * k;
  const baseH = 0.035;
  const base = new THREE.Group();
  base.name = 'statue-base';
  const baseMat = new THREE.MeshStandardMaterial({ color: '#2a2420', roughness: 0.75, metalness: 0.05 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.05, baseH * 0.78, fd + 0.05), baseMat);
  slab.position.y = baseH * 0.39;
  const lip = new THREE.Mesh(new THREE.BoxGeometry(fw + 0.035, baseH * 0.22, fd + 0.035), baseMat);
  lip.position.y = baseH * 0.89;
  base.add(slab, lip);
  const cz = (box.min.z + box.max.z) / 2 * k, cx = (box.min.x + box.max.x) / 2 * k;
  base.position.set(cx, 0, cz);

  cat.position.y = baseH;
  const root = new THREE.Group();
  root.name = 'statue:gayer-anderson';
  const inner = new THREE.Group();
  inner.add(base, cat);
  inner.position.set(-cx, 0, -cz);
  root.add(inner);
  root.scale.setScalar(scale);
  root.userData.slot = 'statue.gayer-anderson';
  root.userData.heightNoBase = 0.42;
  root.userData.baseHeight = baseH;
  root.userData.triangles = countTriangles(root);
  root.update = () => {};
  root.dispose = () => { root.removeFromParent(); disposeCat(root); plaqueMat.map?.dispose(); engrMat.map?.dispose(); };
  return root;
}
