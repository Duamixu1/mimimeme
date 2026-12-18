// 跟着咪去看展。先找到向导，再顺着它的目光看一处作品细节。
import * as THREE from 'three';
import { createStage } from './stage.js';
import { createVolume } from './volume.js';
import { createVideo } from './video.js';
import { STEPS } from './pico.js';
import * as sfx from './audio.js';
import { askCat, chatStatus, speak, stopSpeaking, createListener } from '../chat/chat.js';
import { createTour, loadRooms } from './tour.js';

const BASE = import.meta.env.BASE_URL;
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const SEM_ZH = { HUMAN: '人', CHAIR: '椅子', SOFA: '沙发', TABLE: '桌子', PLANT: '植物', SCREEN: '屏幕', CAT: '猫', DOG: '狗', OBJECT: '物件', LAMP: '灯', WALL_ART: '墙上的画', FLOOR: '地面', BED: '床' };
const WORLD_AMB = { edo: 'edo', egypt: 'egypt', joseon: 'joseon', america: 'america' };
const SOUVENIRS = {
  edo: { release: '一支熊手发簪', enter: '鹫神社的一盏灯笼' },
  egypt: { release: '一枚金色安卡', enter: '供桌上的一朵莲花' },
  joseon: { release: '一根麻雀羽毛', enter: '老树的一片落叶' },
  america: { release: '一块红心贴布', enter: '一段绗缝线' },
};

// ---------- 模块（角色、场景、视觉由各自的角色负责，按需加载，缺了也不让整页崩） ----------
const catMod = import('../cat/index.js').catch(e => { console.warn('猫模块未就绪', e); return null; });
const arMod = import('../ar/index.js').catch(e => { console.warn('视觉模块未就绪', e); return null; });
const roomMod = import('../tour/room.js').catch(e => { console.warn('照片展厅未就绪', e); return null; });
const worldMods = {};
function loadWorld(name) {
  worldMods[name] ??= import(`../worlds/${name}.js`).catch(e => { console.warn('场景未就绪', name, e); return null; });
  return worldMods[name];
}
// 没有猫模块时的替身：一个会跳的小方块，保证流程能走
function fallbackCat(THREE) {
  return () => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.45), new THREE.MeshStandardMaterial({ color: '#f5f0e6' }));
    o.geometry.translate(0, 0.11, 0);
    const g = new THREE.Group(); g.add(o);
    return { object: g, setState() {}, update() {}, dispose() {} };
  };
}

// ---------- 状态 ----------
const S = {
  index: null, exhibits: {}, ex: null, step: 'home',
  reality: 'demo', demo: null, cam: null, det: null, rec: null, gaze: null,
  visited: new Set(), chatHistory: {}, souvenirs: {}, pointer: { x: innerWidth / 2, y: innerHeight / 2 }, touch: false,
  scanning: false, busy: false, dets: [], relRun: 0, releasing: false,
  rooms: [], roomOf: {}, roomCfg: {}, finding: false, unbindRoom: null,
};
let tour = null;

// ---------- 小工具 ----------
function toast(text, ms = 2600) { const t = $('#toast'); t.textContent = text; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => t.hidden = true, ms); }
function log(text) { const li = document.createElement('li'); li.textContent = text; $('#log').prepend(li); while ($('#log').children.length > 8) $('#log').lastChild.remove(); }
function setStep(step) {
  S.step = step; const s = STEPS[step] || STEPS.read;
  $('#space-chip').textContent = s.chip;
  $('#pc-title').textContent = s.title; $('#pc-space').textContent = s.space; $('#pc-wins').textContent = s.wins;
  $('#pc-sdk').textContent = s.sdk; $('#pc-web').textContent = s.web;
}
function flash(el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }

// ---------- 展品数据 ----------
async function loadIndex() {
  const r = await fetch(`${BASE}exhibits/index.json`);
  if (!r.ok) throw new Error('展览目录读取失败');
  return r.json();
}
async function loadExhibit(id) {
  if (S.exhibits[id]) return S.exhibits[id];
  const r = await fetch(`${BASE}exhibits/${id}/exhibit.json`);
  if (!r.ok) throw new Error('展品配置读取失败：' + id);
  const ex = await r.json();
  ex.id ??= id;
  ex.base = `${BASE}exhibits/${id}/`;
  ex.imageUrl = ex.base + (ex.image || 'art.jpg');
  ex.thumbUrl = ex.base + (ex.thumb || 'thumb.jpg');
  S.exhibits[id] = ex;
  return ex;
}

