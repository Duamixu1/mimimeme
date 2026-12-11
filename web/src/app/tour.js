// 四馆寻猫的入口：桌上沙盘地图（src/tour/map.js）的画布、镜头和点选。
// 主流程只管 show / hide / focus，点楼后回调 onPick(roomId)。见 docs/四馆寻猫.md。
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

  const map = createTableMap({ rooms, quality: touch ? 'low' : 'high', modelBase: `${BASE}models/` });
  scene.add(map.group);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.45;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.minDistance = 0.6; controls.maxDistance = 2.6;

  // 首页左侧有面板：桌面宽屏时把沙盘往右挪一点，别被面板挡住
  const shift = new THREE.Vector3();
  function homeView() {
    const v = map.view;
    const wide = innerWidth > 900;
    shift.set(wide ? -0.22 : 0, 0, wide ? 0 : 0.18);
    camera.position.copy(v.position).add(shift);
    controls.target.copy(v.target).add(shift);
    controls.update();
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize(); homeView();

  // 悬停和点击（拖动超过 5 px 算转视角，不算点）
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null, busy = false, visible = true;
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
      try { return await map.focus(roomId, camera); }
      finally { busy = false; }
    },
    show() {
      visible = true; canvas.hidden = false;
      map.resume(); homeView();
      controls.enabled = true;
      resize();
    },
    hide() { visible = false; canvas.hidden = true; map.hover(null); },
    dispose() { renderer.setAnimationLoop(null); controls.dispose(); map.dispose(); renderer.dispose(); },
  };
}
