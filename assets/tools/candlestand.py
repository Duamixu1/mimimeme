"""纽约站放油灯的三脚小几（代码搭，不花积分）。

参考：大都会 Candlestand，约 1800，桃花心木 + 桦木，70.5 × 50.2 × 36.8 cm（object 1172，CC0，图 138633.jpg）。
八角形桌面（长方形切角）、车削的瓶形立柱、三条外撇的蜘蛛腿。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/candlestand.py

输出 assets/models/america.candlestand.glb：高 0.72 m，原点在三条腿中心的地面，长边沿 X。
桌面顶面高 0.723 m，油灯（america.oil-lamp，原点在灯座底面中心）直接放在 (0, 0.723, 0)。
"""
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Matrix, Vector

ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
OUT = ROOT / "assets/models/america.candlestand.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
coll = bpy.context.scene.collection

m = bpy.data.materials.new("mahogany")
m.use_nodes = True
nt = m.node_tree
bsdf = nt.nodes["Principled BSDF"]
tn = nt.nodes.new("ShaderNodeTexImage")
tn.image = bpy.data.images.load(str(ROOT / "assets/newyork/tex/wood.jpg"))
tint = nt.nodes.new("ShaderNodeMixRGB")
tint.blend_type = "MULTIPLY"
tint.inputs["Fac"].default_value = 1.0
tint.inputs["Color2"].default_value = (0.75, 0.42, 0.30, 1)   # 桃花心木偏红
nt.links.new(tn.outputs["Color"], tint.inputs["Color1"])
nt.links.new(tint.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.45


def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def lathe(name, profile, seg=24):
    """profile: [(r, z), ...] 自下而上，绕 Z 轴车一圈（车削立柱）。UV：u 绕圈，v 沿高度。"""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)] for r, z in profile]
    zs = [z for _, z in profile]
    for i in range(len(rings) - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            f = bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
            for l, (a, b) in zip(f.loops, ((k, i), (k + 1, i), (k + 1, i + 1), (k, i + 1))):
                l[uv].uv = (a / seg * 2, (zs[b] - zs[0]) / 0.25)
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(name, bm)


# 立柱（照片：底下一段圆柱 + 环 → 细长瓶身 → 环 → 小瓶 → 细颈 → 顶托）
column = [(0.034, 0.12), (0.036, 0.13), (0.036, 0.235), (0.030, 0.245), (0.024, 0.26), (0.030, 0.285), (0.034, 0.30),
          (0.024, 0.32), (0.020, 0.36), (0.026, 0.40), (0.032, 0.44), (0.030, 0.48), (0.022, 0.52), (0.016, 0.56),
          (0.024, 0.575), (0.030, 0.59), (0.024, 0.61), (0.016, 0.64), (0.014, 0.665), (0.028, 0.675), (0.030, 0.69), (0.040, 0.705)]
lathe("column", column)

# 三条蜘蛛腿：从立柱底部往外下撇，脚尖略翘；截面竖着扁（厚 2.4 cm、宽 1.8 cm），越往外越细
def leg(i):
    a = 2 * math.pi * i / 3 + math.pi / 2
    d = Vector((math.cos(a), math.sin(a), 0))
    pts = [(0.025, 0.215), (0.06, 0.19), (0.11, 0.135), (0.17, 0.075), (0.23, 0.03), (0.28, 0.012), (0.305, 0.012), (0.315, 0.02)]
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    seg = 8
    rings = []
    for j, (r, z) in enumerate(pts):
        c = d * r + Vector((0, 0, z))
        nxt = pts[min(j + 1, len(pts) - 1)]
        prv = pts[max(j - 1, 0)]
        t = (d * (nxt[0] - prv[0]) + Vector((0, 0, nxt[1] - prv[1]))).normalized()
        side = t.cross(Vector((0, 0, 1))).normalized() if abs(t.z) < 0.99 else d.cross(Vector((0, 0, 1)))
        up = side.cross(t).normalized()
        k_ = 1 - 0.45 * j / (len(pts) - 1)
        hw, hh = 0.009 * k_, 0.012 * k_
        rings.append([bm.verts.new(c + side * math.cos(2 * math.pi * q / seg) * hw + up * math.sin(2 * math.pi * q / seg) * hh) for q in range(seg)])
    for j in range(len(rings) - 1):
        for q in range(seg):
            q2 = (q + 1) % seg
            f = bm.faces.new((rings[j][q], rings[j][q2], rings[j + 1][q2], rings[j + 1][q]))
            for l, (a_, b_) in zip(f.loops, ((q, j), (q + 1, j), (q + 1, j + 1), (q, j + 1))):
                l[uv].uv = (b_ / 2, a_ / seg)
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(f"leg{i}", bm)


for i in range(3):
    leg(i)

# 桌面：50 × 37 cm 的长方形切掉四个角（八角形），厚 1.8 cm，下沿一圈倒角
W, D, T, Z = 0.50, 0.37, 0.018, 0.705
cut = 0.06
outline = [(-W / 2 + cut, -D / 2), (W / 2 - cut, -D / 2), (W / 2, -D / 2 + cut), (W / 2, D / 2 - cut),
           (W / 2 - cut, D / 2), (-W / 2 + cut, D / 2), (-W / 2, D / 2 - cut), (-W / 2, -D / 2 + cut)]
bm = bmesh.new()
uv = bm.loops.layers.uv.new("UVMap")
bot = [bm.verts.new((x * 0.97, y * 0.96, Z)) for x, y in outline]
mid = [bm.verts.new((x, y, Z + 0.006)) for x, y in outline]
top = [bm.verts.new((x, y, Z + T)) for x, y in outline]
for ring_a, ring_b in ((bot, mid), (mid, top)):
    for i in range(8):
        j = (i + 1) % 8
        bm.faces.new((ring_a[i], ring_a[j], ring_b[j], ring_b[i]))
bm.faces.new(bot[::-1])
bm.faces.new(top)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
for f in bm.faces:
    for l in f.loops:
        co = l.vert.co
        l[uv].uv = (co.x / 0.5 + 0.5, co.y / 0.12) if abs(f.normal.z) > 0.5 else ((co.x + co.y) / 0.5, co.z / 0.05)
mesh_obj("top", bm)

bpy.ops.object.select_all(action="SELECT")
bpy.context.view_layer.objects.active = coll.objects[0]
bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
ob.name = "america.candlestand"
bpy.ops.object.shade_smooth()
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", use_selection=True, export_yup=True, export_apply=True)
tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
zs = [v.co.z for v in ob.data.vertices]
print(f"[stand] {OUT.name}  {tris} 面  高 {max(zs):.3f} m  {os.path.getsize(OUT) / 1e3:.0f} KB")
