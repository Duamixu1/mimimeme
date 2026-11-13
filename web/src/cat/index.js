// 角色模块入口：程序化猫 + 盖尔-安德森青铜猫像。接口见 docs/ARCHITECTURE.md「角色」一节。
//
// const cat = createCat({ style, scale = 1, glb })
//   cat.object            THREE.Group，原点在四脚中间的地面上，面朝 +Z（app 可自由设 position / rotation.y / scale）
//   cat.setState(name)    CAT_STATES 之一，0.3 s 过渡；walk/run 只是原地步态，真正移动用 walkTo
//   cat.walkTo(p, {speed})  p 是 cat.object.parent 的局部坐标（和 cat.object.position 同一空间）；先转向再走，
//                           speed > 0.85 m/s 用奔跑步态；到达 resolve(true)，被 setState/walkTo/jumpTo 打断 resolve(false)
//   cat.jumpTo(p, {height, duration})  height = 抛物线中点高出起止连线的高度；蹲 → 跳 → 落地缓冲 → sit，resolve(true)
//   cat.lookAt(worldPos | null)  头颈转向世界坐标点（有角度限制），null 取消
//   cat.update(dt, t) / cat.dispose()
//   额外：cat.state、cat.slot、cat.triangles（几何三角面，不含描边）、cat.anchors.head（头顶锚点，放对话气泡）
//
// const statue = createStatue({ kind: 'gayer-anderson', scale = 1 })
//   THREE.Object3D，原点在底座底面中心，面朝 +Z；猫像本身高 0.42 m × scale（不含 0.035 m 底座）；带 dispose()
//
// SLOTS：资产槽位 id → 说明。以后 Tripo 生成的 GLB 可用 createCat({ style, glb: url }) 替换程序化身体。
export { createCat } from './cat.js';
export { createStatue } from './statue.js';
export { CAT_STYLES, SLOTS } from './styles.js';
export { STATES as CAT_STATES } from './poses.js';