// ---------- 现实层 ----------
const video = $('#cam');
async function useDemoRoom(ex) {
  S.reality = 'demo';
  stage?.setDemoScale?.(true);
  video.hidden = true;
  // 这件展品有对应的真实展厅照片：用照片展厅（同一间房同一件展品就复用，保留找猫进度和视角）
  const roomId = ex && S.roomOf[ex.id];
  if (roomId && S.demo?.roomId === roomId && S.demo.exhibitId === ex.id) {
    S.demo.canvas.hidden = false; $('#demo-room').hidden = true; return;
  }
  const tm = roomId ? await roomMod : null;
  if (tm?.createPhotoRoom) {
    try {
      const aspect = Math.max(0.75, Math.min(2.2, innerWidth / innerHeight));
      const room = await tm.createPhotoRoom(S.roomCfg[roomId], ex, { width: 1280, height: Math.round(1280 / aspect), baseUrl: `${BASE}tour/rooms/${roomId}/` });
      swapDemo(room);
      return;
    } catch (e) { console.warn('照片展厅创建失败，退回演示展厅', e); }
  }
  const ar = await arMod;
  if (ar?.createDemoRoom && ex) {
    try {
      const room = await ar.createDemoRoom(ex);
      if (room?.canvas) { swapDemo(room); return; }
    } catch (e) { console.warn('演示展厅创建失败', e); }
  }
  swapDemo(null); $('#demo-room').hidden = false; drawPlainRoom(ex);
}
function swapDemo(room) {
  const holder = $('#reality');
  holder.querySelectorAll('canvas.ar-demo').forEach(c => { if (c !== room?.canvas) c.remove(); });
  if (S.demo && S.demo !== room) S.demo.dispose?.();
  S.demo = room;
  if (room?.canvas) { room.canvas.classList.add('ar-demo'); room.canvas.hidden = false; holder.appendChild(room.canvas); $('#demo-room').hidden = true; }
}
// 视觉模块缺席时的最简展厅：一面墙挂着展品
function drawPlainRoom(ex) {
  const c = $('#demo-room'); c.width = innerWidth; c.height = innerHeight;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, c.height); grd.addColorStop(0, '#4b5058'); grd.addColorStop(0.72, '#3a3e45'); grd.addColorStop(0.72, '#26282c'); grd.addColorStop(1, '#1b1d20');
  g.fillStyle = grd; g.fillRect(0, 0, c.width, c.height);
  if (!ex) return;
  const img = new Image(); img.src = ex.thumbUrl;
  img.onload = () => {
    const b = artBoxPx(); const ar = img.width / img.height; let w = b.w, h = w / ar; if (h > b.h) { h = b.h; w = h * ar; }
    g.fillStyle = '#2a2420'; g.fillRect(b.x + (b.w - w) / 2 - 10, b.y + (b.h - h) / 2 - 10, w + 20, h + 20);
    g.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  };
}
function artBoxPx() { const b = currentArtBox(); return { x: b.x * innerWidth, y: b.y * innerHeight, w: b.w * innerWidth, h: b.h * innerHeight }; }
function currentArtBox() {
  if (S.reality === 'demo' && S.demo?.artBox) return toScreen(S.demo.artBox);
  return { x: 0.34, y: 0.16, w: 0.32, h: 0.4 }; // 摄像头模式：请观众把展品放在画面中间
}
// 现实层用 object-fit: cover 铺满屏幕；检测框是相对原始画面归一化的，要换算成屏幕上的位置
function srcSize() {
  if (S.reality === 'camera') return [video.videoWidth || 1280, video.videoHeight || 720];
  const c = S.demo?.canvas; return c ? [c.width, c.height] : [innerWidth, innerHeight];
}
function toScreen(b) {
  const [sw, sh] = srcSize(), W = innerWidth, H = innerHeight;
  const s = Math.max(W / sw, H / sh), ox = (W - sw * s) / 2, oy = (H - sh * s) / 2;
  return { x: (b.x * sw * s + ox) / W, y: (b.y * sh * s + oy) / H, w: b.w * sw * s / W, h: b.h * sh * s / H };
}

async function useCamera() {
  const ar = await arMod;
  if (!ar?.startCamera) { toast('视觉模块还没准备好'); return false; }
  try {
    await ar.startCamera(video, { facingMode: 'environment' });
    video.hidden = false; $('#demo-room').hidden = true;
    $('#reality').querySelectorAll('canvas.ar-demo').forEach(c => c.hidden = true);
    S.reality = 'camera';
    stage?.setDemoScale?.(false);
    $('#reality-btn').textContent = '换成演示展厅'; $('#reality-btn').setAttribute('aria-pressed', 'true');
    return true;
  } catch (e) {
    toast(e.message || '摄像头打不开，先用演示展厅');
    return false;
  }
}
async function toggleReality() {
  if (S.reality === 'camera') {
    (await arMod)?.stopCamera?.(video);
    $('#reality-btn').textContent = '打开摄像头'; $('#reality-btn').setAttribute('aria-pressed', 'false');
    $('#reality').querySelectorAll('canvas.ar-demo').forEach(c => c.hidden = false);
    await useDemoRoom(S.ex);
  } else {
    await useCamera();
  }
}
function realitySource() { return S.reality === 'camera' ? video : (S.demo?.canvas || $('#demo-room')); }

// ---------- 首页 ----------
async function renderHome() {
  S.index = await loadIndex();
  if (S.index.exhibition) {
    document.title = S.index.exhibition;
    $('#home h1').textContent = S.index.exhibition;
  }
  if (S.index.subtitle) $('#home-sub').textContent = S.index.subtitle;
  const order = S.index.order || (S.index.cards || []).map(c => c.id);
  const cards = $('#cards'); cards.innerHTML = '';
  const tabs = $('#exhibit-tabs'); tabs.innerHTML = '';
  for (const id of order) {
    const c = (S.index.cards || []).find(x => x.id === id) || { id };
    const b = document.createElement('button');
    b.className = 'card'; b.type = 'button'; b.dataset.id = id;
    const thumb = `${BASE}exhibits/${id}/${(c.thumb || 'thumb.jpg').replace(/^.*\//, '')}`;
    b.innerHTML = `<div class="art" style="background-image:url('${thumb}')"></div><div class="meta"><span class="culture"></span><span class="t"></span><span class="m"></span></div>`;
    b.querySelector('.culture').textContent = [c.culture, c.year].filter(Boolean).join(' · ');
    b.querySelector('.t').textContent = c.title || id;
    const rc = S.roomCfg[S.roomOf[id]];
    b.querySelector('.m').textContent = [c.museum, rc?.title].filter(Boolean).join(' · ');
    b.addEventListener('click', () => (tour && S.roomOf[id] ? pickRoom(S.roomOf[id]) : openExhibit(id)));
    b.addEventListener('pointerenter', () => tour?.hover(S.roomOf[id] || null));
    b.addEventListener('pointerleave', () => tour?.hover(null));
    cards.appendChild(b);
    const tb = document.createElement('button'); tb.type = 'button'; tb.dataset.id = id;
    tb.textContent = c.short || (c.culture || '').split(' · ')[0] || c.title || id;
    tb.addEventListener('click', () => openExhibit(id));
    tabs.appendChild(tb);
  }
}
function goHome() {
  if (S.busy || tour?.busy) return;
  chatAbort?.abort();
  stopScan(); exitStage(true); endFind(); closeWin('video'); closeWin('chat');
  $('#pico').hidden = true; $('#pico-btn').setAttribute('aria-expanded', 'false');
  tour?.show(); $('#home').classList.remove('leaving');
  $('#home').hidden = false; $('#hud').hidden = true; $('#reality').classList.add('dim');
  $$('#exhibit-tabs button').forEach(b => b.removeAttribute('aria-current'));
  sfx.stopAmbience(); stopSpeaking();
  if (S.index && S.visited.size === S.index.order.length) {
    $('#invite').textContent = '四位向导都见过了。还有哪件作品，想和咪再看一眼？';
  }
  $('.home-inner').scrollTop = 0;
  setStep(tour ? 'map' : 'home');
}

