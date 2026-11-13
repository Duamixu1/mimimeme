// 相机：优先后置；失败时抛出带中文说明的错误（err.code 便于 app 分支处理）。

let current = null; // { stream, video }

function cameraError(code, message, cause) {
  const err = new Error(message);
  err.name = 'CameraError';
  err.code = code; // 'insecure' | 'unsupported' | 'denied' | 'notfound' | 'busy' | 'timeout' | 'unknown'
  if (cause) err.cause = cause;
  return err;
}

function explain(e) {
  const name = e?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return cameraError('denied', '没有拿到摄像头权限：浏览器或你拒绝了授权。可以在地址栏的站点设置里允许摄像头后重试，或者先用演示展厅体验。', e);
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return cameraError('notfound', '没有找到可用的摄像头。可以先用演示展厅体验。', e);
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return cameraError('busy', '摄像头打不开：可能正被其他应用（视频会议、相机）占用。关掉它们后重试，或者先用演示展厅体验。', e);
  }
  return cameraError('unknown', `摄像头启动失败：${e?.message || name || e}。可以先用演示展厅体验。`, e);
}

function withTimeout(promise, ms) {
  if (!ms) return promise;
  let timer, timedOut = false;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(cameraError('timeout', '等待摄像头授权超时。请在浏览器弹窗里允许摄像头，或者先用演示展厅体验。'));
    }, ms);
  });
  // 超时后如果流才到，立刻关掉，避免摄像头灯一直亮着
  promise.then((s) => { if (timedOut) s.getTracks().forEach((tr) => tr.stop()); }, () => {});
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}

/**
 * 打开摄像头并接到 videoEl 上。
 * @param {HTMLVideoElement} videoEl
 * @param {{ facingMode?: 'environment'|'user', width?: number, height?: number, timeoutMs?: number }} opts
 * @returns {Promise<{ stream, video, width, height, facingMode, deviceId, label, stop }>}
 */
export async function startCamera(videoEl, { facingMode = 'environment', width = 1280, height = 720, timeoutMs = 20000 } = {}) {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    throw cameraError('insecure', '摄像头只能在 HTTPS 或 localhost 页面里打开。请用 https 地址访问，或者先用演示展厅体验。');
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    throw cameraError('unsupported', '这个浏览器不支持网页调用摄像头。请换用新版 Chrome / Safari / Edge，或者先用演示展厅体验。');
  }
  stopCamera();

  const attempts = [
    { audio: false, video: { facingMode: { ideal: facingMode }, width: { ideal: width }, height: { ideal: height } } },
    { audio: false, video: true },
  ];
  let stream = null, lastErr = null;
  for (const constraints of attempts) {
    try {
      stream = await withTimeout(navigator.mediaDevices.getUserMedia(constraints), timeoutMs);
      break;
    } catch (e) {
      lastErr = e;
      // 拒绝授权 / 超时不再重试，免得反复弹窗
      if (e?.code === 'timeout' || ['NotAllowedError', 'PermissionDeniedError', 'SecurityError'].includes(e?.name)) break;
    }
  }
  if (!stream) throw lastErr?.name === 'CameraError' ? lastErr : explain(lastErr);

  videoEl.muted = true;
  videoEl.playsInline = true;
  videoEl.setAttribute('playsinline', '');
  videoEl.setAttribute('muted', '');
  videoEl.srcObject = stream;
  current = { stream, video: videoEl };

  try {
    if (videoEl.readyState < 1) {
      await new Promise((resolve, reject) => {
        const to = setTimeout(() => reject(new Error('视频元数据超时')), 8000);
        videoEl.addEventListener('loadedmetadata', () => { clearTimeout(to); resolve(); }, { once: true });
      });
    }
    await videoEl.play();
  } catch (e) {
    stopCamera();
    throw cameraError('unknown', `摄像头画面播放失败：${e?.message || e}。可以先用演示展厅体验。`, e);
  }

  const track = stream.getVideoTracks()[0];
  const s = track?.getSettings?.() || {};
  return {
    stream,
    video: videoEl,
    width: videoEl.videoWidth || s.width || 0,
    height: videoEl.videoHeight || s.height || 0,
    facingMode: s.facingMode || (facingMode === 'environment' ? 'environment?' : 'user?'),
    deviceId: s.deviceId || '',
    label: track?.label || '',
    stop: stopCamera,
  };
}

/** 关掉当前摄像头（没开也可以调用）。 */
export function stopCamera() {
  if (!current) return;
  const { stream, video } = current;
  stream.getTracks().forEach((t) => t.stop());
  if (video && video.srcObject === stream) {
    video.pause();
    video.srcObject = null;
  }
  current = null;
}

export function isCameraOn() {
  return !!current;
}
