// 展品体（头显里的 Volumetric 窗口）：把展品拿在手里翻看。
// 立体展品（青铜猫像）直接显示模型；平面展品（版画、绢本、贴布被）做成有厚度的一张，正面是原图、背面是纸或布的背面。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { paperTexture, disposeTree } from '../core/style.js';

const MATERIAL_OF = { print: 'paper', statue: 'bronze', painting: 'silk', textile: 'cloth' };

function hotspotSprite(n) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(31,76,138,.88)'; g.beginPath(); g.arc(48, 48, 40, 0, Math.PI * 2); g.fill();
  g.lineWidth = 7; g.strokeStyle = '#fff'; g.stroke();
  g.fillStyle = '#fff'; g.font = '700 44px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), 48, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.renderOrder = 10; s.scale.setScalar(0.085);
  return s;
}

function backTexture(kind, title) {
  const base = kind === 'textile' ? '#efe7d4' : kind === 'painting' ? '#d9ccb0' : '#e9dfc8';
  const tex = paperTexture({ base, grain: 22, size: 512 });
  const c = tex.image; const g = c.getContext('2d');
  // 背面：一枚朱印和一行小字，提示「这里是背面」
  g.save();
  g.translate(c.width * 0.72, c.height * 0.78); g.rotate(-0.05);
  g.strokeStyle = 'rgba(170,40,30,.75)'; g.lineWidth = 6; g.strokeRect(-44, -44, 88, 88);
  g.fillStyle = 'rgba(170,40,30,.75)'; g.font = '700 30px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('背面', 0, 2);
  g.restore();
  g.fillStyle = 'rgba(60,50,40,.55)'; g.font = '22px serif';
  g.fillText(title || '', 36, 60);
  tex.needsUpdate = true;
  return tex;
}

