// 五种画风 + 青铜猫像：体型参数、配色、材质、描边、眼睛。
import * as THREE from 'three';
import { toon, metal, INK } from '../core/style.js';
import { paintAtlas, envTexture, eyeTexture, hex } from './paint.js';

export const CAT_STYLES = ['ukiyo-white', 'bastet-bronze', 'joseon-tabby', 'quilt-red', 'quilt-green'];

// 资产槽位：以后用 Tripo 生成的 GLB 按 id 替换
export const SLOTS = {
  'cat.ukiyo-white': { kind: 'cat', style: 'ukiyo-white', exhibit: 'edo-white-cat', label: '江户 · 窗边的白猫（歌川广重 1857）' },
  'cat.bastet-bronze': { kind: 'cat', style: 'bastet-bronze', exhibit: 'egypt-bastet', label: '埃及 · 芭丝特化身的青铜色活猫' },
  'cat.joseon-tabby': { kind: 'cat', style: 'joseon-tabby', exhibit: 'joseon-cat-sparrows', label: '朝鲜 · 卞相璧《猫雀图》的黄虎斑猫' },
  'cat.quilt-red': { kind: 'cat', style: 'quilt-red', exhibit: 'america-cat-quilt', label: '美国 · 贴布被上的红布猫' },
  'cat.quilt-green': { kind: 'cat', style: 'quilt-green', exhibit: 'america-cat-quilt', label: '美国 · 贴布被上的绿布猫' },
  'statue.gayer-anderson': { kind: 'statue', statue: 'gayer-anderson', exhibit: 'egypt-bastet', label: '盖尔-安德森猫 · 青铜坐像（大英博物馆 EA 64391）' },
};

// 柔和的多阶明暗（朝鲜绢本设色、布猫用）
const _ramps = new Map();
function softRamp(levels = [150, 185, 215, 240, 255]) {
  const key = levels.join(',');
  if (_ramps.has(key)) return _ramps.get(key);
  const r = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  r.minFilter = r.magFilter = THREE.NearestFilter;
  r.needsUpdate = true;
  r.userData.shared = true;
  _ramps.set(key, r);
  return r;
}

