// 各状态的程序化姿势。每个状态是一个函数 (pose, ctx) → 修改 pose（从站立的基础姿势出发）。
// 角度单位弧度：pitch 正 = 低头/前倾（绕 +X），yaw 正 = 向猫的左侧（+X）转，roll 正 = 背向右侧倒。
// 脚的目标：[x, y, z, 爪俯仰, (后腿)跗骨角]，rig 空间（原点在四脚中间的地面上）。

export const STATES = ['idle', 'sit', 'walk', 'run', 'sleep', 'groom', 'paw', 'perch', 'pounce', 'look'];

const TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function basePose(layout) {
  const j = layout.joints, L = layout.legs;
  const c = k => L[k].contact;
  return {
    pelvis: [0, j.pelvis.y, j.pelvis.z], pelvisRot: [0, 0, 0],
    spine1: [0, 0, 0], spine2: [0, 0, 0], chest: [0, 0, 0],
    neck1: [0, 0, 0], neck2: [0, 0, 0], head: [0, 0, 0],
    earL: [0, 0, 0], earR: [0, 0, 0],
    shoulder: [0, 0, 0], // 肩胛滑动（前腿根相对胸骨的偏移）
    elbowUp: 0,          // 前腿 IK 的肘部朝向往上抬（收腿时肘不钻地）
    lf: [c('fL').x, 0, c('fL').z, 0], rf: [c('fR').x, 0, c('fR').z, 0],
    lh: [c('hL').x, 0, c('hL').z, 0, 0], rh: [c('hR').x, 0, c('hR').z, 0, 0],
    lfB: [c('fL').x, 0, c('fL').z], rfB: [c('fR').x, 0, c('fR').z],
    lhB: [c('hL').x, 0, c('hL').z], rhB: [c('hR').x, 0, c('hR').z],
    lfW: 0, rfW: 0, lhW: 0, rhW: 0,
    // [th0, th1, ps0, ps1, curlK, swayAmp, rigFrame, ground, swayK]
    tail: [-1.0, 0.35, 0, 0.15, 1.6, 0.22, 0, 1, 0.55],
    tailFreq: 1.1,
    eyes: 1,
    look: 1,     // lookAt 的权重
  };
}

export function clonePose(p) {
  const o = {};
  for (const k in p) o[k] = Array.isArray(p[k]) ? p[k].slice() : p[k];
  return o;
}

export function lerpPose(out, a, b, t) {
  for (const k in a) {
    const x = a[k], y = b[k];
    if (Array.isArray(x)) {
      const o = out[k] || (out[k] = []);
      for (let i = 0; i < x.length; i++) o[i] = mix(x[i], y[i] ?? x[i], t);
    } else out[k] = mix(x, y ?? x, t);
  }
  return out;
}

function add3(a, b) { a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; return a; }

// 步态里一只脚的位置：stance 时匀速后退，swing 时抬起前摆
export function gaitFoot(phase, duty, R, lift) {
  phase = ((phase % 1) + 1) % 1;
  if (phase < duty) {
    const s = phase / duty;
    return { dz: R / 2 - R * s, y: 0, sw: 0 };
  }
  const s = (phase - duty) / (1 - duty);
  const e = s - Math.sin(TAU * s) / TAU;
  return { dz: -R / 2 + R * e, y: lift * Math.pow(Math.sin(Math.PI * s), 0.8), sw: Math.sin(Math.PI * s) };
}

// ---- 公共小动作 ----
function breathe(p, t, amt = 1, rate = 0.32) {
  const b = Math.sin(t * TAU * rate);
  p.spine2[0] += 0.018 * b * amt;
  p.spine1[0] -= 0.01 * b * amt;
  p.pelvis[1] += 0.0012 * b * amt;
}

function earFlicks(p, ctx) {
  const e = ctx.earFlick;
  if (e.l > 0) { const k = Math.sin(Math.PI * clamp(e.l, 0, 1)); p.earL[2] += 0.45 * k; p.earL[1] += 0.35 * k; }
  if (e.r > 0) { const k = Math.sin(Math.PI * clamp(e.r, 0, 1)); p.earR[2] -= 0.45 * k; p.earR[1] -= 0.35 * k; }
}

