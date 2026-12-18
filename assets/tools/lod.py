"""把 Tripo 生成的高模整理成「白猫的夜行记」的应用规格（头显和网页共用）。

规格：GLB，Y 朝上，单位米；猫面朝 +Z、原点在四脚中间的地面；道具 / 场景原点在底面中心。
面数上限：猫 2 万、道具 1 万、场景大件 3 万；贴图 ≤ 2048。

做的事（思路同 Jupitermusic/tools/jupiter_lod.py 和 web/src/tour/map-models.js）：
  1. 合并成一个网格，绕竖轴转 --yaw 度让正面朝 +Z（Tripo 的猫常常头朝 +X，要 -90）
  2. 缩放到 --height 米高（或 --length 米长），原点挪到地面（猫：四只脚的中点；其余：底面中心）
  3. （可选）先导出一份高精版 --hd：同样转正、缩放，不减面，贴图原样
  4. 焊接顶点后塌陷减面到 --faces（默认按 --kind 取上限的 95%）
  5. 贴图两种做法：
       默认       保留原 UV，减面时不越过 UV 接缝（delimit UV），贴图缩到 --tex
       --rebake   重新展 UV，从高模烘焙颜色（--normal 再烘一张法线）到 --tex 的新贴图；
                  面数很低、原 UV 拉花时用。金属度 / 粗糙度取原 ORM 贴图的平均值
  6. 写一份报告 JSON（面数、尺寸、贴图、文件大小），给 README 记账

用法（在 huozhan/ 下）：
  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/lod.py -- \
      <输入.glb> <输出.glb> --kind cat --yaw -90 --height 0.32 [--hd assets/hd/x.glb] [--rebake --normal]

改完用 assets/tools/views.py 渲多视图检查；再在 assets/review/viewer.html 里看真实材质。
"""
import sys
import json
import math
import os
import argparse
import bpy
import bmesh
from mathutils import Vector, Matrix

LIMITS = {'cat': 20000, 'prop': 10000, 'scene': 30000}

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('out')
ap.add_argument('--kind', choices=LIMITS, default='prop')
ap.add_argument('--faces', type=int, default=0, help='目标三角面；0 = 上限的 95%')
ap.add_argument('--tex', type=int, default=2048)
ap.add_argument('--yaw', type=float, default=0, help='绕竖轴转多少度（正 = 从上往下看逆时针），让正面朝 +Z')
ap.add_argument('--height', type=float, default=0, help='缩放到这么高（米）')
ap.add_argument('--length', type=float, default=0, help='或者缩放到前后这么长（米）')
ap.add_argument('--feet', type=float, default=0.04, help='猫：离地多高以内算脚（占总高的比例）')
ap.add_argument('--hd', default='', help='另存高精版（转正缩放后、不减面）')
ap.add_argument('--rebake', action='store_true')
ap.add_argument('--normal', action='store_true', help='--rebake 时再烘一张切线空间法线')
ap.add_argument('--unlit', action='store_true', help='改成不受光材质（glTF KHR_materials_unlit），配合浮世绘平涂的布景')
ap.add_argument('--keep-pbr', action='store_true', help='不 rebake 时保留法线 / ORM 贴图（缩到 --tex）')
ap.add_argument('--margin', type=float, default=0.004, help='--rebake 展 UV 的岛间距')
ap.add_argument('--report', default='', help='报告 JSON 路径，默认 <输出>.json')
a = ap.parse_args(argv)
target = a.faces or int(LIMITS[a.kind] * 0.95)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def bbox(o):
    vs = [v.co for v in o.data.vertices]
    mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    return mn, mx


def select_only(*objs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def export(path, sel):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    select_only(sel)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_image_format='JPEG', export_jpeg_quality=90,
                              export_yup=True, export_apply=True)


# ---------- 1. 导入、合并 ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.src)
objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
select_only(*objs)
if len(objs) > 1:
    bpy.ops.object.join()
