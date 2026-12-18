// 主画面（相当于头显里的 Stage）：
// - 邀咪来身边（Mixed）：透明背景叠在现实层上，猫从展品里跳出来，跳到被视线选中的人和物上。
// - 走进去（Progressive）：把时代场景渲染到离屏纹理，再从展品的位置开一扇「门」合成到现实层上，沉浸度越高门越大。
import * as THREE from 'three';

const V_FOV = 60;                       // 和常见手机/网络摄像头的竖直视角差不多
const EYE = 1.45;                       // 假设观众眼睛离地 1.45 m（拿手机或戴头显站着）
// 各种语义物体的大致真实高度（米），用来从检测框的高度估计距离
const REAL_H = { HUMAN: 1.7, CHAIR: 0.9, SOFA: 0.85, TABLE: 0.75, PLANT: 0.8, SCREEN: 0.5, CAT: 0.3, DOG: 0.55, OBJECT: 0.25, LAMP: 1.5, WALL_ART: 0.7, BED: 0.6 };
// 演示展厅是一张画出来的透视图，画框和长椅都比真实世界「放大」了，按画面里的比例换一套高度
const DEMO_H = { ...REAL_H, WALL_ART: 1.8, CHAIR: 0.5, PLANT: 1.1, LAMP: 1.6 };

const PORTAL_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PORTAL_FS = `
  uniform sampler2D tWorld; uniform vec2 uCenter; uniform float uRadius; uniform float uAspect; uniform float uTime; uniform vec3 uEdge;
  varying vec2 vUv;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec4 c = texture2D(tWorld, vUv);
    vec2 d = vUv - uCenter; d.x *= uAspect;
    float r = length(d);
    float ang = atan(d.y, d.x);
    float n = (noise(vec2(ang * 2.2, uTime * 0.25)) - 0.5) * 0.06 + (noise(vec2(ang * 9.0, uTime * 0.6)) - 0.5) * 0.02;
    float edge = uRadius * (1.0 + n);
    float a = 1.0 - smoothstep(edge - 0.012, edge, r);
    float ring = (smoothstep(edge - 0.045, edge - 0.008, r)) * a;
    vec3 col = mix(c.rgb, uEdge, ring * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a);
  }`;