function legsSitting(p, ctx, upright = 0) {
  const { L } = ctx;
  const j = L.joints, c = k => L.legs[k].contact;
  p.lf = [c('fL').x * 0.95, 0, c('fL').z - 0.02 + 0.01 * upright, 0];
  p.rf = [c('fR').x * 0.95, 0, c('fR').z - 0.02 + 0.01 * upright, 0];
  const hz = j.pelvis.z + 0.12;
  p.lh = [c('hL').x * 1.25, 0, hz, 0.05, -1.22];
  p.rh = [c('hR').x * 1.25, 0, hz, 0.05, -1.22];
}

function sitBody(p, ctx) {
  const { L } = ctx;
  const j = L.joints;
  const lk = (L.Hc - 0.19) / 0.17; // 长腿猫坐得更高
  const G = L.P.girth;
  p.pelvis = [0, (0.074 + 0.06 * lk) * (0.6 + 0.4 * G), j.pelvis.z + 0.056];
  p.shoulder = [0, -0.034 + 0.16 * Math.min(0, lk) - 0.08 * (G - 1), -0.004 - 0.06 * (G - 1)];
  p.pelvisRot = [-0.98 - 0.1 * lk, 0, 0];
  p.spine1 = [0.2, 0, 0];
  p.spine2 = [0.2, 0, 0];
  p.chest = [0.08, 0, 0];
  p.neck1 = [0.14, 0, 0];
  p.neck2 = [0.12, 0, 0];
  p.head = [0.2 + 0.1 * lk, 0, 0];
  legsSitting(p, ctx);
  // 尾巴绕到右前方，贴地
  p.tail = [-1.1, 0.0, -0.1, -2.7, 0.75, 0.06, 1, 1, 0.4];
  p.tailFreq = 0.5;
}

