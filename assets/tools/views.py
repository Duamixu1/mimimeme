"""用 Blender 后台渲一张六视图接触表（正 / 背 / 左 / 右 / 顶 / 3/4），检查朝向和外观，不用开浏览器。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/views.py -- <模型.glb> <输出.png>

视图名按应用规格：「正」= 从 +Z 往回看（猫脸应该朝镜头）。Workbench 渲染，显示贴图颜色。
真实材质和面数检查用 assets/review/viewer.html。
"""
import os
import sys
import tempfile
import bpy
import numpy as np
from mathutils import Vector

src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
pts = [o.matrix_world @ v.co for o in bpy.context.scene.objects if o.type == 'MESH' for v in o.data.vertices]
mn = Vector([min(p[i] for p in pts) for i in range(3)])
mx = Vector([max(p[i] for p in pts) for i in range(3)])
c, r = (mn + mx) / 2, (mx - mn).length / 2
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'TEXTURE'
W = 512
sc.render.resolution_x = sc.render.resolution_y = W
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.type = 'ORTHO'
cam.data.ortho_scale = r * 2.1
# Blender Z 朝上；glTF +Z（正面）= Blender -Y
views = [('正', (0, -1, 0)), ('背', (0, 1, 0)), ('左', (1, 0, 0)), ('右', (-1, 0, 0)), ('顶', (0, 0, 1)), ('34', (0.8, -1, 0.6))]
tiles = []
for name, d in views:
    d = Vector(d).normalized()
    cam.location = c + d * r * 4
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    if name == '顶':
        cam.rotation_euler = (0, 0, 0)
    sc.render.filepath = os.path.join(tempfile.gettempdir(), f'_views_{os.getpid()}_{name}.png')
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(sc.render.filepath)
    tiles.append(np.array(im.pixels[:], dtype=np.float32).reshape(W, W, 4))
px = np.zeros((W * 2, W * 3, 4), dtype=np.float32)
for i, t in enumerate(tiles):
    row, col = divmod(i, 3)
    px[(1 - row) * W:(2 - row) * W, col * W:(col + 1) * W] = t
img = bpy.data.images.new('sheet', W * 3, W * 2)
img.pixels = px.ravel()
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('[views]', out, '上排：正 背 左；下排：右 顶 3/4')
