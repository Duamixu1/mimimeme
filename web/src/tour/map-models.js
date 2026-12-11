// 把 Tripo 生成的 GLB 换进沙盘小楼的槽位（map.tokyo / map.seoul / map.london / map.newyork）。
// 做法：缩放进原程序化模型的包围盒（底面贴地、水平居中），把变换烘进几何体。
// 材质用不受光的 MeshBasic + 原贴图：Tripo 贴图里已经烘了明暗，再打光会发灰；toon 三阶明暗和墨线外壳会压糊、画出杂线。
// 贴图分两档：俯视时用缩小版（省显存），悬停或推镜头的那一栋换成原图（4096²），同一时间只有一栋是原图。
// 加载失败就保留程序化模型。
import * as THREE from 'three';
import { disposeTree } from '../core/style.js';
import { MAP_INK, addSmoothInk } from './map-buildings.js';

// 门洞在模型宽度上的位置（0 = 左端，1 = 右端），从正视图量的；门的前后位置和底板高度加载时用射线测
export const ENTRANCE_FX = { tokyo: 0.447, seoul: 0.43, london: 0.5, newyork: 0.5 };

// 个别模型朝向不对时在这里补（弧度，绕 Y）
export const MODEL_YAW = { tokyo: -Math.PI / 2, seoul: -Math.PI / 2, london: -Math.PI / 2, newyork: -Math.PI / 2 };

// GLB 在不在：Vite 对不存在的路径会回 index.html，所以还要看 content-type
export async function hasModel(url) {
  try {
    const r = await fetch(url, { method: 'HEAD' });
    return r.ok && !/text\/html/.test(r.headers.get('content-type') || '');
  } catch { return false; }
}

let _loader = null;
async function loader() {
  if (_loader) return _loader;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  _loader = new GLTFLoader();
  return _loader;
}

export async function loadMuseumModel(url, fitBox, { yaw = 0, ink = false, maxTex = 1024, focusTex = 4096 } = {}) {
  const gltf = await (await loader()).loadAsync(url);
  const root = gltf.scene;
  root.rotation.y = yaw;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const want = fitBox.getSize(new THREE.Vector3());
  const s = Math.min(want.x / size.x, want.z / size.z);
  const fit = new THREE.Matrix4()
    .makeTranslation((fitBox.min.x + fitBox.max.x) / 2, fitBox.min.y, (fitBox.min.z + fitBox.max.z) / 2)
    .multiply(new THREE.Matrix4().makeScale(s, s, s))
    .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));

  const group = new THREE.Group();
  const materials = [];
  const levels = [];
  const m4 = new THREE.Matrix4();
  root.traverse(o => {
    if (!o.isMesh) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(m4.multiplyMatrices(fit, o.matrixWorld));
    const src = Array.isArray(o.material) ? o.material[0] : o.material;
    let low = null, full = null;
    if (src.map) {
      full = shrink(src.map, focusTex, false);
      low = shrink(full, maxTex, false);
      full.anisotropy = 8;
    }
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', map: low });
    if (!src.map && src.color) mat.color.copy(src.color);
    if (low) levels.push({ mat, low, full });
    materials.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = o.name || 'tripo';
    if (ink) addSmoothInk(mesh, MAP_INK);
    group.add(mesh);
  });
  // 原始 glTF 的几何和材质用完就丢（贴图保留给新材质）
  root.traverse(o => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
  });
  let detail = false;
  return {
    group, materials, triangles: countTris(group),
    // 原图只在需要时上传 GPU；退回缩小版时释放原图的显存（图像还在，下次再上传）
    setDetail(on) {
      if (on === detail) return;
      detail = on;
      for (const l of levels) {
        l.mat.map = on ? l.full : l.low;
        if (!on) l.full.dispose();
      }
    },
    disposeTextures() { for (const l of levels) { l.full.dispose(); l.low.dispose(); } },
  };
}

// 缩小贴图：Tripo 给的是 4096²，俯视时一栋楼只有 0.2 m，用不着
function shrink(tex, max, disposeSrc = true) {
  const img = tex.image;
  const w = img?.width || 0, h = img?.height || 0;
  let out = tex;
  if (w > max || h > max) {
    const k = max / Math.max(w, h);
    const c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    out = new THREE.CanvasTexture(c);
    out.flipY = tex.flipY;
    out.wrapS = tex.wrapS; out.wrapT = tex.wrapT;
    out.anisotropy = 4;
    if (disposeSrc) tex.dispose();
  }
  out.colorSpace = THREE.SRGBColorSpace;
  return out;
}

function countTris(g) {
  let n = 0;
  g.traverse(o => { if (o.isMesh && !o.userData.isInk) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return Math.round(n);
}

// 换掉一栋楼的程序化模型（b 是 map.buildings 的一项）
export function swapModel(b, loaded) {
  const old = b.model;
  b.object.add(loaded.group);
  loaded.group.name = 'museum:' + b.city + ':tripo';
  b.object.remove(old);
  old.traverse(o => { if (o.userData.isInk) o.material = null; });
  disposeTree(old);
  b.model = loaded.group;
  // 标签和点选盒子跟着新模型的高度走
  const box = new THREE.Box3();
  loaded.group.traverse(o => { if (o.isMesh && !o.userData.isInk) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
  if (b.label) b.label.position.y = box.max.y + 0.006;
  measureEntrance(b, box);
  if (b.proxy) {
    const h = box.max.y + 0.07;
    b.proxy.scale.y = h / b.proxy.geometry.parameters.height;
    b.proxy.position.y = h / 2;
  }
  b.materials = loaded.materials;
  b.setDetail = loaded.setDetail;
  b.disposeTextures = loaded.disposeTextures;
  b.source = 'tripo';
}

// 用射线在新模型上找门：在门洞左右各取几条水平射线，取最靠前的立面；再往下打射线测底板顶面高度（猫坐的高度）
const _ray = new THREE.Raycaster();
function measureEntrance(b, box) {
  const meshes = [];
  b.model.traverse(o => { if (o.isMesh && !o.userData.isInk) meshes.push(o); });
  b.object.updateWorldMatrix(true, true);
  const w = box.max.x - box.min.x, h = box.max.y - box.min.y;
  const fx = ENTRANCE_FX[b.city] ?? 0.5;
  const x = box.min.x + fx * w;
  const toW = (v) => b.object.localToWorld(v);
  const toL = (v) => b.object.worldToLocal(v);
  const dirZ = new THREE.Vector3(0, 0, -1).transformDirection(b.object.matrixWorld);
  let front = -Infinity;
  for (const dx of [-0.15, 0, 0.15]) {
    _ray.set(toW(new THREE.Vector3(x + dx * w, box.min.y + 0.4 * h, box.max.z + 0.1)), dirZ);
    const hit = _ray.intersectObjects(meshes, false)[0];
    if (hit) front = Math.max(front, toL(hit.point.clone()).z);
  }
  if (!isFinite(front)) front = b.entrance.z;
  b.entrance = new THREE.Vector3(x, box.min.y + 0.2 * h, front);
  b.plateY = (px, pz) => {
    const down = new THREE.Vector3(0, -1, 0).transformDirection(b.object.matrixWorld);
    _ray.set(toW(new THREE.Vector3(px, box.min.y + 0.03, pz)), down);
    const hit = _ray.intersectObjects(meshes, false)[0];
    return hit ? Math.max(0, toL(hit.point.clone()).y) : 0;
  };
}