// ---- 各状态 ----
export const POSES = {
  idle(p, ctx) {
    const t = ctx.t;
    breathe(p, t);
    p.head[1] += 0.18 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1);
    p.head[0] += -0.05 + 0.04 * Math.sin(t * 0.29);
    p.neck2[1] += 0.08 * Math.sin(t * 0.37);
    p.pelvis[0] += 0.002 * Math.sin(t * 0.5);
    p.tail = [-1.05, 0.45, 0, 0.25, 1.7, 0.28, 0, 1, 0.5];
    p.tailFreq = 0.9;
    earFlicks(p, ctx);
  },

  sit(p, ctx) {
    sitBody(p, ctx);
    breathe(p, ctx.t, 0.8);
    p.head[1] += 0.15 * Math.sin(ctx.t * 0.31) * Math.sin(ctx.t * 0.17 + 2);
    earFlicks(p, ctx);
  },

  walk(p, ctx) { gait(p, ctx, false); },
  run(p, ctx) { gait(p, ctx, true); },

  sleep(p, ctx) {
    const { L } = ctx;
    const j = L.joints;
    const t = ctx.t;
    // 甜甜圈睡姿：半侧卧（右侧着地），脊柱在地面平面里向左弯（一部分是屈、一部分是偏航，
    // 两者按侧卧角度分配），头回到后腿边，尾巴贴地绕到脸前。
    const G = L.P.girth;
    const r = 0.85, sr = Math.sin(r), cr = Math.cos(r);
    const curl = (a) => [a * sr, a * cr, 0];
    p.pelvis = [-0.07, 0.07 * G + 0.06 * Math.max(0, (L.Hc - 0.19) / 0.17), j.pelvis.z + 0.02];
    p.pelvisRot = [0.0, -0.35, r];
    p.spine1 = curl(0.55);
    p.spine2 = curl(0.62);
    p.chest = curl(0.6);
    p.neck1 = curl(0.55);
    p.neck2 = curl(0.45);
    p.head = [0.35 * sr + 0.6, 0.35 * cr + 0.1, -0.55];
    const b = Math.sin(t * TAU * 0.22);
    p.spine2[0] += 0.025 * b; p.chest[0] -= 0.015 * b;
    // 腿收在身体下面（身体坐标）
    const fx = L.legs.fL.contact.x, hx = L.legs.hL.contact.x;
    p.lfB = [fx * 1.1, 0.08, j.chest.z + 0.045]; p.rfB = [-fx * 0.2, 0.1, j.chest.z + 0.03];
    p.lhB = [hx * 1.2, 0.07, j.pelvis.z + 0.095]; p.rhB = [-hx * 0.3, 0.095, j.pelvis.z + 0.08];
    p.lfW = p.rfW = p.lhW = p.rhW = 1;
    p.lf[3] = p.rf[3] = 2.0;
    p.lh[3] = p.rh[3] = 0.2; p.lh[4] = p.rh[4] = -1.15;
    p.earL = [0.25, 0, 0.25]; p.earR = [0.25, 0, -0.25];
    p.tail = [-0.5, 0, 1.15, 3.1, 1.0, 0.03, 1, 1, 0.4];
    p.tailFreq = 0.25;
    p.eyes = 0;
    p.look = 0;
  },

  groom(p, ctx) {
    sitBody(p, ctx);
    const t = ctx.tau;
    const cyc = 4.2;
    const ph = (t % cyc) / cyc;
    const lickT = 0.5; // 前半舔爪，后半洗脸
    const m = ctx.mouth, cheek = ctx.cheek, ear = ctx.earPt;
    const head = p.head, neck2 = p.neck2;
    let tgt;
    if (ph < lickT) {
      const k = sstep(0, 0.12, ph) * (1 - sstep(0.92, 1, ph / lickT));
      tgt = [m.x - 0.01, m.y - 0.04, m.z + 0.0];
      head[0] += 0.38 * k + 0.07 * Math.sin(t * TAU * 3.2) * k;
      neck2[0] += 0.12 * k;
      head[1] += -0.2 * k;
      p.rf[3] = mix(0, 1.6, k);
      p.eyes = 0.45;
    } else {
      const s = (ph - lickT) / (1 - lickT);
      const w = Math.sin(s * TAU * 2) * 0.5 + 0.5; // 两次擦脸
      tgt = [mix(cheek.x, ear.x, w) - 0.012, mix(cheek.y, ear.y, w) - 0.03, mix(cheek.z, ear.z, w) - 0.005];
      head[0] += 0.3; head[2] += -0.35; head[1] += -0.35;
      neck2[1] += -0.15;
      p.rf[3] = 1.4;
      p.eyes = 0.25;
    }
    // 够不着时把目标拉回到前腿可达范围内（避免整条腿绷直、爪子悬空）
    if (ctx.shoulderR && ctx.reachF) {
      const sh = ctx.shoulderR, off = ctx.wristOff;
      const dx = tgt[0] + off.x - sh.x, dy = tgt[1] + off.y - sh.y, dz = tgt[2] + off.z - sh.z;
      const d = Math.hypot(dx, dy, dz), maxD = ctx.reachF * 0.96;
      if (d > maxD) { const k = maxD / d; tgt = [sh.x + dx * k - off.x, sh.y + dy * k - off.y, sh.z + dz * k - off.z]; }
    }
    const lift = sstep(0, 0.08, ph) * (1 - sstep(0.95, 1, ph));
    p.rf = [mix(p.rf[0], tgt[0], lift), mix(0, tgt[1], lift), mix(p.rf[2], tgt[2], lift), p.rf[3] * lift];
    p.chest[2] += -0.08 * lift;
    p.spine2[2] += -0.05 * lift;
    p.earL[2] += 0.15; p.earR[2] -= 0.15;
    p.look = 0.2;
  },

  paw(p, ctx) {
    const { L } = ctx;
    const t = ctx.tau;
    breathe(p, ctx.t, 0.6);
    // 前身略压低，盯着前方地面
    p.pelvis[1] -= 0.006;
    p.chest[0] += 0.12; p.spine2[0] += 0.04;
    p.neck1[0] += 0.05; p.head[0] += 0.4;
    const fl = L.legs.fL.contact;
    const cyc = 1.3;
    const ph = (t % cyc) / cyc;
    let x = fl.x, y = 0, z = fl.z, pitch = 0;
    if (ph < 0.35) { const s = sstep(0, 0.35, ph); y = 0.075 * s; z = fl.z + 0.03 * s; pitch = 0.9 * s; x = fl.x + 0.005 * s; }
    else if (ph < 0.5) { const s = sstep(0.35, 0.5, ph); y = 0.075 - 0.065 * s; z = fl.z + 0.03 + 0.07 * s; pitch = 0.9 - 0.8 * s; x = fl.x - 0.015 * s; }
    else if (ph < 0.7) { const s = sstep(0.5, 0.7, ph); y = 0.01 + 0.012 * Math.sin(Math.PI * s); z = fl.z + 0.1 - 0.03 * s; pitch = 0.1; x = fl.x - 0.015; }
    else { const s = sstep(0.7, 1, ph); y = 0.022 * (1 - s) * Math.sin(Math.PI * s * 0.9 + 0.3); z = mix(fl.z + 0.07, fl.z, s); pitch = 0.1 * (1 - s); x = mix(fl.x - 0.015, fl.x, s); }
    p.lf = [x, y, z, pitch];
    p.chest[2] += -0.06 * sstep(0, 0.35, ph) * (1 - sstep(0.7, 1, ph));
    p.head[1] += 0.12 * Math.sin(ph * TAU);
    p.tail = [-0.7, 0.2, 0, 0.5, 1.4, 0.35, 0, 1, 0.5];
    p.tailFreq = 2.2;
    p.earL[0] -= 0.15; p.earR[0] -= 0.15;
    p.look = 0.3;
  },

  perch(p, ctx) {
    const { L } = ctx;
    const j = L.joints;
    const t = ctx.t;
    // 面包状：四条腿收在身体下面，肚皮贴在 y=0（人的肩上），尾巴垂下
    const by = 0.078 * L.P.girth;
    p.elbowUp = 0.9;
    p.pelvis = [0, by + 0.002, j.pelvis.z];
    p.pelvisRot = [0.0, 0, 0];
    p.spine2 = [0.0, 0, 0];
    p.chest = [-0.03, 0, 0];
    p.neck1 = [-0.18, 0, 0];
    p.neck2 = [-0.05, 0, 0];
    p.head = [0.22, 0, 0];
    breathe(p, t, 1, 0.26);
    p.head[1] += 0.25 * Math.sin(t * 0.21) * Math.sin(t * 0.13);
    const fl = L.legs.fL.contact, hl = L.legs.hL.contact;
    p.lf = [fl.x * 0.85, 0.0, j.chest.z + 0.005, 2.5];
    p.rf = [-fl.x * 0.85, 0.0, j.chest.z + 0.005, 2.5];
    p.lh = [hl.x * 1.12, 0.004, j.pelvis.z + 0.085, 0.25, -1.25];
    p.rh = [-hl.x * 1.12, 0.004, j.pelvis.z + 0.085, 0.25, -1.25];
    p.tail = [-1.45, -1.5, 0.05, 0.15, 1, 0.1, 1, 0, 0.5];
    p.tailFreq = 0.5;
    p.eyes = 0.55 + 0.45 * sstep(0.6, 1, Math.sin(t * 0.13) * 0.5 + 0.5);
    earFlicks(p, ctx);
  },

  pounce(p, ctx) {
    const { L } = ctx;
    const t = ctx.tau;
    const cyc = 3.2;
    const ph = (t % cyc) / cyc;
    const fl = L.legs.fL.contact, hl = L.legs.hL.contact;
    // 伏低潜行：前身贴地、头低平伸、耳朵向前，屁股左右扭
    const dip = 0.045 - 0.07 * (L.P.girth - 1) + 0.02 * (L.Hc - 0.19) / 0.17;
    const crouch = (k) => {
      p.pelvis[1] -= dip * k; p.pelvis[2] -= 0.01 * k;
      p.pelvisRot[0] += 0.1 * k;
      p.spine2[0] += 0.04 * k; p.chest[0] += 0.04 * k;
      p.shoulder[1] -= 0.012 * k;
      p.neck1[0] += 0.25 * k; p.neck2[0] += -0.15 * k; p.head[0] += -0.18 * k;
      p.earL[0] -= 0.12 * k; p.earR[0] -= 0.12 * k;
      p.lf[2] += 0.02 * k; p.rf[2] += 0.02 * k;
    };
    const wigOn = sstep(0.25, 0.32, ph) * (1 - sstep(0.52, 0.58, ph));
    const wig = Math.sin(t * TAU * 3) * wigOn;
    let k = sstep(0, 0.2, ph);
    // 扑：0.6–0.72 身体前冲伸展，0.72–0.85 落下收回
    const go = sstep(0.6, 0.7, ph) * (1 - sstep(0.74, 0.9, ph));
    if (ph >= 0.85) k = 1 - sstep(0.85, 1, ph);
    crouch(k * (1 - go * 0.7));
    p.pelvisRot[1] += 0.07 * wig; p.pelvis[0] += 0.006 * wig;
    p.lh[1] = Math.max(0, 0.01 * Math.sin(t * TAU * 3)) * wigOn;
    p.rh[1] = Math.max(0, -0.01 * Math.sin(t * TAU * 3)) * wigOn;
    if (go > 0) {
      p.pelvis[2] += 0.1 * go; p.pelvis[1] += 0.006 * go;
      p.pelvisRot[0] -= 0.06 * go; p.chest[0] += 0.06 * go;
      p.lf = [fl.x, 0.03 * go, fl.z + 0.16 * go, -0.5 * go];
      p.rf = [-fl.x, 0.035 * go, fl.z + 0.15 * go, -0.5 * go];
      p.lh[2] = hl.z + 0.01 * go; p.rh[2] = hl.z + 0.01 * go;
      p.lh[3] = p.rh[3] = -0.6 * go; p.lh[4] = p.rh[4] = 0.5 * go;
      p.neck1[0] += 0.1 * go; p.head[0] -= 0.1 * go;
    }
    p.tail = [-0.15 - 0.15 * k, -0.05 + 0.3 * go, 0, 0, 1, 0.12 + 0.25 * k * (1 - go), 0, 1, 0.9];
    p.tailFreq = 3.5;
    p.look = 0.5;
  },

  look(p, ctx) {
    const t = ctx.tau;
    breathe(p, ctx.t, 0.7);
    // 前身抬起，抬头左右张望
    p.pelvisRot[0] -= 0.08; p.spine2[0] -= 0.05; p.chest[0] -= 0.02;
    p.pelvis[1] -= 0.004;
    p.neck1[0] -= 0.3; p.neck2[0] -= 0.2; p.head[0] -= 0.2;
    const scan = Math.sin(t * 0.9) * 0.9 + 0.2 * Math.sin(t * 2.3);
    const hold = Math.tanh(scan * 2.2) * 0.75;
    p.neck2[1] += 0.4 * hold; p.head[1] += 0.45 * hold;
    p.head[2] += -0.12 * hold;
    p.earL[1] += 0.3 * hold; p.earR[1] += 0.3 * hold;
    p.tail = [0.25, 1.0, 0, 0.6, 1.6, 0.12, 0, 1, 0.5];
    p.tailFreq = 0.8;
    p.look = 0.3;
  },

  // ---- 内部状态（跳跃用） ----
  crouch(p, ctx) {
    const k = sstep(0, 0.35, ctx.tau);
    p.pelvis[1] -= 0.06 * k; p.pelvisRot[0] += 0.05 * k;
    p.chest[0] += 0.0; p.neck1[0] -= 0.25 * k; p.head[0] += 0.25 * k;
    p.lh[2] += 0.02 * k; p.rh[2] += 0.02 * k;
    p.lf[2] -= 0.01 * k; p.rf[2] -= 0.01 * k;
    p.tail = [-0.2, 0.1, 0, 0, 1, 0.25, 0, 1, 0.9];
    p.tailFreq = 3;
    p.earL[0] -= 0.1; p.earR[0] -= 0.1;
  },

  air(p, ctx) {
    const { L } = ctx;
    const s = ctx.air ?? 0;          // 0..1 飞行进度
    const slope = ctx.airSlope ?? 0; // 轨迹俯仰
    const fl = L.legs.fL.contact, hl = L.legs.hL.contact;
    const ext = Math.sin(Math.PI * Math.min(1, s * 1.6));
    p.pelvisRot[0] = clamp(-slope * 0.6, -0.6, 0.6);
    p.pelvis[1] += 0.01;
    p.spine1[0] -= 0.05 * ext; p.chest[0] += 0.05 * ext;
    p.neck1[0] += -0.1; p.head[0] += clamp(slope * 0.6, -0.5, 0.5) + 0.1;
    const reach = sstep(0.4, 1, s);
    p.lf = [fl.x, 0.06 - 0.05 * reach, fl.z + 0.06 + 0.03 * ext, 0.4 * (1 - reach)];
    p.rf = [-fl.x, 0.065 - 0.05 * reach, fl.z + 0.07 + 0.03 * ext, 0.4 * (1 - reach)];
    p.lh = [hl.x, 0.05 * ext + 0.01, hl.z - 0.07 * ext + 0.02 * reach, 0.6 * ext, 0.35 * ext];
    p.rh = [-hl.x, 0.05 * ext + 0.015, hl.z - 0.07 * ext + 0.02 * reach, 0.6 * ext, 0.35 * ext];
    p.tail = [0.1 - 0.4 * s, 0.4, 0, 0, 1, 0.08, 0, 1, 0.5];
    p.tailFreq = 2;
    p.earL[0] -= 0.15; p.earR[0] -= 0.15;
  },

  land(p, ctx) {
    const s = clamp(ctx.tau / 0.28, 0, 1);
    const k = Math.sin(Math.PI * s);
    p.pelvis[1] -= 0.045 * k; p.pelvisRot[0] += 0.08 * k;
    p.chest[0] += 0.05 * k; p.neck1[0] -= 0.15 * k; p.head[0] += 0.1 * k;
    p.tail = [-0.3, 0.3, 0, 0, 1, 0.1, 0, 1, 0.5];
  },
};