// ---------- 用摄像头认出展品 ----------
let scanRaf = 0;
async function startScan() {
  if (S.scanning) { stopScan(); return; }
  const ok = S.reality === 'camera' || await useCamera();
  if (!ok) return;
  const ar = await arMod;
  $('#scan-btn').setAttribute('aria-pressed', 'true'); $('#scan-btn').textContent = '停止识别';
  $('#scan-hint').textContent = '正在加载识别模型…';
  $('#reality').classList.remove('dim'); $('#home').style.background = 'rgba(13,15,18,.55)';
  setStep('scan');
  try {
    if (!S.rec) {
      const list = await Promise.all((S.index.order || []).map(loadExhibit));
      S.rec = await ar.createExhibitRecognizer(list.map(e => ({ id: e.id, imageUrl: e.imageUrl })));
    }
  } catch (e) { toast('识别模型加载失败：' + e.message); stopScan(); return; }
  S.scanning = true;
  $('#scan-hint').textContent = '把展品放在画面中间，停一两秒';
  let lastT = 0;
  const loop = async now => {
    if (!S.scanning) return;
    scanRaf = requestAnimationFrame(loop);
    if (now - lastT < 250 || video.readyState < 2) return;
    lastT = now;
    const r = await S.rec.recognize(video, now);
    $$('.card').forEach(c => c.classList.toggle('found', r?.id === c.dataset.id));
    if (r?.id) {
      sfx.chime(); log(`摄像头认出了《${S.exhibits[r.id]?.title || r.id}》（相似度 ${r.score?.toFixed?.(2) ?? '—'}）`);
      stopScan(); setTimeout(() => openExhibit(r.id, { fromScan: true }), 500);
    }
  };
  scanRaf = requestAnimationFrame(loop);
}
function stopScan() {
  S.scanning = false; cancelAnimationFrame(scanRaf);
  $('#scan-btn').setAttribute('aria-pressed', 'false'); $('#scan-btn').textContent = '用摄像头识别作品';
  $('#scan-hint').textContent = $('#scan-btn').hidden ? '这里用的是演示展厅。' : '也可对准原作、印刷品或屏幕上的图片。';
  $('#home').style.background = '';
}

// ---------- 打开一件展品 ----------
let stage, volume, vid;
async function openExhibit(id, { fromScan = false, find = false } = {}) {
  sfx.unlockAudio();
  if (S.busy) return;
  S.busy = true;
  try {
    stopScan(); await exitStage(true); endFind();
    const ex = await loadExhibit(id);
    S.ex = ex;
    if (S.reality !== 'camera') await useDemoRoom(ex);
    tour?.hide(); $('#home').classList.remove('leaving');
    const finding = find && S.reality !== 'camera' && !!S.demo?.startFind && !S.demo.found;
    $('#home').hidden = true; $('#hud').hidden = finding; $('#reality').classList.remove('dim');
    $$('#exhibit-tabs button').forEach(b => b.toggleAttribute('aria-current', b.dataset.id === id));
    $$('#exhibit-tabs button').forEach(b => { if (b.dataset.id === id) b.setAttribute('aria-current', 'true'); });
    $('#pico').hidden = true; $('#pico-btn').setAttribute('aria-expanded','false');
    $('#win-label').classList.remove('collapsed');
    $('#hud').scrollTop = 0; $('#win-label .win-body').scrollTop = 0;
    renderLabel(ex);
    const [cm, wm] = await Promise.all([catMod, loadWorld(ex.world)]);
    stage.setExhibit(ex, { createCat: cm?.createCat || fallbackCat(THREE), worldModule: wm });
    await volume.show(ex, { createStatue: cm?.createStatue });
    vid.load(ex);
    setupChat(ex);
    closeWin('chat'); closeWin('video');
    setStep('read');
    if (fromScan) toast(`认出来了：《${ex.title}》`);
    if (finding) startFind(ex); else { centerArt(); markVisit(ex); }
  } catch (e) {
    console.error(e); toast(e.message || '打开失败');
  } finally { S.busy = false; }
}

