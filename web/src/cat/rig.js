// 把一个姿势（pose 参数）应用到骨架：脊柱/颈/头用欧拉角 FK，四条腿两骨 IK，尾巴按方向链积分（贴地 + 防穿身体）。
import * as THREE from 'three';

const _e = new THREE.Euler();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function setEuler(bone, a) {
  _e.set(a[0], a[1], a[2], 'YXZ');
  bone.quaternion.setFromEuler(_e);
  bone.updateMatrix();
}

// 骨骼在 rig 空间（root 骨骼 = 单位矩阵）里的矩阵
function rigMatrix(bone, out) {
  out.copy(bone.matrix);
  let p = bone.parent;
  while (p && p.isBone) { out.premultiply(p.matrix); p = p.parent; }
  return out;
}

// 以 (a, n) 为前两列的正交基 → 四元数
function basisQuat(a, n, out) {
  _v3.crossVectors(a, n);
  _m2.makeBasis(a, n, _v3);
  return out.setFromRotationMatrix(_m2);
}

export class CatRig {
  constructor(layout, skel) {
    this.layout = layout;
    this.bones = skel.bones;
    this.legData = {};
    const j = layout.joints;
    for (const key of ['fL', 'fR', 'hL', 'hR']) {
      const L = layout.legs[key];
      const A = j[L.a], B = j[L.b], C = j[L.c];
      const dAB = B.clone().sub(A), dBC = C.clone().sub(B);
      const nBind = new THREE.Vector3().crossVectors(dAB, dBC).normalize();
      const d = {
        ...L, l1: dAB.length(), l2: dBC.length(),
        dABn: dAB.clone().normalize(), dBCn: dBC.clone().normalize(), nBind,
        qBindA: new THREE.Quaternion(), qBindB: new THREE.Quaternion(),
      };
      basisQuat(d.dABn, nBind, d.qBindA).invert();
      basisQuat(d.dBCn, nBind, d.qBindB).invert();
      if (L.d) {
        const D = j[L.d];
        const dCD = D.clone().sub(C);
        d.l3 = dCD.length();
        d.metaDir = dCD.clone().normalize();
        d.qBindC = new THREE.Quaternion();
        const nb = nBind.clone().addScaledVector(d.metaDir, -nBind.dot(d.metaDir)).normalize();
        basisQuat(d.metaDir, nb, d.qBindC).invert();
        d.pawOffset = D.clone().sub(L.contact);   // 踝(爪骨)相对接地点
      } else {
        d.pawOffset = C.clone().sub(L.contact);   // 腕(爪骨)相对接地点
      }
      // 身体坐标下的绑定接地点（相对父骨骼关节）
      d.bodyContact = L.contact.clone().sub(j[L.parent]);
      this.legData[key] = d;
    }
    // 尾巴
    this.tailBones = [];
    for (let i = 0; i < layout.tail.n; i++) this.tailBones.push(this.bones['tail' + i]);
    this.tailDirs = Array.from({ length: layout.tail.n }, () => new THREE.Vector3());
    this.tailPts = Array.from({ length: layout.tail.n + 1 }, () => new THREE.Vector3());
    this.tailPhase = 0;
    this.colliders = [];
    this.debug = { targets: {} };
    this._mp = new THREE.Matrix4(); this._mc = new THREE.Matrix4(); this._mh = new THREE.Matrix4();
  }

  apply(pose) {
    const b = this.bones;
    b.pelvis.position.fromArray(pose.pelvis);
    setEuler(b.pelvis, pose.pelvisRot);
    setEuler(b.spine1, pose.spine1);
    setEuler(b.spine2, pose.spine2);
    setEuler(b.chest, pose.chest);
    setEuler(b.neck1, pose.neck1);
    setEuler(b.neck2, pose.neck2);
    setEuler(b.head, pose.head);
    setEuler(b.earL, pose.earL);
    setEuler(b.earR, pose.earR);
    const sh = pose.shoulder || [0, 0, 0];
    for (const k of ['L', 'R']) {
      const ua = b['upperArm' + k];
      ua.position.copy(this.layout.joints['upperArm' + k]).sub(this.layout.joints.chest);
      ua.position.x += sh[0] * (k === 'L' ? 1 : -1); ua.position.y += sh[1]; ua.position.z += sh[2];
    }
    const mp = rigMatrix(b.pelvis, this._mp);
    const mc = rigMatrix(b.chest, this._mc);
    this._fPoleY = pose.elbowUp ?? 0;
    this._leg('fL', pose.lf, pose.lfB, pose.lfW, mc);
    this._leg('fR', pose.rf, pose.rfB, pose.rfW, mc);
    this._fPoleY = 0;
    this._leg('hL', pose.lh, pose.lhB, pose.lhW, mp);
    this._leg('hR', pose.rh, pose.rhB, pose.rhW, mp);
    this._tail(pose, mp, mc);
  }