export function createStage({ canvas, labelsEl, sayEl, onWorldHotspot }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  // ---------- 邀咪来身边：叠在现实上的场景 ----------
  const ar = new THREE.Scene();
  ar.add(new THREE.HemisphereLight('#fff8ec', '#3a3f48', 1.6));
  const sun = new THREE.DirectionalLight('#fff1dc', 1.8); sun.position.set(0.6, 2, 1.2); ar.add(sun);
  const arCam = new THREE.PerspectiveCamera(V_FOV, 1, 0.03, 60);
  arCam.position.set(0, EYE, 0);
  // 地面阴影圈（真实感：猫落地时脚下有一团影子）
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; ar.add(shadow);

  let arCat = null, arProps = null, artAnchor = null, catOut = false, lastCatTarget = null, heights = REAL_H;

  // ---------- 走进去：时代场景 ----------
  let world = null, worldScene = null, worldCat = null;
  const wCam = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
  const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: {
      tWorld: { value: rt.texture }, uCenter: { value: new THREE.Vector2(0.5, 0.5) }, uRadius: { value: 0 },
      uAspect: { value: 1 }, uTime: { value: 0 }, uEdge: { value: new THREE.Color('#ffd27a') },
    },
    vertexShader: PORTAL_VS, fragmentShader: PORTAL_FS, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  }));
  portal.frustumCulled = false;
  const portalScene = new THREE.Scene(); portalScene.add(portal);
  const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let mode = 'idle', immersion = 0, immTarget = 0, worldT = 0;
  let yaw = 0, pitch = 0, look = null;
  const keys = new Set();
  let worldLabels = [];
  let guideTimer = 0, guideIdx = 0;
  let sayTimer = 0;

  // ---------- 尺寸 ----------
  let W = 1, H = 1;
  function resize() {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, false);
    arCam.aspect = W / H; arCam.updateProjectionMatrix();
    wCam.aspect = W / H; wCam.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    rt.setSize(Math.floor(W * pr), Math.floor(H * pr));
    portal.material.uniforms.uAspect.value = W / H;
  }
  addEventListener('resize', resize); resize();

  // ---------- 屏幕 ↔ 空间 ----------
  const _v = new THREE.Vector3();
  function screenRay(nx, ny) {
    _v.set(nx * 2 - 1, -(ny * 2 - 1), 0.5).unproject(arCam).sub(arCam.position).normalize();
    return _v.clone();
  }
  // 屏幕上的一点 → 地面（y=0）上的点
  function floorPoint(nx, ny) {
    const dir = screenRay(nx, Math.max(ny, 0.58));
    const t = dir.y < -0.02 ? -arCam.position.y / dir.y : 6;
    const p = arCam.position.clone().addScaledVector(dir, Math.min(t, 7));
    p.y = 0; return p;
  }
  // 检测框 → 猫落脚的空间点
  function boxToPoint(det) {
    const b = det.box, sem = det.semantic || 'OBJECT';
    if (sem === 'FLOOR') return floorPoint(det.gazeX ?? (b.x + b.w / 2), det.gazeY ?? (b.y + b.h * 0.5));
    const realH = heights[sem] || 0.5;
    const visible = 2 * Math.tan(THREE.MathUtils.degToRad(V_FOV / 2));
    const dist = THREE.MathUtils.clamp(realH / (visible * Math.max(b.h, 0.04)), 0.7, 6);
    let ny;
    if (sem === 'HUMAN') ny = b.y + b.h * 0.2;            // 肩膀
    else if (sem === 'WALL_ART') ny = b.y + b.h * 0.98;  // 画框下沿
    else if (['CAT', 'DOG', 'FLOOR'].includes(sem)) ny = b.y + b.h;   // 旁边地面
    else ny = b.y + b.h * 0.12;                           // 桌椅、植物、屏幕的顶面
    const nx = b.x + b.w / 2 + (['CAT', 'DOG'].includes(sem) ? b.w * 0.6 : 0);
    const p = arCam.position.clone().addScaledVector(screenRay(nx, ny), dist);
    if (['CAT', 'DOG'].includes(sem)) p.y = 0;
    return p;
  }
  function project(p) {
    _v.copy(p).project(mode === 'enter' ? wCam : arCam);
    return { x: (_v.x + 1) / 2 * W, y: (1 - _v.y) / 2 * H, front: _v.z < 1 };
  }

  // ---------- 猫说话气泡 ----------
  function say(text, ms = 3200) {
    if (!sayEl) return;
    sayEl.textContent = text; sayEl.hidden = !text;
    sayTimer = ms / 1000;
  }
  function placeSay() {
    const cat = mode === 'enter' ? worldCat : arCat;
    if (!sayEl || sayEl.hidden || !cat) return;
    const p = new THREE.Vector3();
    if (cat.anchors?.head) { cat.anchors.head.getWorldPosition(p); p.y += 0.12 * (cat.object.scale.y || 1); }
    else { cat.object.getWorldPosition(p); p.y += 0.42 * (cat.object.scale.y || 1); }
    const s = project(p);
    sayEl.style.left = s.x + 'px'; sayEl.style.top = s.y + 'px';
  }

  // ---------- 换展品 ----------
  let deps = null, exhibit = null, worldMod = null;
  function setExhibit(ex, { createCat, worldModule }) {
    exhibit = ex; worldMod = worldModule; deps = { createCat };
    if (arCat) { ar.remove(arCat.object); arCat.dispose?.(); arCat = null; }
    if (arProps) { ar.remove(arProps.group); arProps.dispose?.(); arProps = null; }
    disposeWorld();
    catOut = false; shadow.visible = false;
    try {
      arCat = createCat({ style: ex.cat?.style || 'ukiyo-white', scale: 1 });
      arCat.object.visible = false; ar.add(arCat.object);
    } catch (e) { console.warn('猫模型加载失败', e); }
    try {
      if (worldModule?.buildReleaseProps) { arProps = worldModule.buildReleaseProps(); arProps.floorY = 0; ar.add(arProps.group); }
    } catch (e) { console.warn('道具加载失败', e); }
  }

  function disposeWorld() {
    if (worldCat) { worldCat.dispose?.(); worldCat = null; }
    if (world) { world.dispose?.(); world = null; }
    worldScene = null;
    clearWorldLabels();
  }

  // ---------- 邀咪来身边 ----------
  function setArt(artBox) {
    // artBox：展品在画面里的框（0–1）。没有就假定在画面正中
    const b = artBox || { x: 0.36, y: 0.2, w: 0.28, h: 0.34 };
    artAnchor = { box: b, point: boxToPoint({ box: b, semantic: 'WALL_ART' }), center: (() => {
      const realH = heights.WALL_ART, visible = 2 * Math.tan(THREE.MathUtils.degToRad(V_FOV / 2));
      const dist = THREE.MathUtils.clamp(realH / (visible * Math.max(b.h, 0.05)), 0.7, 6);
      return arCam.position.clone().addScaledVector(screenRay(b.x + b.w / 2, b.y + b.h / 2), dist);
    })() };
  }

  // 每次放出来都有一个编号；中途被「回到现在」或换展品打断时，旧的那次不再往下走
  let releaseId = 0;
  async function release(artBox) {
    if (!arCat) return false;
    const my = ++releaseId;
    setArt(artBox);
    mode = 'release';
    const c = artAnchor.center;
    arCat.object.visible = true;
    arCat.object.position.copy(c);
    arCat.object.scale.setScalar(0.01);
    arCat.object.lookAt(arCam.position.x, c.y, arCam.position.z);
    const dir = arCam.position.clone().sub(c).normalize();
    arProps?.emit?.(c.clone(), dir);
    // 从画里「长」出来
    await tween(0.6, k => { if (my === releaseId) arCat.object.scale.setScalar(Math.max(0.01, easeOutBack(k))); });
    if (my !== releaseId || mode !== 'release') return false;
    catOut = true;
    // 跳到画下方、偏右一点的地面上
    const b = artAnchor.box;
    const land = floorPoint(b.x + b.w * 0.78, Math.min(0.93, b.y + b.h + 0.2));
    await jump(land, 0.6);
    if (my !== releaseId || mode !== 'release') return false;
    arCat.setState?.('sit');
    return true;
  }
  // 立刻收起猫（不播动画）
  function hideCat() {
    releaseId++;
    catOut = false;
    if (arCat) { arCat.setState?.('sit'); arCat.object.visible = false; }
    shadow.visible = false;
    if (sayEl) sayEl.hidden = true;
  }

  async function recall() {
    if (!arCat) return;
    if (!catOut) { hideCat(); return; }   // 还在往外跳：直接收起
    releaseId++;
    catOut = false;
    const target = artAnchor?.center || arCam.position.clone().add(new THREE.Vector3(0, 0, -2));
    await jump(target, 0.6);
    await tween(0.4, k => arCat.object.scale.setScalar(Math.max(0.01, 1 - k)));
    arCat.object.visible = false; shadow.visible = false;
  }

  async function jump(p, height = 0.5) {
    if (!arCat) return;
    const from = arCat.object.position.clone();
    const d = from.distanceTo(p);
    const dur = THREE.MathUtils.clamp(0.45 + d * 0.18, 0.5, 1.1);
    if (typeof arCat.jumpTo === 'function') {
      await arCat.jumpTo(p, { height: Math.max(height, d * 0.25), duration: dur });
    } else {
      await tween(dur, k => {
        arCat.object.position.lerpVectors(from, p, k);
        arCat.object.position.y += Math.sin(Math.PI * k) * Math.max(height, d * 0.25);
      });
    }
    lastCatTarget = p.clone();
  }

  // 视线停留在某个检测物上：猫跳过去，做这只猫在 exhibit.json 里写好的动作
  async function catTo(det) {
    if (!catOut || !arCat) return null;
    const sem = det.semantic || 'OBJECT';
    const beh = exhibit?.cat?.behaviors?.[sem] || exhibit?.cat?.behaviors?.OBJECT || { pose: 'groom', say: '' };
    let p = boxToPoint(det);
    if (sem === 'WALL_ART') {
      // 钻进另一幅画串个门，再出来
      await jump(p, 0.5);
      await tween(0.35, k => arCat.object.scale.setScalar(Math.max(0.01, 1 - k)));
      if (beh.say) say(beh.say);
      await wait(1400);
      await tween(0.45, k => arCat.object.scale.setScalar(Math.max(0.01, easeOutBack(k))));
      arCat.setState?.('sit');
      return beh;
    }
    if (sem === 'HUMAN') {
      // 肩上：落在框靠一侧的肩膀
      p = boxToPoint({ ...det, box: { ...det.box, x: det.box.x + det.box.w * 0.18, w: det.box.w * 0.3 } });
    }
    arCat.lookAt?.(p);
    await jump(p, 0.45);
    arCat.object.lookAt(arCam.position.x, arCat.object.position.y, arCam.position.z);
    arCat.setState?.(beh.pose || 'sit');
    if (beh.say) say(beh.say);
    return beh;
  }

  // ---------- 走进去 ----------
  async function enter(artBox) {
    if (!worldMod?.buildWorld) throw new Error('这个时代的场景还没做好');
    setArt(artBox);
    if (!world) {
      world = worldMod.buildWorld({ quality: innerWidth < 900 ? 'low' : 'high' });
      worldScene = new THREE.Scene();
      worldScene.add(world.group);
      worldScene.background = world.background ?? new THREE.Color('#202020');
      worldScene.fog = world.fog ?? null;
      try {
        worldCat = deps.createCat({ style: exhibit.cat?.style || 'ukiyo-white', scale: 1 });
        const s0 = world.catSpots?.[0];
        if (s0) { worldCat.object.position.copy(s0.position); worldCat.setState?.(s0.state || 'sit'); }
        worldScene.add(worldCat.object);
      } catch (e) { console.warn('场景里的猫加载失败', e); }
      buildWorldLabels();
    }
    // 观众站在出生点，面朝场景里的目标
    wCam.position.copy(world.spawn.position);
    const dir = world.spawn.target.clone().sub(world.spawn.position);
    yaw = Math.atan2(-dir.x, -dir.z); pitch = Math.asin(THREE.MathUtils.clamp(dir.normalize().y, -0.9, 0.9));
    mode = 'enter'; immersion = 0; immTarget = 1; guideTimer = 2; guideIdx = 0; worldT = 0;
    if (arCat) arCat.object.visible = false;
    shadow.visible = false;
    const b = artAnchor.box;
    portal.material.uniforms.uCenter.value.set(b.x + b.w / 2, 1 - (b.y + b.h / 2));
    return world;
  }
  function exitEnter(instant = false) {
    immTarget = 0;
    const done = () => { mode = 'idle'; immersion = 0; clearWorldLabels(); };
    if (instant || mode !== 'enter') { done(); return Promise.resolve(); }
    const t0 = performance.now();
    return new Promise(res => {
      const check = () => {
        // 正常情况下等门关上；超过 3 秒（比如后台标签页动画很慢）就直接关
        if (mode !== 'enter' || immersion < 0.02 || performance.now() - t0 > 3000) { if (mode === 'enter') done(); res(); }
        else requestAnimationFrame(check);
      };
      check();
    });
  }
  function setImmersion(v) { immTarget = THREE.MathUtils.clamp(v, 0, 1); }

  function clearWorldLabels() { worldLabels.forEach(l => l.el.remove()); worldLabels = []; }
  function buildWorldLabels() {
    clearWorldLabels();
    const titleOf = id => (exhibit?.hotspots || []).concat(exhibit?.sceneOnly || []).find(h => h.id === id)?.title;
    for (const h of world.hotspots || []) {
      const el = document.createElement('button');
      el.className = 'wlabel'; el.type = 'button';
      el.textContent = titleOf(h.id) || h.label || h.id;
      el.addEventListener('click', () => {
        onWorldHotspot?.(h.id);
        // 猫走到离这个故事点最近的猫点
        const near = (world.catSpots || []).slice().sort((a, b) => a.position.distanceTo(h.position) - b.position.distanceTo(h.position))[0];
        if (near && worldCat) guideTo(near);
      });
      labelsEl.appendChild(el);
      worldLabels.push({ el, pos: h.position });
    }
  }
  async function guideTo(spot) {
    if (!worldCat) return;
    const p = spot.position;
    const d = worldCat.object.position.distanceTo(p);
    const high = Math.abs(p.y - worldCat.object.position.y) > 0.25;
    try {
      if (high || d < 1.2) await worldCat.jumpTo?.(p, { height: Math.max(0.35, Math.abs(p.y - worldCat.object.position.y) + 0.3), duration: 0.8 });
      else await worldCat.walkTo?.(p, { speed: 0.7 });
      worldCat.setState?.(spot.state || 'sit');
    } catch { /* 猫被打断就算了 */ }
  }

  // 环顾：拖动转头，WASD / 方向键走动，滚轮前后
  canvas.addEventListener('pointerdown', e => { if (mode === 'enter') { look = { x: e.clientX, y: e.clientY, yaw, pitch }; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener('pointermove', e => {
    if (mode !== 'enter' || !look) return;
    yaw = look.yaw + (e.clientX - look.x) * 0.0045;
    pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - look.y) * 0.0035, -1.2, 1.2);
  });
  canvas.addEventListener('pointerup', () => { look = null; });
  canvas.addEventListener('wheel', e => { if (mode === 'enter') { moveForward(-e.deltaY * 0.004); e.preventDefault(); } }, { passive: false });
  addEventListener('keydown', e => { if (mode === 'enter' && !e.target.closest?.('input,textarea')) keys.add(e.key.toLowerCase()); });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  function moveForward(d, strafe = 0) {
    const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const r = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    wCam.position.addScaledVector(f, d).addScaledVector(r, strafe);
    // 不要走出场景太远
    const s = world?.spawn.position;
    if (s) { const off = wCam.position.clone().sub(s); off.y = 0; if (off.length() > 12) wCam.position.copy(s).add(off.setLength(12)).setY(wCam.position.y); }
  }

  // ---------- 主循环 ----------
  const clock = new THREE.Clock();
  let tweens = [];
  function tween(sec, fn) { return new Promise(res => tweens.push({ t: 0, sec, fn, res })); }
  function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    tweens = tweens.filter(tw => { tw.t += dt; const k = Math.min(1, tw.t / tw.sec); tw.fn(k); if (k >= 1) { tw.res(); return false; } return true; });
    if (sayTimer > 0) { sayTimer -= dt; if (sayTimer <= 0 && sayEl) sayEl.hidden = true; }

    if (mode === 'enter' && world) {
      immersion += (immTarget - immersion) * Math.min(1, dt * 1.6);
      // 走动
      const sp = dt * 1.6;
      if (keys.has('w') || keys.has('arrowup')) moveForward(sp);
      if (keys.has('s') || keys.has('arrowdown')) moveForward(-sp);
      if (keys.has('a') || keys.has('arrowleft')) moveForward(0, -sp);
      if (keys.has('d') || keys.has('arrowright')) moveForward(0, sp);
      wCam.rotation.set(0, 0, 0); wCam.rotateY(yaw); wCam.rotateX(pitch);
      worldT += dt;
      world.update?.(dt, worldT); worldCat?.update?.(dt, worldT);
      // 猫自己带路：过一会儿换一个点
      guideTimer -= dt;
      if (guideTimer <= 0 && world.catSpots?.length) { guideIdx = (guideIdx + 1) % world.catSpots.length; guideTo(world.catSpots[guideIdx]); guideTimer = 9; }
      renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(worldScene, wCam);
      renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); renderer.clear();
      const u = portal.material.uniforms;
      const b = artAnchor.box;
      const r0 = Math.max(b.w * (W / H), b.h) * 0.55;
      const rMax = Math.hypot(W / H, 1) * 1.05;
      u.uRadius.value = immersion < 0.005 ? 0 : THREE.MathUtils.lerp(r0, rMax, Math.pow(immersion, 2.6));
      // 门开大以后，中心慢慢挪到画面正中
      u.uCenter.value.lerp(new THREE.Vector2(0.5, 0.5), Math.min(1, dt * immersion * 0.8));
      u.uTime.value = t;
      renderer.render(portalScene, orthoCam);
      // 场景里的标签
      const showLabels = immersion > 0.6;
      for (const l of worldLabels) {
        const s = project(l.pos);
        const vis = showLabels && s.front && s.x > -50 && s.x < W + 50 && s.y > 40 && s.y < H + 40;
        l.el.style.display = vis ? '' : 'none';
        if (vis) { l.el.style.left = s.x + 'px'; l.el.style.top = s.y + 'px'; }
      }
    } else {
      arCat?.update?.(dt, t); arProps?.update?.(dt, t);
      if (arCat && catOut) {
        const p = arCat.object.position;
        const groundY = lastCatTarget ? lastCatTarget.y : 0;
        const air = Math.abs(p.y - groundY);
        shadow.visible = true; shadow.position.set(p.x, groundY + 0.004, p.z);
        shadow.material.opacity = THREE.MathUtils.clamp(1 - air * 3, 0, 1) * (groundY > 0.3 ? 0.6 : 1);
        shadow.scale.setScalar(arCat.object.scale.x);
      }
      renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 0); renderer.clear();
      renderer.render(ar, arCam);
    }
    placeSay();
  }
  renderer.setAnimationLoop(frame);

  function setDemoScale(on) { heights = on ? DEMO_H : REAL_H; }
  const debug = { get arCat() { return arCat; }, get tweens() { return tweens.length; }, get artAnchor() { return artAnchor; }, arCam, ar };
  return {
    debug, setDemoScale, hideCat,
    setExhibit, release, recall, catTo, enter, exitEnter, setImmersion, say,
    emitProps() {
      if (mode === 'enter') return;
      const c = artAnchor?.center || arCam.position.clone().add(new THREE.Vector3(0, 0, -2));
      arProps?.emit?.(c.clone(), arCam.position.clone().sub(c).normalize());
    },
    get mode() { return mode; },
    get immersion() { return immersion; },
    get catOut() { return catOut; },
    setIdle() { mode = 'idle'; },
  };
}

function easeOutBack(k) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); }