// ---------- 展厅寻咪：沙盘 → 展厅 → 找猫 ----------
async function pickRoom(roomId) {
  if (S.busy || tour?.busy) return;
  sfx.unlockAudio();
  const cfg = S.roomCfg[roomId]; if (!cfg) return;
  $('#home').classList.add('leaving');
  log(`沙盘：点了${cfg.museum}，镜头推到大门`);
  sfx.whoosh();
  await tour.focus(roomId);
  await openExhibit(cfg.exhibit, { find: true });
}
function startFind(ex) {
  const room = S.demo, cfg = room.config || {};
  S.finding = true;
  document.body.classList.add('finding');
  $('#find').hidden = false; $('#find').classList.remove('done');
  $('#find-where').textContent = '展厅取景 · ' + [cfg.museum, cfg.title].filter(Boolean).join(' · ');
  $('#find-title').textContent = '听，咪在这儿！';
  $('#find-hint').textContent = S.touch ? '左右拖动画面，跟着爪印找咪。找到它，点一下作品。' : '左右拖动或按方向键，循着猫叫和爪印找到作品，点一下。';
  setStep('find');
  S.unbindRoom = room.bindPointer($('#stage'), { fit: 'cover' });
  room.startFind({
    onFound: ({ by }) => {
      log(`在${cfg.title || '展厅'}里${by === 'tap' ? '点到' : '看到'}了《${ex.title}》→ 打开展签窗和展品体`);
      $('#find').classList.add('done');
      $('#find-title').textContent = '找到' + (ex.cat?.name || '咪') + '了！';
      $('#find-hint').textContent = ex.cat?.found || '';
      sfx.meow({ pitch: 1.1 });
      setTimeout(() => { if (S.finding && S.ex === ex) finishFind(); }, 1300);
    },
  });
}
// 把作品转到画面中间，别被左边的展签窗和右边的展品体挡住
function centerArt() {
  const q = S.demo?.config?.art?.quad;
  if (S.reality !== 'camera' && q && S.demo.panToward) S.demo.panToward(q.reduce((u, p) => u + p[0], 0) / q.length);
}
function finishFind() {
  endFind(); centerArt(); markVisit(S.ex);
  $('#hud').hidden = false; flash($('#win-label'));
  setStep('read');
}
function endFind() {
  if (!S.finding) return;
  S.finding = false;
  S.unbindRoom?.(); S.unbindRoom = null;
  S.demo?.stopFind?.();
  document.body.classList.remove('finding');
  $('#find').hidden = true;
}

function cardFor(id) { return S.index?.cards?.find(c => c.id === id); }
function markVisit(ex) {
  S.visited.add(ex.id);
  // 第四次相遇后，给这一趟看展留一个结尾。
  const complete = S.index.order.every(id => S.visited.has(id));
  const nb = $('#next-life');
  if (complete) {
    nb.hidden = false;
    nb.querySelector('.eyebrow').textContent = '看展地图';
    nb.querySelector('b').textContent = '四位向导都见过了，回地图看看';
    nb.querySelector('small').textContent = '下次看展，记得看看画里的猫在看什么。';
    nb.onclick = goHome;
  }
}