obj = bpy.context.view_layer.objects.active
obj.parent = None
for o in [o for o in bpy.context.scene.objects if o is not obj]:
    bpy.data.objects.remove(o, do_unlink=True)
select_only(obj)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
src_tris = tris(obj)

# ---------- 2. 转正、缩放、原点 ----------
# Blender 里 Z 朝上；glTF 的 +Z（前）= Blender 的 -Y。绕 Blender Z 转 yaw 等于绕 glTF Y 转 yaw。
me = obj.data
me.transform(Matrix.Rotation(math.radians(a.yaw), 4, 'Z'))
mn, mx = bbox(obj)
dim = mx - mn
k = 1.0
if a.height:
    k = a.height / dim.z
elif a.length:
    k = a.length / dim.y
me.transform(Matrix.Scale(k, 4))
mn, mx = bbox(obj)
if a.kind == 'cat':
    lim = mn.z + (mx.z - mn.z) * a.feet
    feet = [v.co for v in me.vertices if v.co.z <= lim]
    cx = (min(p.x for p in feet) + max(p.x for p in feet)) / 2
    cy = (min(p.y for p in feet) + max(p.y for p in feet)) / 2
else:
    cx, cy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
me.transform(Matrix.Translation(Vector((-cx, -cy, -mn.z))))
me.update()

# 原贴图里的金属度 / 粗糙度平均值（rebake 后用常量）
mat0 = me.materials[0] if me.materials else None
metal, rough = 0.0, 0.8
if mat0 and mat0.use_nodes:
    for n in mat0.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and n.image.name.upper().startswith('ORM'):
            # glTF ORM：R 遮蔽、G 粗糙度、B 金属度。直接读原图（copy + scale 在后台模式下会读到空像素）
            import numpy as np
            im = n.image
            w, h = im.size
            px = np.empty(w * h * 4, dtype=np.float32)
            im.pixels.foreach_get(px)
            px = px.reshape(-1, 4)[::97]
            rough, metal = float(px[:, 1].mean()), float(px[:, 2].mean())

if a.hd:
    export(a.hd, obj)

# ---------- 3. 减面 ----------
high = None
if a.rebake:
    high = obj.copy()
    high.data = obj.data.copy()
    bpy.context.collection.objects.link(high)
    high.hide_render = False

