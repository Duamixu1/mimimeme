// MediaPipe 公共加载：wasm 文件集只解析一次；GPU 失败自动退回 CPU。
import { FilesetResolver } from '@mediapipe/tasks-vision';

const BASE = (import.meta.env && import.meta.env.BASE_URL) || '/';

export const WASM_PATH = `${BASE}mediapipe`;
export const MODEL_URLS = {
  detector: `${BASE}models/efficientdet_lite0.tflite`,
  embedder: `${BASE}models/mobilenet_v3_small.tflite`,
};

let filesetPromise = null;

export function getVisionFileset() {
  if (!filesetPromise) {
    filesetPromise = FilesetResolver.forVisionTasks(WASM_PATH).catch((e) => {
      filesetPromise = null;
      throw new Error(`MediaPipe 运行库加载失败（${WASM_PATH}）：${e?.message || e}`);
    });
  }
  return filesetPromise;
}

/**
 * 创建一个 MediaPipe 视觉任务。delegate 不传时先试 GPU，再退回 CPU。
 * @returns {Promise<{ task, delegate: 'GPU'|'CPU' }>}
 */
export async function createVisionTask(TaskClass, options, delegate) {
  const fileset = await getVisionFileset();
  const order = delegate ? [delegate] : ['GPU', 'CPU'];
  let lastErr = null;
  for (const d of order) {
    try {
      const task = await TaskClass.createFromOptions(fileset, {
        ...options,
        baseOptions: { ...(options.baseOptions || {}), delegate: d },
      });
      return { task, delegate: d };
    } catch (e) {
      lastErr = e;
      console.warn(`[ar] ${TaskClass.name || 'MediaPipe'} ${d} 初始化失败`, e);
    }
  }
  throw new Error(`MediaPipe 模型初始化失败：${lastErr?.message || lastErr}`);
}
