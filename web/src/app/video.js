// 视频窗：按 exhibit.json 的分镜在原图上推拉镜头，配标题和字幕（头显版用 VideoPlayerComponent 播真正的视频）。
const SLIDE_SEC = 7;

export function createVideo(canvas, { onSlide } = {}) {
  const g = canvas.getContext('2d');
  let img = null, slides = [], t = 0, playing = true, last = -1, raf = 0, prev = 0;

  function defaultSlides(ex) {
    const hs = (ex.hotspots || []).map(h => ({
      crop: [Math.max(0, h.x / 100 - 0.18), Math.max(0, h.y / 100 - 0.14), 0.36, 0.28],
      title: h.title, caption: h.text,
    }));
    return [{ crop: [0, 0, 1, 1], title: ex.title, caption: ex.summary }, ...hs];
  }

  function load(ex) {
    slides = (ex.video?.slides?.length ? ex.video.slides : defaultSlides(ex)).map(s => ({
      ...s, crop: Array.isArray(s.crop) && s.crop.length === 4 ? s.crop : [0, 0, 1, 1],
    }));
    t = 0; last = -1; playing = true;
    img = new Image(); img.src = ex.imageUrl;
    img.onload = () => draw();
  }

  function drawCrop(crop, zoom, alpha) {
    if (!img?.complete || !img.naturalWidth) return;
    const W = canvas.width, H = canvas.height, iw = img.naturalWidth, ih = img.naturalHeight;
    let [cx, cy, cw, ch] = crop;
    cx *= iw; cy *= ih; cw *= iw; ch *= ih;
    // 按画布比例补足裁切框，再按 zoom 收紧（推镜头）
    const ar = W / H;
    if (cw / ch > ar) { const nh = cw / ar; cy -= (nh - ch) / 2; ch = nh; } else { const nw = ch * ar; cx -= (nw - cw) / 2; cw = nw; }
    const zw = cw / zoom, zh = ch / zoom; cx += (cw - zw) / 2; cy += (ch - zh) / 2; cw = zw; ch = zh;
    g.globalAlpha = alpha;
    g.drawImage(img, cx, cy, cw, ch, 0, 0, W, H);
    g.globalAlpha = 1;
  }

  function draw() {
    const n = slides.length || 1;
    const total = n * SLIDE_SEC;
    const tt = ((t % total) + total) % total;
    const i = Math.floor(tt / SLIDE_SEC), local = (tt % SLIDE_SEC) / SLIDE_SEC;
    g.fillStyle = '#0f1216'; g.fillRect(0, 0, canvas.width, canvas.height);
    const s = slides[i]; if (!s) return;
    drawCrop(s.crop, 1 + local * 0.12, 1);
    if (local > 0.9) { const nx = slides[(i + 1) % n]; drawCrop(nx.crop, 1, (local - 0.9) / 0.1); }
    // 底部渐暗，字幕更清楚
    const grd = g.createLinearGradient(0, canvas.height * 0.6, 0, canvas.height);
    grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(1, 'rgba(0,0,0,.45)');
    g.fillStyle = grd; g.fillRect(0, 0, canvas.width, canvas.height);
    if (i !== last) { last = i; onSlide?.(i, s, n); }
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    const dt = prev ? Math.min((now - prev) / 1000, 0.1) : 0; prev = now;
    if (playing) t += dt;
    draw();
  }

  return {
    load,
    start() { if (!raf) { prev = 0; raf = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    toggle() { playing = !playing; return playing; },
    get playing() { return playing; },
    get progress() { const total = (slides.length || 1) * SLIDE_SEC; return ((t % total) + total) % total / total; },
    seek(frac) { t = frac * (slides.length || 1) * SLIDE_SEC; last = -1; },
    // 点热点时跳到标题或字幕提到这个热点的那一张
    jumpToHotspot(hs) {
      const k = slides.findIndex(s => s.hotspot === hs.id || (hs.title && ((s.title || '').includes(hs.title) || (s.caption || '').includes(hs.title))));
      if (k >= 0) { t = k * SLIDE_SEC + 0.01; last = -1; return true; }
      return false;
    },
  };
}