// 行走 / 奔跑步态
function gait(p, ctx, run) {
  const { L } = ctx;
  const j = L.joints;
  const ph = ctx.phase;
  const duty = run ? 0.36 : 0.62;
  const R = ctx.gaitR ?? (run ? 0.22 : 0.12);
  const lift = run ? 0.05 : 0.032;
  const fl = L.legs.fL.contact, fr = L.legs.fR.contact, hl = L.legs.hL.contact, hr = L.legs.hR.contact;
  const off = run ? { lh: 0, rh: 0.07, lf: 0.45, rf: 0.53 } : { rh: 0, lf: 0.1, lh: 0.5, rf: 0.6 };
  const fOff = run ? 0.008 : 0.012;
  const F = (c, o, front) => {
    const g = gaitFoot(ph + o, duty, R, lift * (front ? 1.1 : 1));
    return front ? [c.x, g.y, c.z + fOff + g.dz, 0.9 * g.sw] : [c.x, g.y, c.z + g.dz, 0.5 * g.sw, -0.45 * g.sw];
  };
  p.lf = F(fl, off.lf, true); p.rf = F(fr, off.rf, true);
  p.lh = F(hl, off.lh, false); p.rh = F(hr, off.rh, false);
  const w = TAU * ph;
  if (!run) {
    p.pelvis[1] = j.pelvis.y - 0.008 - 0.0035 * Math.cos(2 * w);
    p.pelvisRot[2] += 0.035 * Math.sin(w);
    p.pelvisRot[1] += 0.05 * Math.sin(w);
    p.spine1[1] -= 0.03 * Math.sin(w);
    p.chest[1] -= 0.04 * Math.sin(w + 0.6);
    p.chest[2] -= 0.03 * Math.sin(w + 0.6);
    p.head[1] += 0.02 * Math.sin(w);
    p.neck1[0] += 0.04; p.head[0] += 0.0;
    p.tail = [0.12, 0.85, 0, 0.1, 1.4, 0.18, 0, 1, 0.5];
    p.tailFreq = 1.0 / Math.max(0.3, ctx.cycleT || 0.6) * 0.5;
  } else {
    // 奔跑：脊柱屈伸 + 身体起伏
    const a = 0.16 * Math.sin(w - 0.9);
    p.pelvis[1] = j.pelvis.y - 0.03 + 0.012 * Math.sin(w * 2 - 0.5);
    p.shoulder = [0, -0.01, 0.008];
    p.pelvisRot[0] += -a * 0.8;
    p.spine1[0] += a * 0.5; p.spine2[0] += a * 0.7; p.chest[0] += a * 0.6;
    p.neck1[0] += -a * 0.6 + 0.12; p.head[0] += -0.1;
    p.tail = [0.1, 0.3, 0, 0, 1, 0.12, 0, 1, 0.5];
    p.tailFreq = 1.5;
    p.earL[0] -= 0.2; p.earR[0] -= 0.2; p.earL[2] += 0.15; p.earR[2] -= 0.15;
  }
}