  // 只更新头颈（lookAt 叠加后调用）
  applyHead(pose) {
    const b = this.bones;
    setEuler(b.neck1, pose.neck1);
    setEuler(b.neck2, pose.neck2);
    setEuler(b.head, pose.head);
  }

  headRigMatrix(out) { return rigMatrix(this.bones.head, out); }
  chestRigMatrix(out) { return rigMatrix(this.bones.chest, out); }

  _leg(key, t, tB, wB, parentM) {
    const d = this.legData[key];
    const bA = this.bones[d.a], bB = this.bones[d.b], bC = this.bones[d.c];
    const parentQ = _q.setFromRotationMatrix(_m.extractRotation(parentM)).clone();
    // 脚的朝向只跟随父骨骼的偏航
    _v.set(0, 0, 1).applyQuaternion(parentQ);
    const yaw = Math.atan2(_v.x, _v.z);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
    const qPaw = new THREE.Quaternion().setFromEuler(_e.set(t[3] || 0, yaw, 0, 'YXZ'));

    // 目标：rig 空间 / 身体空间 混合
    const target = new THREE.Vector3(t[0], t[1], t[2]);
    const pawJoint = target.clone().add(d.pawOffset);
    if (wB > 0 && tB) {
      const bodyJ = new THREE.Vector3(tB[0], tB[1], tB[2]).add(d.pawOffset).sub(this.layout.joints[d.parent]).applyMatrix4(parentM);
      pawJoint.lerp(bodyJ, wB);
      target.copy(pawJoint).sub(d.pawOffset);
    }
    let Cpos = pawJoint, metaDir = null;
    if (d.d) {
      metaDir = d.metaDir.clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), t[4] || 0).applyQuaternion(qYaw);
      Cpos = pawJoint.clone().addScaledVector(metaDir, -d.l3);
    }
    const A = bA.position.clone().applyMatrix4(parentM);
    const pole = d.pole.clone();
    if (key[0] === 'f' && this._fPoleY) pole.y += this._fPoleY;
    pole.normalize().applyQuaternion(parentQ);
    // 两骨 IK
    const AC = Cpos.clone().sub(A);
    let dist = AC.length();
    const u = AC.clone().normalize();
    const maxD = (d.l1 + d.l2) * 0.998, minD = Math.abs(d.l1 - d.l2) + 0.004;
    dist = Math.max(minD, Math.min(maxD, dist));
    const C2 = A.clone().addScaledVector(u, dist);
    const cosA = (d.l1 * d.l1 + dist * dist - d.l2 * d.l2) / (2 * d.l1 * dist);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const pPerp = pole.clone().addScaledVector(u, -pole.dot(u));
    if (pPerp.lengthSq() < 1e-8) pPerp.set(0, 0, 1).applyQuaternion(parentQ);
    pPerp.normalize();
    const Bpos = A.clone().addScaledVector(u, d.l1 * cosA).addScaledVector(pPerp, d.l1 * sinA);
    const ab = Bpos.clone().sub(A).normalize();
    const bc = C2.clone().sub(Bpos).normalize();
    const nDes = new THREE.Vector3().crossVectors(ab, bc);
    if (nDes.lengthSq() < 1e-10) nDes.crossVectors(u, pPerp);
    nDes.normalize();
    const RA = basisQuat(ab, nDes, new THREE.Quaternion()).multiply(d.qBindA);
    const RB = basisQuat(bc, nDes, new THREE.Quaternion()).multiply(d.qBindB);
    bA.quaternion.copy(parentQ).invert().multiply(RA); bA.updateMatrix();
    bB.quaternion.copy(RA).invert().multiply(RB); bB.updateMatrix();
    if (d.d) {
      const bD = this.bones[d.d];
      const nm = nDes.clone().addScaledVector(metaDir, -nDes.dot(metaDir)).normalize();
      const RC = basisQuat(metaDir, nm, new THREE.Quaternion()).multiply(d.qBindC);
      bC.quaternion.copy(RB).invert().multiply(RC); bC.updateMatrix();
      bD.quaternion.copy(RC).invert().multiply(qPaw); bD.updateMatrix();
    } else {
      bC.quaternion.copy(RB).invert().multiply(qPaw); bC.updateMatrix();
    }
    const dbg = this.debug.targets[key] || (this.debug.targets[key] = { A: new THREE.Vector3(), B: new THREE.Vector3(), C: new THREE.Vector3(), T: new THREE.Vector3() });
    dbg.A.copy(A); dbg.B.copy(Bpos); dbg.C.copy(C2); dbg.T.copy(target); dbg.err = Cpos.distanceTo(C2);
  }

  // 尾巴：pose.tail = [th0, th1, ps0, ps1, curlK, swayAmp, rigFrame, ground, swayK]
  _tail(pose, mp, mc) {
    const tl = this.layout.tail;
    const [th0, th1, ps0, ps1, kk, swayA, rigF, ground, swayK = 0.55] = pose.tail;
    const pelvisQ = new THREE.Quaternion().setFromRotationMatrix(_m.extractRotation(mp));
    const prev = this.tailBones[0].position.clone().applyMatrix4(mp);
    this.tailPts[0].copy(prev);
    // 碰撞球：臀部、两条大腿、胸
    const cols = this.colliders;
    cols.length = 0;
    const dT = this.debug.targets;
    const rump = new THREE.Vector3(0, -0.004, -0.02).applyMatrix4(mp);
    cols.push([rump, 0.058 * this.layout.P.girth]);
    if (dT.hL) cols.push([dT.hL.A.clone().lerp(dT.hL.B, 0.45), 0.034], [dT.hR.A.clone().lerp(dT.hR.B, 0.45), 0.034]);
    if (dT.hL) cols.push([dT.hL.C.clone(), 0.016], [dT.hR.C.clone(), 0.016]);
    if (dT.fL) cols.push([dT.fL.C.clone(), 0.018], [dT.fR.C.clone(), 0.018], [dT.fL.B.clone(), 0.02], [dT.fR.B.clone(), 0.02]);
    cols.push([new THREE.Vector3(0, -0.01, 0.0).applyMatrix4(mc), 0.062 * this.layout.P.girth]);
    const n = tl.n;
    const p = new THREE.Vector3(), dir = new THREE.Vector3(), dR = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const e = Math.pow(f, kk);
      const th = th0 + (th1 - th0) * e;
      const ps = ps0 + (ps1 - ps0) * e + swayA * Math.pow(f, 0.8) * Math.sin(this.tailPhase - i * swayK);
      dR.set(Math.sin(ps) * Math.cos(th), Math.sin(th), -Math.cos(ps) * Math.cos(th));
      dir.copy(dR).applyQuaternion(pelvisQ).lerp(dR, rigF).normalize();
      p.copy(prev).addScaledVector(dir, tl.seg);
      const r = tl.radius((i + 1) / n);
      if (i >= 1) {
        for (const [c, cr] of cols) {
          const rr = cr + r;
          _v.subVectors(p, c);
          const dl = _v.length();
          if (dl < rr && dl > 1e-6) p.copy(c).addScaledVector(_v, rr / dl);
        }
      }
      if (ground > 0.5 && p.y < r + 0.001) p.y = r + 0.001;
      dir.subVectors(p, prev).normalize();
      p.copy(prev).addScaledVector(dir, tl.seg);
      this.tailDirs[i].copy(dir);
      this.tailPts[i + 1].copy(p);
      prev.copy(p);
    }
    // 旋转：平行移动，避免扭转翻转
    const back = new THREE.Vector3(0, 0, -1).applyQuaternion(pelvisQ);
    let Q = new THREE.Quaternion().setFromUnitVectors(back, this.tailDirs[0]).multiply(pelvisQ);
    let parentQ = pelvisQ.clone();
    for (let i = 0; i < n; i++) {
      if (i > 0) Q = new THREE.Quaternion().setFromUnitVectors(this.tailDirs[i - 1], this.tailDirs[i]).multiply(parentQ);
      const bone = this.tailBones[i];
      bone.quaternion.copy(parentQ).invert().multiply(Q);
      bone.updateMatrix();
      parentQ = Q;
    }
  }
}
