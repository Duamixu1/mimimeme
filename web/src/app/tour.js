// 跟着咪去看展的入口：桌上沙盘地图（src/tour/map.js）的画布、镜头和点选。
// 主流程只管 show / hide / focus，点楼后回调 onPick(roomId)。见 docs/跟着咪去看展·网页导览.md。
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const BASE = import.meta.env.BASE_URL;
export const ROOM_IDS = ['tokyo-stair', 'seoul-path', 'london-room4', 'ny-engelhard'];

/** 读四间房的 room.json；缺的跳过。 */
export async function loadRooms() {
  const list = await Promise.all(ROOM_IDS.map(id =>
    fetch(`${BASE}tour/rooms/${id}/room.json`).then(r => (r.ok ? r.json() : null)).catch(() => null)));
  return list.filter(Boolean);
}

export async function createTour({ canvas, rooms, onPick, onHover }) {
  const { createTableMap } = await import('../tour/map.js');
  const touch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1b1812');
  scene.fog = new THREE.Fog('#1b1812', 3.2, 7);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.01, 50);

  // 桌面：深色木纹桌，沙盘摆在上面
  const desk = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.04, 64), new THREE.MeshLambertMaterial({ color: '#5a4430' }));
  desk.position.y = -0.02;
  scene.add(desk);

  const map = createTableMap({ rooms, quality: touch ? 'low' : 'high', modelBase: `${BASE}models/`, paperBase: `${BASE}tour/map-models/paper.png` });
  scene.add(map.group);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.45;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.minDistance = 0.6; controls.maxDistance = 2.6;

  // 在地图可见区域内取景，窄屏时给下方的作品列表留出位置。
  function homeView() {
    const v = map.view;
    const w = innerWidth, h = innerHeight;
    const wide = w > 900;
    const aside = wide ? 440 : 0;
    const top = wide ? 0 : (w <= 560 ? 82 : 46);
    const availableH = wide ? h : h * .44 - top;
    const size = Math.max(1, Math.min((w - aside) * .96, availableH * 1.23));
    const scale = Math.max(1, h * 1.08 / size);
    controls.maxDistance = Math.max(2.6, scale * 1.8);
    camera.position.copy(v.position).sub(v.target).multiplyScalar(scale).add(v.target);
    controls.target.copy(v.target);
    camera.setViewOffset(w, h, -aside / 2, (h - availableH) / 2 - top, w, h);
    controls.update();
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (!busy && visible) homeView();
    else camera.updateProjectionMatrix();
  }

  // 悬停和点击（拖动超过 5 px 算转视角，不算点）
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null, busy = false, visible = true;
  addEventListener('resize', resize); resize();
  const setPtr = e => {
    const r = canvas.getBoundingClientRect();
    ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
  };
  canvas.addEventListener('pointermove', e => {
    if (busy || e.pointerType !== 'mouse') return;
    setPtr(e);
    const id = map.pick(ray);
    canvas.style.cursor = id ? 'pointer' : '';
    onHover?.(id);
  });
  canvas.addEventListener('pointerleave', () => { if (!busy) { map.hover(null); onHover?.(null); } });
  canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!down || busy) return;
    const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5;
    down = null;
    if (moved) return;
    setPtr(e);
    const id = map.pick(ray);
    if (id) onPick?.(id);
  });

  const clock = new THREE.Clock();
  let t = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!visible) return;
    t += dt;
    if (!busy) controls.update();
    map.update(dt, t, camera);
    renderer.render(scene, camera);
  });

  return {
    map,
    get busy() { return busy; },
    /** 悬停某栋楼（首页列表悬停时用），猫会走过去 */
    hover(id) { if (!busy) map.hover(id); },
    /** 镜头推到这栋楼的大门。被打断时返回 false。 */
    async focus(roomId) {
      if (busy) return false;
      busy = true; controls.enabled = false; canvas.style.cursor = '';
      const view = camera.view;
      if (view?.enabled) {
        const { offsetX, offsetY, fullWidth: w, fullHeight: h } = view;
        const start = performance.now();
        await new Promise(resolve => {
          function center(now) {
            const k = Math.max(0, 1 - (now - start) / 340);
            camera.setViewOffset(w,h,offsetX*k*k,offsetY*k*k,w,h);
            if (k > 0) requestAnimationFrame(center);
            else { camera.clearViewOffset(); resolve(); }
          }
          requestAnimationFrame(center);
        });
      }
      try { return await map.focus(roomId, camera); }
      finally { busy = false; }
    },
    show() {
      visible = true; canvas.hidden = false;
      map.resume();
      controls.enabled = true;
      resize();
    },
    hide() { visible = false; canvas.hidden = true; map.hover(null); },
    dispose() { renderer.setAnimationLoop(null); controls.dispose(); map.dispose(); renderer.dispose(); },
  };
}