export function createVolume(canvas, { onHotspot, onTap } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight('#fff6e8', '#2a2f38', 1.1));
  const key = new THREE.DirectionalLight('#fff3dd', 2.0); key.position.set(1.5, 2.5, 2); scene.add(key);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.01, 50);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false; controls.enableDamping = true; controls.rotateSpeed = 0.8;
  controls.minDistance = 0.6; controls.maxDistance = 6;

  const holder = new THREE.Group(); scene.add(holder);
  let content = null, hotspots = [], material = 'paper', baseDist = 2.4, zoom = 1, flipTarget = 0, flip = 0;
  let wobble = 0, running = false, visible = true;

  function fitCamera(obj) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
    const r = Math.max(size.x, size.y, size.z) * 0.5;
    baseDist = r / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.08;
    controls.target.copy(center);
    camera.position.set(center.x + baseDist * 0.18, center.y + baseDist * 0.08, center.z + baseDist);
    zoom = 1; controls.update();
  }

  async function show(exhibit, { createStatue } = {}) {
    if (content) { holder.remove(content); disposeTree(content); content = null; }
    hotspots = []; flip = flipTarget = 0; holder.rotation.set(0, 0, 0);
    material = MATERIAL_OF[exhibit.kind] || 'paper';
    const group = new THREE.Group();
    if (exhibit.kind === 'statue' && createStatue) {
      const statue = createStatue({ kind: exhibit.statue || 'gayer-anderson' });
      const box = new THREE.Box3().setFromObject(statue);
      const h = box.max.y - box.min.y || 0.42;
      statue.scale.multiplyScalar(1 / h); // 统一成 1 个单位高，窗口里看着合适
      group.add(statue);
      const b2 = new THREE.Box3().setFromObject(statue);
      (exhibit.hotspots || []).forEach((hs, i) => {
        const s = hotspotSprite(i + 1);
        s.position.set(
          THREE.MathUtils.lerp(b2.min.x, b2.max.x, (hs.x ?? 50) / 100),
          THREE.MathUtils.lerp(b2.max.y, b2.min.y, (hs.y ?? 50) / 100),
          b2.max.z + 0.02,
        );
        s.userData.hotspot = hs.id; group.add(s); hotspots.push(s);
      });
    } else {
      const tex = await new THREE.TextureLoader().loadAsync(exhibit.imageUrl);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const aspect = tex.image.width / tex.image.height;
      const h = 1, w = h * aspect, d = exhibit.kind === 'textile' ? 0.03 : 0.012;
      const edge = new THREE.MeshStandardMaterial({ color: exhibit.kind === 'textile' ? '#e8dfcc' : '#d8ccb0', roughness: 0.95 });
      const front = new THREE.MeshStandardMaterial({ map: tex, roughness: exhibit.kind === 'textile' ? 1 : 0.85 });
      const back = new THREE.MeshStandardMaterial({ map: backTexture(exhibit.kind, exhibit.title), roughness: 0.95 });
      const geo = exhibit.kind === 'textile' ? new THREE.BoxGeometry(w, h, d, 24, 24, 1) : new THREE.BoxGeometry(w, h, d);
      if (exhibit.kind === 'textile') {
        // 被子有一点起伏
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + Math.sin(p.getX(i) * 9) * Math.cos(p.getY(i) * 7) * 0.008);
        geo.computeVertexNormals();
      }
      const card = new THREE.Mesh(geo, [edge, edge, edge, edge, front, back]);
      card.userData.isExhibit = true;
      group.add(card);
      (exhibit.hotspots || []).forEach((hs, i) => {
        const s = hotspotSprite(i + 1);
        s.position.set((hs.x / 100 - 0.5) * w, (0.5 - hs.y / 100) * h, d / 2 + 0.015);
        s.userData.hotspot = hs.id; group.add(s); hotspots.push(s);
      });
    }
    content = group; holder.add(group);
    fitCamera(group);
    start();
  }

  // 点一下（没有拖动）= 敲一下展品或点热点
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', e => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 350;
    down = null;
    if (moved > 6 || !quick || !content) return;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hitHs = ray.intersectObjects(hotspots, false)[0];
    if (hitHs) { onHotspot?.(hitHs.object.userData.hotspot); return; }
    const hit = ray.intersectObject(content, true).find(h => !h.object.userData.isInk);
    if (hit) { wobble = 1; onTap?.(material); if (navigator.vibrate) navigator.vibrate(18); }
  });

  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) { visible = false; return; }
    visible = true;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  const clock = new THREE.Clock();
  function tick() {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    if (!visible) return;
    flip += (flipTarget - flip) * Math.min(1, dt * 6);
    wobble = Math.max(0, wobble - dt * 2.5);
    holder.rotation.y = flip + Math.sin(t * 30) * 0.03 * wobble;
    hotspots.forEach((s, i) => {
      const pulse = s.userData.pulse ? Math.max(0, s.userData.pulse -= dt) : 0;
      s.scale.setScalar(0.085 * (1 + Math.sin(t * 3 + i) * 0.06 + pulse * 0.8));
      s.visible = Math.cos(flip) > 0; // 翻到背面时热点藏起来
    });
    controls.update();
    renderer.render(scene, camera);
  }
  function start() { if (!running) { running = true; clock.getDelta(); tick(); } }

  return {
    show,
    flip() { flipTarget = flipTarget ? 0 : Math.PI; return flipTarget !== 0; },
    setZoom(z) {
      zoom = THREE.MathUtils.clamp(z, 0.5, 3);
      const dir = camera.position.clone().sub(controls.target).normalize();
      camera.position.copy(controls.target).addScaledVector(dir, baseDist / zoom);
      return zoom;
    },
    get zoom() { return zoom; },
    reset() { flipTarget = 0; if (content) fitCamera(content); },
    flashHotspot(id) { hotspots.forEach(s => { if (s.userData.hotspot === id) s.userData.pulse = 1.2; }); },
    pause() { running = false; },
    resume: start,
  };
}
