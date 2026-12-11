// 每一步在 PICO 头显上对应什么：给评委和队友看的「对照表」，内容和 PRD 的技术方案一致。
export const STEPS = {
  home: {
    title: '选一件展品', space: 'Shared Space', chip: 'Shared Space',
    wins: '无（启动页）',
    sdk: '头显版 MVP 默认观众面前就是这件展品；P1 用 SpatialML 认出展品',
    web: '点沙盘上的楼或左侧列表选一座馆，或用摄像头对准原作认出它（MediaPipe 图像向量）',
  },
  map: {
    title: '选一座馆：桌上沙盘', space: 'Full Space · 云参观', chip: 'Full Space · 云参观',
    wins: 'Stage（沙盘摆在真桌面上）',
    sdk: '平面检测找到桌面（TABLE），沙盘是 Stage 里的实体；四座馆是 Tripo 按外观照片生成的模型。在真馆里不需要这一步',
    web: 'three.js 沙盘；悬停一栋楼白猫走过去，点楼镜头推到大门',
  },
  find: {
    title: '在房间里找猫', space: 'Full Space · 云参观', chip: 'Full Space · 云参观',
    wins: 'Stage（展厅照片或高斯泼溅当背景）',
    sdk: '空间音频：猫叫从展品方向传来；视线或头部朝向停在展品上算找到。在真馆里就是人走到展品前',
    web: '展厅照片当现实层，可以左右拖；猫叫按方向做左右声像，地上一串爪印指向展品',
  },
  scan: {
    title: '认出展品', space: 'Shared Space', chip: 'Shared Space · 识别中',
    wins: '无',
    sdk: 'SpatialML：双目相机画面跑图像向量模型，需要 CAMERA 权限才能把结果读回应用',
    web: 'mobilenet_v3_small 向量和四件原图比对，连续几帧都是同一件才算认出',
  },
  read: {
    title: '读：展签窗与展品体', space: 'Shared Space', chip: 'Shared Space · 2 个窗口',
    wins: '展签窗（Planar，固定 tag 复用）· 展品体（Volumetric）',
    sdk: 'WindowContainer + Spatial UI + 毛玻璃背景；展品体是 ECS 实体 + 3D 物体基础交互 + 空间手势',
    web: '左侧展签窗、右侧展品体；拖动旋转、缩放，点一下听材质的声音，点热点联动展签',
  },
  ask: {
    title: '问：对话窗', space: 'Shared Space', chip: 'Shared Space · 3 个窗口',
    wins: '展签窗 · 展品体 · 对话窗（Planar）',
    sdk: '应用经代理 HTTPS 调 Claude，流式输出；系统语音输入和朗读',
    web: '开发服务器代理 Claude（claude-opus-5-5）；没有凭证时用预设回答；浏览器朗读和语音输入',
  },
  video: {
    title: '看：视频窗', space: 'Shared Space', chip: 'Shared Space · 3 个窗口',
    wins: '展签窗 · 展品体 · 视频窗（Planar）',
    sdk: 'VideoPlayerComponent；点展品体热点时跳到对应时间点',
    web: '按 exhibit.json 的分镜在原图上推拉镜头，配字幕',
  },
  enter: {
    title: '走进去', space: 'Full Space · Stage · Progressive', chip: 'Full Space · Progressive',
    wins: 'Stage · 展签窗（收起成章节和「回到现在」）',
    sdk: 'Stage 的 immersion 0–100；骨骼动画；AttachmentPanelComponent 把小面板挂在场景里的人和物上；环境音',
    web: '沉浸度滑杆：从展品的位置开一扇门，现实画面渐渐换成那个时代的 3D 场景；拖动环顾，点亮着的标签',
  },
  release: {
    title: '放它出来', space: 'Full Space · Stage · Mixed', chip: 'Full Space · Mixed',
    wins: 'Stage · 展签窗（收起）',
    sdk: '平面检测语义标签（HUMAN / CHAIR / SOFA / PLANT / SCREEN…）+ 视线追踪或头部朝向 + 射线命中 + 骨骼动画',
    web: 'MediaPipe 物体检测（COCO → 同一套语义）；鼠标或屏幕中心准星当视线，停 1 秒，猫就跳过去',
  },
};