// ---------- 展签窗 ----------
function renderLabel(ex) {
  const here = { question: ex.suggestedQuestions?.[0], spot: ex.cat?.guideSpot, culture: cardFor(ex.id)?.culture };
  $('#l-series').textContent = [ex.series || here?.culture, ex.cat?.name].filter(Boolean).join(' · ');
  $('#era-name').textContent = ex.chapters?.find(ch => ch.ready)?.title || '走进场景';
  const clue = $('#clue');
  clue.hidden = !here?.question || !here?.spot;
  clue.setAttribute('aria-expanded', 'false');
  $('#clue-guide').textContent = '咪带你看　·　点一下找线索';
  $('#clue-question').textContent = here?.question || '';
  clue.onclick = () => {
    if (clue.getAttribute('aria-expanded') === 'true') {
      $('#l-detail').hidden = true;
      clue.setAttribute('aria-expanded','false');
      return;
    }
    volume.flashHotspot(here.spot);
    showDetail(here.spot, '跟着咪看原作里的线索');
  };
  $('#l-title').textContent = ex.title;
  $('#l-meta').textContent = [ex.artist, ex.year, ex.medium, [ex.museum && ('馆藏于' + ex.museum), ex.accession].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  $('#l-sum').textContent = ex.summary || '';
  $('#l-sum').classList.add('clamp'); $('#l-more').textContent = '展开简介'; $('#l-more').setAttribute('aria-expanded', 'false');
  $('#l-detail').hidden = true;
  const rc = S.reality !== 'camera' && S.demo?.roomId ? S.demo.credit : null;
  $('#l-credit').textContent = [ex.credit ? `图片：${ex.credit}` : '', rc ? `展厅${rc.text}${rc.staged ? '；作品为示意陈列' : ''}` : ''].filter(Boolean).join('　');
  renderSouvenirs();
  // 从任意一站出发，优先介绍尚未遇见的向导。
  const order = S.index?.order || [];
  const i = order.indexOf(ex.id);
  const nextId = [...order.slice(i+1), ...order.slice(0,i)].find(id => !S.visited.has(id));
  const card = (S.index?.cards || []).find(c => c.id === nextId);
  const nb = $('#next-life');
  if (nextId && nextId !== ex.id && card) {
    nb.hidden = false;
    nb.querySelector('.eyebrow').textContent = '下一站 · 跟咪去看';
    nb.querySelector('b').textContent = card.title;
    nb.querySelector('small').textContent = [card.culture, card.museum].filter(Boolean).join(' · ');
    nb.onclick = () => {
      log('去找下一位向导');
      openExhibit(nextId, { find: true });
    };
  } else nb.hidden = true;
}
function showDetail(id, why) {
  const ex = S.ex; if (!ex) return;
  const h = (ex.hotspots || []).concat(ex.sceneOnly || []).find(x => x.id === id);
  if (!h) return;
  const d = $('#l-detail'); d.hidden = false; d.innerHTML = '';
  $('#clue').setAttribute('aria-expanded', String(S.ex.cat?.guideSpot === id));
  if (h.guideCrop) {
    // 放大问题指向的整个细节，例如同时保留《猫雀图》中两只猫的视线。
    const crop = document.createElement('canvas');
    crop.className = 'guide-crop';
    crop.setAttribute('role', 'img');
    crop.setAttribute('aria-label', h.guideAlt || h.title);
    const art = new Image();
    art.onload = () => {
      if (!crop.isConnected) return;
      const [x, y, w, height] = h.guideCrop;
      crop.width = Math.round(art.naturalWidth * w);
      crop.height = Math.round(art.naturalHeight * height);
      crop.getContext('2d').drawImage(art, -Math.round(art.naturalWidth * x), -Math.round(art.naturalHeight * y));
      crop.hidden = false;
      if (!d.hidden) d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    crop.hidden = true;
    d.appendChild(crop);
    art.src = ex.imageUrl;
  } else if (h.x != null && h.y != null) {
    const crop = document.createElement('div'); crop.className = 'crop';
    crop.style.backgroundImage = `url('${ex.imageUrl}')`;
    crop.style.backgroundSize = '320%';
    crop.style.backgroundPosition = `${h.x}% ${h.y}%`;
    d.appendChild(crop);
  }
  const t = document.createElement('h4'); t.textContent = h.title || id; d.appendChild(t);
  const p = document.createElement('p'); p.textContent = h.text || ''; d.appendChild(p);
  if (h.src) { const s = document.createElement('p'); s.className = 'src'; s.textContent = '出处：' + h.src; d.appendChild(s); }
  d.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  flash($('#win-label'));
  if (why) log(why);
}
function renderSouvenirs() {
  const list = S.souvenirs[S.ex?.id] || [];
  const el = $('#souv');
  if (!list.length) { el.innerHTML = '<em>去它的时代或邀咪来身边，稍等片刻，就能收下小纪念。</em>'; return; }
  el.innerHTML = ''; list.forEach(s => { const sp = document.createElement('span'); sp.textContent = s; el.appendChild(sp); });
}
function addSouvenir(name) {
  const arr = (S.souvenirs[S.ex.id] ||= []);
  if (!arr.includes(name)) { arr.push(name); renderSouvenirs(); log(`展签窗「看展纪念」多了：${name}`); }
}

// ---------- 对话窗 ----------
let chatAbort = null;
function setupChat(ex) {
  chatAbort?.abort();
  const logEl = $('#chat-log'); logEl.innerHTML = '';
  const hist = S.chatHistory[ex.id] ||= [];
  addMsg('cat', ex.cat?.greeting || '喵。你想知道什么？');
  hist.forEach(m => addMsg(m.role === 'user' ? 'user' : 'cat', m.content));
  const chips = $('#chat-chips'); chips.innerHTML = '';
  (ex.suggestedQuestions || []).forEach(q => { const b = document.createElement('button'); b.type = 'button'; b.textContent = q; b.onclick = () => ask(q); chips.appendChild(b); });
  chatStatus().then(st => {
    $('#chat-note').textContent = st.live ? `在线对话 · 咪根据作品资料回答` : '预设回答 · 试试上面的问题';
  });
}
function addMsg(who, text) {
  const d = document.createElement('div'); d.className = 'msg ' + who; d.textContent = text;
  $('#chat-log').appendChild(d); $('#chat-log').scrollTop = 1e6; return d;
}
async function ask(q) {
  q = q.trim(); if (!q || !S.ex) return;
  openWin('chat');
  chatAbort?.abort();
  chatAbort = new AbortController();
  const { signal } = chatAbort;
  const ex = S.ex, hist = S.chatHistory[ex.id] ||= [];
  addMsg('user', q);
  const m = addMsg('cat', ''); m.classList.add('pending');
  const scene = S.step === 'enter' ? `观众已经走进了「${ex.chapters?.[0]?.title || '展品的时代'}」场景` : S.step === 'release' ? '你已经从展品里出来了，正在观众身边的真实展厅里' : '观众站在展品前';
  try {
    const { text, source } = await askCat({ exhibit: ex, history: hist.slice(-8), question: q, scene, signal, onText: t => { if (signal.aborted) return; m.textContent = t; m.classList.remove('pending'); $('#chat-log').scrollTop = 1e6; } });
    if (signal.aborted || S.ex !== ex) return;
    m.textContent = text; m.classList.remove('pending');
    hist.push({ role: 'user', content: q }, { role: 'assistant', content: text });
    if ($('#tts-on').checked) speak(text);
    sfx.meow({ pitch: 1 + Math.random() * 0.2 });
    // 联动：回答里提到某个热点，展品体上的那个热点闪一下
    for (const h of ex.hotspots || []) {
      const keys = [h.title, ...(h.keywords || [])].filter(Boolean);
      if (keys.some(k => text.includes(k.replace(/^.*?的/, '')) || text.includes(k))) { volume.flashHotspot(h.id); log(`猫在对话里提到「${h.title}」→ 展品体上的热点闪了一下`); break; }
    }
    if (S.ex === ex && ex.cat?.guideSpot && q === ex.suggestedQuestions?.[0]) volume.flashHotspot(ex.cat.guideSpot);
    if (source === 'offline') $('#chat-note').textContent = '预设回答 · 试试上面的问题';
  } catch (e) { if (e.name !== 'AbortError') { m.textContent = '喵……我有点困，等会儿再聊。'; m.classList.remove('pending'); } }
}

// ---------- 窗口开关 ----------
function openWin(name) {
  const el = $('#win-' + name); el.hidden = false; flash(el);
  if (name === 'video') { vid.start(); setStep('video'); }
  if (name === 'chat') { setStep('ask'); setTimeout(() => $('#chat-input').focus({ preventScroll: true }), 50); }
  $$('.entry').forEach(b => b.classList.toggle('on', (b.dataset.go === 'ask' && !$('#win-chat').hidden) || (b.dataset.go === 'video' && !$('#win-video').hidden)));
}
function closeWin(name) {
  const el = $('#win-' + name); if (!el) return; el.hidden = true;
  if (name === 'video') vid?.stop();
  if (name === 'chat') stopSpeaking();
  $$('.entry').forEach(b => b.classList.toggle('on', (b.dataset.go === 'ask' && !$('#win-chat').hidden) || (b.dataset.go === 'video' && !$('#win-video').hidden)));
  if (S.step !== 'enter' && S.step !== 'release') setStep('read');
}

// ---------- 走进去 ----------
async function enterWorld() {
  const ex = S.ex; if (!ex || S.busy || stage.mode === 'enter') return;
  if (stage.mode === 'release') await stopRelease();
  try {
    toast('正在打开那个时代…', 1500);
    const world = await stage.enter(currentArtBox());
    document.body.classList.add('stage-on');
    closeWin('video'); closeWin('chat');
    $('#win-stage').hidden = false;
    $('#stage-title').textContent = '跟着咪 · 去它的时代';
    const ch = ex.chapters?.[0];
    $('#stage-chapters').innerHTML = '';
    (ex.chapters || []).filter(c => c.ready !== false).forEach((c, i) => {
      const row = document.createElement('div'); row.className = 'chap';
      row.innerHTML = `<div><b></b><small></small></div><span class="muted"></span>`;
      row.querySelector('b').textContent = c.title; row.querySelector('small').textContent = c.note || '';
      row.querySelector('span').textContent = i === 0 ? '此刻' : '';
      $('#stage-chapters').appendChild(row);
    });
    $('#emit-btn').hidden = true;
    $('#imm-range').value = 100; $('#imm-val').value = 100;
    $('#stage-hint').textContent = '拖动画面环顾，点亮起的标记，看看原作里的同一处细节。';
    setStep('enter');
    sfx.whoosh(); sfx.ambience(WORLD_AMB[ex.world]);
    log(`打开 Stage（Progressive），沉浸度 0 → 100：${ch?.title || ex.world}`);
    setTimeout(() => { if (stage.mode === 'enter' && S.ex === ex) addSouvenir(SOUVENIRS[ex.world]?.enter || `${ch?.title || '那个时代'}的一角`); }, 9000);
  } catch (e) { toast(e.message); }
}
async function exitStage(silent = false) {
  if (!stage) return;
  if (stage.mode === 'enter') { await stage.exitEnter(silent); sfx.stopAmbience(); }
  if (stage.mode === 'release') await stopRelease(silent);
  stage.setIdle();
  document.body.classList.remove('stage-on');
  $('#win-stage').hidden = true;
  $('#labels').innerHTML = '';
  $('#reticle').hidden = true;
  if (!silent) { setStep('read'); log('回到作品展签'); }
}

// ---------- 邀咪来身边 ----------
let relRaf = 0, detBusy = false;
async function startRelease() {
  const ex = S.ex; if (!ex || S.busy || stage.mode === 'release') return;
  if (stage.mode === 'enter') { await stage.exitEnter(); sfx.stopAmbience(); }
  document.body.classList.add('stage-on');
  closeWin('video');
  $('#win-stage').hidden = false;
  $('#stage-title').textContent = '跟着咪 · 一起逛展';
  $('#emit-btn').textContent = ({edo:'再看熊手发簪',joseon:'再看麻雀飞起',america:'再看贴布花',egypt:'再看金色安卡'})[ex.world] || '再看一次';
  $('#stage-chapters').innerHTML = '';
  $('#immersion').hidden = true; $('#emit-btn').hidden = false;
  $('#stage-hint').textContent = S.touch ? '把屏幕中心的准星对准身边的人、椅子、植物，停一秒，猫就跳过去。' : '把鼠标停在身边的人、椅子、植物上一秒，猫就跳过去。看回原作，它就回去。';
  setStep('release');
  const ar = await arMod;
  if (S.reality === 'camera' && ar?.createObjectDetector && !S.det) {
    try { toast('正在加载物体检测模型…', 1500); S.det = await ar.createObjectDetector(); } catch (e) { toast('检测模型加载失败，猫只在演示物体之间跳'); }
  }
  S.gaze = ar?.createGaze ? ar.createGaze({ dwellMs: 1000 }) : null;
  $('#reticle').hidden = false;
  sfx.whoosh(); setTimeout(() => sfx.meow(), 500);
  S.artArmed = false;
  const myRun = ++S.relRun;
  S.releasing = true;
  const ok = await stage.release(currentArtBox());
  S.releasing = false;
  // 跳出来的过程中被「回到现在」或换展品打断了：不再往下走
  if (!ok || myRun !== S.relRun || stage.mode !== 'release') return;
  if (ex.release?.line) stage.say(ex.release.line, 3800);
  log('打开 Stage（Mixed）：猫从展品里跳了出来');
  setTimeout(() => { if (stage.mode === 'release' && S.relRun === myRun && S.ex === ex) addSouvenir(SOUVENIRS[ex.world]?.release || '一样从展品里掉出来的小东西'); }, 6000);
  let last = 0;
  const loop = async now => {
    relRaf = requestAnimationFrame(loop);
    const dt = last ? (now - last) / 1000 : 0; last = now;
    await updateDetections(now);
    const boxes = S.dets;
    let p = S.touch ? { x: 0.5, y: 0.5 } : { x: S.pointer.x / innerWidth, y: S.pointer.y / innerHeight };
    // 鼠标停在窗口或顶栏上时不算视线
    if (!S.touch && document.elementFromPoint(S.pointer.x, S.pointer.y)?.closest('.win, #top, #pico')) p = { x: -1, y: -1 };
    const r = S.gaze ? S.gaze.update(p, boxes, dt) : null;
    drawBoxes(boxes, r?.hover);
    const ret = $('#reticle');
    ret.style.left = (p.x * innerWidth) + 'px'; ret.style.top = (p.y * innerHeight) + 'px';
    $('#reticle-prog').style.strokeDashoffset = String(106.8 * (1 - (r?.progress || 0)));
    // 视线先离开过原作，看回原作才让猫回去（刚放出来时鼠标常常还停在画上）
    if (r?.hover && !r.hover.isExhibit) S.artArmed = true;
    if (r?.dwell && stage.catOut) {
      const d = r.dwell;
      if (d.semantic === 'WALL_ART' && d.isExhibit) {
        if (!S.artArmed) return;
        S.artArmed = false;
        log('视线回到原作 → 猫回到画里');
        await stage.recall();
        stage.say('');
        setTimeout(() => { if (stage.mode === 'release') stage.release(currentArtBox()).then(() => log('它又出来了')); }, 2500);
        return;
      }
      if (d.semantic === 'FLOOR') { d.gazeX = p.x; d.gazeY = p.y; }
      sfx.meow({ pitch: 0.95 + Math.random() * 0.25 });
      const beh = await stage.catTo(d);
      log(`视线停在${SEM_ZH[d.semantic] || d.label}上 1 秒 → 猫${beh?.pose ? `做了「${beh.pose}」` : '跳了过去'}`);
    }
  };
  relRaf = requestAnimationFrame(loop);
}
async function stopRelease(instant = false) {
  S.relRun++;
  cancelAnimationFrame(relRaf); relRaf = 0;
  $('#immersion').hidden = false;
  if (stage.catOut && !instant) await stage.recall();
  else stage.hideCat();
  stage.setIdle();
  $('#labels').innerHTML = ''; $('#reticle').hidden = true;
}
async function updateDetections(now) {
  const art = currentArtBox();
  const base = [{ label: 'artwork', semantic: 'WALL_ART', isExhibit: true, score: 1, box: art }];
  if (S.reality === 'camera' && S.det && !detBusy && video.readyState >= 2) {
    detBusy = true;
    try { const list = await S.det.detect(video, now); S.camDets = list || []; } catch { S.camDets = []; }
    detBusy = false;
  }
  const raw = S.reality === 'camera' ? (S.camDets || []) : (S.demo?.detections || []).filter(d => !d.isExhibit && d.semantic !== 'WALL_ART' || d.semantic === 'WALL_ART' && !sameBox(d.box, S.demo?.artBox));
  const others = raw.map(d => ({ ...d, box: toScreen(d.box) }));
  const floor = { label: 'floor', semantic: 'FLOOR', score: 1, box: { x: 0, y: 0.8, w: 1, h: 0.2 } };
  // 小的、具体的物体排在前面，地面最后
  S.dets = [...base, ...others.filter(d => d.semantic !== 'FLOOR').sort((a, b) => a.box.w * a.box.h - b.box.w * b.box.h), ...(others.find(d => d.semantic === 'FLOOR') ? [others.find(d => d.semantic === 'FLOOR')] : [floor])];
}
function sameBox(a, b) { return !!a && !!b && Math.abs(a.x - b.x) < 0.02 && Math.abs(a.y - b.y) < 0.02 && Math.abs(a.w - b.w) < 0.02; }
function drawBoxes(boxes, hover) {
  const L = $('#labels');
  L.querySelectorAll('.detbox, .wlabel.det').forEach(n => n.remove());
  for (const d of boxes) {
    if (d.semantic === 'FLOOR') continue;
    const b = document.createElement('div');
    b.className = 'detbox' + (d === hover || (hover && hover.box === d.box) ? ' hot' : '') + (d.isExhibit ? ' art' : '');
    Object.assign(b.style, { left: d.box.x * 100 + '%', top: d.box.y * 100 + '%', width: d.box.w * 100 + '%', height: d.box.h * 100 + '%' });
    const t = document.createElement('span'); t.className = 'wlabel det';
    t.textContent = d.isExhibit ? '回到作品' : (SEM_ZH[d.semantic] || d.label);
    Object.assign(t.style, { left: (d.box.x + d.box.w / 2) * 100 + '%', top: d.box.y * 100 + '%' });
    L.append(b, t);
  }
}

// ---------- 启动 ----------
async function boot() {
  S.touch = matchMedia('(pointer: coarse)').matches;
  stage = createStage({
    canvas: $('#stage'), labelsEl: $('#labels'), sayEl: $('#say'),
    onWorldHotspot: id => {
      const h = (S.ex?.hotspots || []).concat(S.ex?.sceneOnly || []).find(x => x.id === id);
      showDetail(id, `在场景里点了「${h?.title || id}」→ 展签窗翻到原作里的这一处`);
    },
  });
  volume = createVolume($('#vol-canvas'), {
    onHotspot: id => {
      const h = S.ex?.hotspots?.find(x => x.id === id);
      showDetail(id, `点展品体上的热点「${h?.title || id}」→ 展签窗翻到这一段`);
      if (h && !$('#win-video').hidden && vid.jumpToHotspot(h)) log('→ 视频窗跳到对应的画面');
    },
    onTap: m => sfx.tap(m),
  });
  vid = createVideo($('#vid-canvas'), {
    onSlide: (i, s, n) => {
      $('#vid-title').textContent = s.title || ''; $('#vid-caption').textContent = s.caption || '';
      $('#vid-n').textContent = `${i + 1} / ${n}`;
      if ($('#tts-on').checked && !$('#win-video').hidden) speak(`${s.title || ''}。${s.caption || ''}`, { pitch: 1 });
    },
  });
  if (import.meta.env.DEV) window.__huozhan = { S, stage: () => stage, volume: () => volume };
  setInterval(() => { if (!$('#win-video').hidden) $('#vid-pos').value = Math.round(vid.progress * 1000); }, 250);

  // 顶栏
  $('#go-home').onclick = goHome;
  $('#reality-btn').onclick = toggleReality;
  $('#pico-btn').onclick = () => { const on = $('#pico').hidden; $('#pico').hidden = !on; $('#pico-btn').setAttribute('aria-expanded', on); };
  $('#scan-btn').onclick = startScan;

  // 展签窗
  $('#l-more').onclick = () => { const open = $('#l-sum').classList.toggle('clamp'); $('#l-more').textContent = open ? '展开简介' : '收起'; $('#l-more').setAttribute('aria-expanded', String(!open)); };
  $('#label-collapse').onclick = () => $('#win-label').classList.toggle('collapsed');
  $$('.entry').forEach(b => b.onclick = () => {
    sfx.unlockAudio();
    const go = b.dataset.go;
    if (go === 'ask') $('#win-chat').hidden ? openWin('chat') : closeWin('chat');
    else if (go === 'video') $('#win-video').hidden ? openWin('video') : closeWin('video');
    else if (go === 'enter') enterWorld();
    else if (go === 'release') startRelease();
  });
  $$('[data-close]').forEach(b => b.onclick = () => { const w = b.dataset.close; if (w === 'stage') exitStage(); else closeWin(w); });
  $('#exit-stage').onclick = () => exitStage();
  $('#emit-btn').onclick = () => { stage.emitProps(); sfx.whoosh(); };
  $('#imm-range').oninput = e => { const v = +e.target.value; $('#imm-val').value = v; stage.setImmersion(v / 100); if (v === 0) log('沉浸度降到 0：又看得到现实了'); };

  // 展品体
  $('#vol-flip').onclick = () => { const back = volume.flip(); $('#vol-flip').textContent = back ? '翻回正面' : '翻到背面'; sfx.tap(S.ex?.kind === 'statue' ? 'bronze' : 'paper'); };
  $('#zoom-in').onclick = () => { $('#zoom-val').textContent = volume.setZoom(volume.zoom * 1.25).toFixed(1) + '×'; };
  $('#zoom-out').onclick = () => { $('#zoom-val').textContent = volume.setZoom(volume.zoom / 1.25).toFixed(1) + '×'; };
  $('#vol-reset').onclick = () => { volume.reset(); $('#zoom-val').textContent = '1.0×'; $('#vol-flip').textContent = '翻到背面'; };

  // 对话
  $('#chat-form').onsubmit = e => { e.preventDefault(); const v = $('#chat-input').value; $('#chat-input').value = ''; ask(v); };
  const listener = createListener((text, final) => { $('#chat-input').value = text; if (final) { $('#chat-mic').classList.remove('on'); ask(text); $('#chat-input').value = ''; } });
  if (listener) {
    const mic = $('#chat-mic'); mic.hidden = false;
    mic.onclick = () => { if (mic.classList.toggle('on')) { try { listener.start(); } catch {} } else listener.stop(); };
    listener.onend = () => mic.classList.remove('on');
  }
  $('#tts-on').onchange = e => { if (!e.target.checked) stopSpeaking(); };

  // 视频
  $('#vid-play').onclick = () => { $('#vid-play').textContent = vid.toggle() ? '暂停' : '播放'; };
  $('#vid-pos').oninput = e => vid.seek(+e.target.value / 1000);

  // 静态分享版使用照片展厅，省略相机识别模型。
  if (import.meta.env.VITE_STATIC_SHARE === 'true' || window.claude || location.protocol === 'file:') {
    $('#reality-btn').hidden = true;
    $('.home-actions').hidden = true;
    $('.home .fine').textContent = '展厅实景取材于博物馆，作品为示意陈列，实际收藏机构见展签。';
  }

  // 找猫：跳过、方向键左右看
  $('#find-skip').onclick = () => { log('跳过找猫'); finishFind(); };
  addEventListener('keydown', e => {
    if (!S.finding || e.target.closest?.('input,textarea')) return;
    if (e.key === 'ArrowLeft') S.demo?.pan(-0.25); else if (e.key === 'ArrowRight') S.demo?.pan(0.25);
  });

  // 视线（桌面用鼠标）
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { S.pointer.x = e.clientX; S.pointer.y = e.clientY; S.touch = false; } });
  addEventListener('touchstart', () => { S.touch = true; }, { passive: true });
  addEventListener('resize', () => { if (S.reality === 'demo' && !S.demo) drawPlainRoom(S.ex); });

  // 演示展厅每帧轻微晃动，模拟手持
  let rLast = 0;
  const realityTick = now => {
    requestAnimationFrame(realityTick);
    const dt = rLast ? Math.min((now - rLast) / 1000, 0.1) : 0; rLast = now;
    if (S.reality === 'demo') S.demo?.update?.(dt, now / 1000);
  };
  requestAnimationFrame(realityTick);

  // 展厅寻咪：读四间房，首页背景换成桌上沙盘
  try {
    S.rooms = await loadRooms();
    for (const r of S.rooms) { S.roomCfg[r.id] = r; if (r.exhibit) S.roomOf[r.exhibit] = r.id; }
  } catch (e) { console.warn('展厅配置读取失败', e); }
  if (S.rooms.length) {
    try {
      tour = await createTour({
        canvas: $('#map-stage'), rooms: S.rooms,
        onPick: id => pickRoom(id),
        onHover: id => $$('.card').forEach(c => c.classList.toggle('hot', !!id && S.roomOf[c.dataset.id] === id)),
      });
      tour.show();
      document.body.classList.add('has-tour');
      $('#invite').textContent = '选一座馆或一件作品，循着猫叫和爪印去找咪。';
    } catch (e) { console.warn('沙盘地图加载失败，用卡片首页', e); tour = null; $('#map-stage').hidden = true; }
  }

  setStep(tour ? 'map' : 'home');
  $('#reality').classList.add('dim');
  try { await renderHome(); }
  catch (e) { $('#home-sub').textContent = '展品资料还在准备中。' + e.message; }
  // 先用演示展厅当背景（不弹摄像头权限）
  await useDemoRoom(null);
  // 支持 #edo-white-cat 这样的地址直接打开某件展品
  const hash = location.hash.slice(1);
  if (hash && S.index?.order?.includes(hash)) openExhibit(hash);
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S.index?.order?.includes(h)) openExhibit(h); });
}
boot();
