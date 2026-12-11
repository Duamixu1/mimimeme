"""列出一个 GLB 的骨架、网格、贴图和动画，检查绑骨结果用。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/inspect_rig.py -- <模型.glb>
"""
import sys
import bpy

src = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
(bpy.ops.import_scene.fbx if src.lower().endswith('.fbx') else bpy.ops.import_scene.gltf)(filepath=src)

for o in bpy.context.scene.objects:
    if o.type == 'MESH':
        me = o.data
        polys = len(me.polygons)
        quads = sum(1 for p in me.polygons if len(p.vertices) == 4)
        tris = sum(len(p.vertices) - 2 for p in me.polygons)
        print(f'[mesh] {o.name}: {polys} 面（四边 {quads}），折合三角 {tris}，顶点 {len(me.vertices)}，'
              f'顶点组 {len(o.vertex_groups)}，父级 {o.parent.name if o.parent else None}，尺寸 {[round(d, 3) for d in o.dimensions]}')
    elif o.type == 'ARMATURE':
        arm = o.data
        print(f'[armature] {o.name}: {len(arm.bones)} 根骨头，旋转 {[round(x, 3) for x in o.rotation_euler]}，缩放 {[round(x, 3) for x in o.scale]}')

        def walk(b, d=0):
            h = b.head_local
            print(f'  {"  " * d}{b.name}  head=({h.x:.3f},{h.y:.3f},{h.z:.3f}) len={b.length:.3f}')
            for c in b.children:
                walk(c, d + 1)
        for b in arm.bones:
            if not b.parent:
                walk(b)
for im in bpy.data.images:
    print(f'[image] {im.name} {tuple(im.size)}')
for a in bpy.data.actions:
    print(f'[action] {a.name} 帧 {tuple(round(x) for x in a.frame_range)}')
