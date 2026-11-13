// 视觉模块入口：相机、物体检测、展品识别、视线停留、无相机演示展厅。
// 接口说明见 docs/ARCHITECTURE.md「视觉」一节；调试页 dev/ar.html。
export { startCamera, stopCamera, isCameraOn } from './camera.js';
export { createObjectDetector, cocoToSemantic, COCO_TO_SEMANTIC, OBJECT_LABELS } from './detector.js';
export { createExhibitRecognizer, RECOGNITION } from './recognizer.js';
export { createGaze, fitTransform, isCoarsePointer } from './gaze.js';
export { createDemoRoom } from './demo-room.js';
export { resolveExhibitImage } from './canvas-utils.js';
