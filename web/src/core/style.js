// 共享画风工具：所有角色、场景、道具都从这里取材质和描边，保证四个时代的画风统一可控。
// 约定：单位米，Y 轴朝上，右手坐标系。
import * as THREE from 'three';

export const INK = '#1d1a17';

// 卡通材质：3 阶明暗，适合浮世绘、民画、拼布这类平涂画风
let _ramp = null;
function toonRamp() {
  if (_ramp) return _ramp;
  const data = new Uint8Array([90, 170, 255]);
  _ramp = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  _ramp.minFilter = _ramp.magFilter = THREE.NearestFilter;
  _ramp.needsUpdate = true;
  return _ramp;
}
export function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonRamp(), ...opts });
}

// 金属/石材这类需要高光的材质（埃及青铜、金饰）
export function metal(color, { roughness = 0.35, metalness = 0.9, ...rest } = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...rest });
}

// 墨线描边（反向外壳法）：给网格加一圈黑色轮廓，像木版画的墨线。
// thickness 单位是米；返回加进去的描边网格，方便统一开关。
const _outlineMats = new Map();
function outlineMaterial(color, thickness) {
  const key = color + '|' + thickness;
  if (_outlineMats.has(key)) return _outlineMats.get(key);
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uThickness: { value: thickness } },
    vertexShader: `
      uniform float uThickness;
      #include <common>
      #include <skinning_pars_vertex>
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        transformed += normalize(objectNormal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
      }`,
    fragmentShader: `uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.BackSide,
  });
  _outlineMats.set(key, m);
  return m;
}
export function addInkOutline(mesh, { thickness = 0.006, color = INK } = {}) {
  const isSkinned = mesh.isSkinnedMesh;
  const o = isSkinned
    ? new THREE.SkinnedMesh(mesh.geometry, outlineMaterial(color, thickness))
    : new THREE.Mesh(mesh.geometry, outlineMaterial(color, thickness));
  if (isSkinned) o.bind(mesh.skeleton, mesh.bindMatrix);
  o.name = (mesh.name || 'mesh') + ':ink';
  o.userData.isInk = true;
  o.renderOrder = mesh.renderOrder - 1;
  mesh.add(o);
  return o;
}
// 给一个 Object3D 下所有网格加描边（跳过已标记 userData.noInk 的）
export function inkAll(root, opts) {
  const meshes = [];
  root.traverse(o => { if (o.isMesh && !o.userData.isInk && !o.userData.noInk) meshes.push(o); });
  meshes.forEach(m => addInkOutline(m, opts));
}

// 竖向渐变（浮世绘的「ぼかし」天空、黄昏）：stops = [[0,'#1c2d50'],[1,'#ecb47c']]，0 在顶部
export function gradientTexture(stops, { width = 4, height = 256 } = {}) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, height);
  stops.forEach(([o, col]) => grd.addColorStop(o, col));
  g.fillStyle = grd; g.fillRect(0, 0, width, height);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 渐变天空球：返回一个大球网格，放进场景即可
export function skyDome(stops, radius = 80) {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const mat = new THREE.MeshBasicMaterial({ map: gradientTexture(stops), side: THREE.BackSide, depthWrite: false, fog: false });
  const m = new THREE.Mesh(geo, mat);
  m.userData.noInk = true;
  m.renderOrder = -10;
  return m;
}

// 纸纹/绢纹噪点贴图，叠在平涂色上显得像印在纸上
export function paperTexture({ base = '#efe6d2', grain = 18, size = 256, fibers = true } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, size, size);
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * grain;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  if (fibers) {
    g.strokeStyle = 'rgba(120,100,70,0.08)';
    for (let i = 0; i < 60; i++) {
      g.beginPath();
      const x = Math.random() * size, y = Math.random() * size;
      g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 8);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 释放一个子树里的几何体和材质
export function disposeTree(root) {
  root.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach(m => { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); });
  });
}