const STYLE_DEFS = {
  'ukiyo-white': {
    props: { girth: 1.04, head: 1.03, cheeks: 1.15, tail: 0.95 },
    paint: { painter: 'ukiyo-white', base: hex('#f4f0e4'), nose: hex('#dc9d96'), line: hex('#5a4c46'), inner: hex('#e2c2bc'), toe: hex('#b8b0a2') },
    material: (map) => toon('#ffffff', { map }),
    ink: { thickness: 0.0026, color: INK },
    eye: { kind: 'slit', colors: { hi: '#f2e7a0', iris: '#d6b440', rim: '#9a7a22', line: '#1d1a17', pupil: '#14110f', pupilW: 0.08 } },
    eyeMat: 'basic',
    closedEye: INK,
    whisker: { color: '#3b3330', opacity: 0.55 },
  },
  'joseon-tabby': {
    props: { girth: 0.98, cheeks: 1.05, muzzle: 1.0, tail: 1.05 },
    paint: { painter: 'joseon-tabby', base: hex('#d8bc8c'), stripe: hex('#94765a'), cream: hex('#f1e8d4'), nose: hex('#b97c66'), line: hex('#4e3c2c'), inner: hex('#e3c3a6'), tuft: hex('#f1e4c8'), toe: hex('#8a6a4c') },
    material: (map) => toon('#ffffff', { map, gradientMap: softRamp() }),
    ink: { thickness: 0.0014, color: '#5a4532' },
    eye: { kind: 'slit', colors: { hi: '#f1eba8', iris: '#c8bd5a', rim: '#8a7e2c', line: '#3b2e22', pupil: '#1d1712', pupilW: 0.07 } },
    eyeMat: 'basic',
    closedEye: '#4a3a2a',
    whisker: { color: '#5a4836', opacity: 0.5 },
  },
  'bastet-bronze': {
    props: { leg: 1.1, legT: 0.88, body: 1.02, girth: 0.88, neck: 1.12, neckT: 0.95, head: 0.96, headW: 0.9, headLong: 1.08, muzzle: 1.25, cheeks: 0.7, ear: 1.3, earTall: 1.06, earSpread: 0.95, tail: 1.1, tailT: 0.85, waist: 0.92 },
    paint: { painter: 'bastet-bronze', base: hex('#8c6838'), dark: hex('#5a4024'), light: hex('#c09858'), line: hex('#1e140a'), inner: hex('#3e2c1a') },
    material: (map) => metal('#ffffff', { map, roughness: 0.34, metalness: 0.62, envMap: envTexture(), envMapIntensity: 1.6 }),
    ink: { thickness: 0.0013, color: '#1a120a' },
    eye: { kind: 'slit', colors: { hi: '#fff2a0', iris: '#d9b82e', rim: '#7a5a10', line: '#120d08', pupil: '#0e0a06', pupilW: 0.07 } },
    eyeMat: 'basic',
    closedEye: '#120d08',
    gold: true,
  },
  'quilt-red': {
    props: { flatX: 0.8, girth: 1.14, leg: 0.9, legT: 1.35, head: 1.15, cheeks: 1.3, muzzle: 0.6, ear: 1.05, earTall: 0.92, tail: 0.85, tailT: 1.4, paw: 1.12, neckT: 1.2, rump: 1.05 },
    paint: { painter: 'quilt', base: hex('#b8322f'), line: hex('#3a0f0d'), inner: hex('#d9564f'), stitch: '#f6f1e4' },
    atlasSize: 1024,
    material: (map) => toon('#ffffff', { map, gradientMap: softRamp([165, 200, 232, 255]) }),
    ink: { thickness: 0.0018, color: '#4a1210' },
    eye: { kind: 'button', colors: { hi: '#6a6a6a', iris: '#1b1b1b', rim: '#0d0d0d', stitch: '#f6f1e4' } },
    eyeMat: 'basic',
    closedEye: '#f6f1e4',
    whisker: { color: '#f6f1e4', opacity: 0.85 },
  },
  'quilt-green': {
    props: { flatX: 0.8, girth: 1.14, leg: 0.9, legT: 1.35, head: 1.15, cheeks: 1.3, muzzle: 0.6, ear: 1.05, earTall: 0.92, tail: 0.85, tailT: 1.4, paw: 1.12, neckT: 1.2, rump: 1.05 },
    paint: { painter: 'quilt', base: hex('#3f7a3a'), line: hex('#14260f'), inner: hex('#5c9a52'), stitch: '#f6f1e4' },
    atlasSize: 1024,
    material: (map) => toon('#ffffff', { map, gradientMap: softRamp([165, 200, 232, 255]) }),
    ink: { thickness: 0.0018, color: '#173016' },
    eye: { kind: 'button', colors: { hi: '#6a6a6a', iris: '#1b1b1b', rim: '#0d0d0d', stitch: '#f6f1e4' } },
    eyeMat: 'basic',
    closedEye: '#f6f1e4',
    whisker: { color: '#f6f1e4', opacity: 0.85 },
  },
  // 青铜猫像
  'statue-bronze': {
    props: { leg: 1.2, legT: 0.86, body: 0.98, girth: 0.86, neck: 1.42, neckT: 1.08, head: 0.94, headW: 0.86, headLong: 1.12, muzzle: 1.35, cheeks: 0.5, ear: 1.15, earTall: 1.15, earSpread: 0.85, tail: 1.1, tailT: 0.9, chest: 1.05, waist: 0.95 },
    paint: { painter: 'statue-bronze', base: hex('#4f8a6c'), dark: hex('#27392f'), light: hex('#8cc0a0'), rust: hex('#86593e'), incise: hex('#b4dcc2'), inner: hex('#3a5a48') },
    material: (map) => metal('#ffffff', { map, roughness: 0.55, metalness: 0.4, envMap: envTexture(), envMapIntensity: 1.2 }),
    ink: null,
    eye: { kind: 'hollow', colors: { iris: '#0f1612', rim: '#22352b' } },
    eyeMat: 'standard',
  },
};

export function styleDef(style) {
  const d = STYLE_DEFS[style];
  if (!d) throw new Error('未知的猫画风: ' + style + '（可选：' + CAT_STYLES.join(', ') + '）');
  return d;
}

export function makeBodyMaterial(style, extraPaint = {}) {
  const d = styleDef(style);
  const map = paintAtlas(style, { ...d.paint, ...extraPaint }, d.atlasSize || 512);
  const m = d.material(map);
  m.name = 'cat-body:' + style;
  return m;
}

export function makeEyeMaterial(style) {
  const d = styleDef(style);
  const map = eyeTexture(d.eye.kind, d.eye.colors);
  if (d.eyeMat === 'standard') return metal('#ffffff', { map, roughness: 0.7, metalness: 0.2, envMap: envTexture(), envMapIntensity: 0.5 });
  return new THREE.MeshBasicMaterial({ map });
}

export function goldMaterial() {
  return metal('#e0b44c', { roughness: 0.22, metalness: 1.0, envMap: envTexture(), envMapIntensity: 1.4 });
}
export function silverMaterial(map) {
  return metal('#ffffff', { map, roughness: 0.32, metalness: 0.85, envMap: envTexture(), envMapIntensity: 1.2 });
}