size = max(bbox(obj)[1] - bbox(obj)[0])
if tris(obj) > target * 1.02:
    select_only(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    # Tripo 在 UV 接缝处把顶点拆开了，不焊的话减面会绕着这些边界走，减不下去
    bpy.ops.mesh.remove_doubles(threshold=size * 1e-5)
    bpy.ops.object.mode_set(mode='OBJECT')
    for i in range(6):
        cur = tris(obj)
        if cur <= target * 1.02:
            break
        dec = obj.modifiers.new('dec', 'DECIMATE')
        dec.decimate_type = 'COLLAPSE'
        dec.ratio = target / cur
        dec.use_collapse_triangulate = True
        if not a.rebake and i < 4:
            dec.delimit = {'UV'}  # 保留原 UV 时不越过接缝，免得贴图拉花
        bpy.ops.object.modifier_apply(modifier='dec')
select_only(obj)
bpy.ops.object.shade_smooth()

# ---------- 4. 贴图 ----------
def bake(kind, name, colorspace):
    img = bpy.data.images.new(name, a.tex, a.tex, alpha=False)
    img.colorspace_settings.name = colorspace
    nt = obj.data.materials[0].node_tree
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img
    nt.nodes.active = tn
    bk = bpy.context.scene.render.bake
    bk.use_selected_to_active = True
    bk.cage_extrusion = size * 0.01
    bk.max_ray_distance = size * 0.03
    bk.margin = 8
    if kind == 'DIFFUSE':
        bk.use_pass_direct = bk.use_pass_indirect = False
        bk.use_pass_color = True
    else:
        bk.normal_space = 'TANGENT'
    select_only(high, obj, active=obj)
    bpy.ops.object.bake(type=kind)
    return tn

if a.rebake:
    uv = obj.data.uv_layers
    while uv:
        uv.remove(uv[0])
    uv.new(name='UVMap')
    select_only(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=a.margin)
    bpy.ops.uv.pack_islands(margin=a.margin, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    mat = bpy.data.materials.new('baked')
    mat.use_nodes = True
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 4
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    col = bake('DIFFUSE', 'color', 'sRGB')
    nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    if a.normal:
        nrm = bake('NORMAL', 'normal', 'Non-Color')
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(nrm.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    for img in (n.image for n in nt.nodes if n.type == 'TEX_IMAGE'):
        img.pack()
    bpy.data.objects.remove(high, do_unlink=True)
else:
    for mat in obj.data.materials:
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf and not a.keep_pbr:
            for name in ('Metallic', 'Roughness', 'Normal'):
                inp = bsdf.inputs.get(name)
                for link in list(inp.links) if inp else []:
                    nt.links.remove(link)
            bsdf.inputs['Metallic'].default_value = metal
            bsdf.inputs['Roughness'].default_value = rough
        for n in nt.nodes:
            if n.type == 'TEX_IMAGE' and n.image and max(n.image.size) > a.tex:
                w, h = n.image.size
                s = a.tex / max(w, h)
                n.image.scale(max(1, round(w * s)), max(1, round(h * s)))

if a.unlit:
    # 只留颜色贴图，接到 Background 节点：glTF 导出器会写成 KHR_materials_unlit
    for m in obj.data.materials:
        if not m or not m.use_nodes:
            continue
        nt = m.node_tree
        col = next((l.from_node for l in nt.links if l.to_node.type == 'BSDF_PRINCIPLED' and l.to_socket.name == 'Base Color'), None)
        out_n = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        bg = nt.nodes.new('ShaderNodeBackground')
        if col is not None:
            nt.links.new(col.outputs['Color'], bg.inputs['Color'])
        nt.links.new(bg.outputs['Background'], out_n.inputs['Surface'])
        for n in [n for n in nt.nodes if n.type in ('BSDF_PRINCIPLED', 'NORMAL_MAP', 'SEPARATE_COLOR')]:
            nt.nodes.remove(n)
        for n in [n for n in nt.nodes if n.type == 'TEX_IMAGE' and not n.outputs['Color'].links]:
            nt.nodes.remove(n)

# ---------- 5. 导出 + 报告 ----------
obj.name = os.path.splitext(os.path.basename(a.out))[0]
export(a.out, obj)
mn, mx = bbox(obj)
texs = sorted({tuple(n.image.size) for m in obj.data.materials if m and m.use_nodes
               for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image})
rep = {
    'src': a.src, 'out': a.out, 'kind': a.kind, 'limit': LIMITS[a.kind],
    'tris_src': src_tris, 'tris': tris(obj), 'textures': [list(t) for t in texs],
    # glTF 轴：x 宽、y 高、z 前后
    'size_m': [round(mx.x - mn.x, 4), round(mx.z - mn.z, 4), round(mx.y - mn.y, 4)],
    'yaw': a.yaw, 'scale': k, 'rebake': a.rebake, 'unlit': a.unlit, 'metal': round(metal, 3), 'rough': round(rough, 3),
    'bytes': os.path.getsize(a.out), 'hd': a.hd or None,
    'hd_bytes': os.path.getsize(a.hd) if a.hd else None,
}
ok = rep['tris'] <= LIMITS[a.kind] and all(max(t) <= 2048 for t in texs)
rep['in_spec'] = ok
with open(a.report or os.path.splitext(a.out)[0] + '.json', 'w') as f:
    json.dump(rep, f, ensure_ascii=False, indent=1)
print('[lod]', json.dumps(rep, ensure_ascii=False))
