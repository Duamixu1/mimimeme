"""熊手（酉之市的竹耙子，空的，之后挂吉祥物）：用代码搭，浮世绘的画法——平涂不受光 + 一圈墨线。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/kumade.py

输出 assets/models/edo.kumade.glb。总高 0.80 m（头显按 0.8 m 加载），正面朝 +Z，原点在竹柄底端。
挂点是空节点（glTF node），头显按名字找：
  mount.sparrow-feather   左上（首尔带回的雀羽）
  mount.red-heart         正中（纽约的红心）
  mount.scarab            右上（伦敦的圣甲虫）
形状参考：酉之市的熊手是竹柄 + 扇形展开的竹齿、齿尖向前弯成钩，齿上绑横撑；
颜色取广重原作里的竹色和墨线。
"""
import math
import os
import pathlib
import bmesh
import bpy
from mathutils import Vector, Matrix

ROOT = pathlib.Path(os.path.dirname(os.path.abspath(__file__))).parents[1]
OUT = ROOT / "assets/models/edo.kumade.glb"

BAMBOO = (0.86, 0.74, 0.50)      # 竹色（偏黄的米色）
BAMBOO_SIDE = (0.74, 0.60, 0.36)  # 竹的背光面 / 竹节
CORD = (0.55, 0.18, 0.14)        # 绑绳（朱红稻草绳）
INK = (0.10, 0.08, 0.07)

HANDLE_TOP = 0.46
TINES = 17
TINE_LEN = 0.33
SPREAD = math.radians(64)        # 左右各张开多少度

bpy.ops.wm.read_factory_settings(use_empty=True)
coll = bpy.context.scene.collection


def unlit(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.remove(nt.nodes["Principled BSDF"])
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (*rgb, 1)
    nt.links.new(bg.outputs["Background"], nt.nodes["Material Output"].inputs["Surface"])
    return m


M_BAMBOO, M_SIDE, M_CORD = unlit("bamboo", BAMBOO), unlit("bamboo-node", BAMBOO_SIDE), unlit("cord", CORD)
M_INK = unlit("ink", INK)
M_INK.use_backface_culling = True   # 墨线外壳：只画背面，导出成单面材质


def tube(name, pts, r, mat, sides=6, flat=1.0, r_end=None):
    """沿折线扫一个多边形截面。flat < 1 把截面压扁（竹齿是扁竹条）。"""
    bm = bmesh.new()
    rings = []
    n = len(pts)
    for i, p in enumerate(pts):
        p = Vector(p)
        t = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        up = Vector((0, -1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        rr = r if r_end is None else r + (r_end - r) * i / (n - 1)
        ring = [bm.verts.new(p + a * math.cos(2 * math.pi * k / sides) * rr + b * math.sin(2 * math.pi * k / sides) * rr * flat)
                for k in range(sides)]
        rings.append(ring)
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((r0[k], r0[(k + 1) % sides], r1[(k + 1) % sides], r1[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


parts = []
# 竹柄：底端在原点，三个竹节
parts.append(tube("handle", [(0, 0, z) for z in [0, 0.15, 0.30, HANDLE_TOP + 0.02]], 0.013, M_BAMBOO, sides=8))
for z in (0.12, 0.27, 0.40):
    parts.append(tube(f"handle.node{z}", [(0, 0, z - 0.004), (0, 0, z + 0.004)], 0.015, M_SIDE, sides=8))

# 竹齿：从柄顶扇形张开，越往外越长一点点；最后 18% 往前（-Y，朝观众）弯成钩
tips = []
for i in range(TINES):
    u = i / (TINES - 1) * 2 - 1            # -1..1
    ang = u * SPREAD
    L = TINE_LEN * (1 - 0.10 * u * u)
    d = Vector((math.sin(ang), 0, math.cos(ang)))
    pts = []
    for k in range(9):
        s = k / 8
        p = Vector((0, 0, HANDLE_TOP)) + d * (0.02 + L * s)
        # 齿身稍微往后拱（+Y），齿尖往前钩
        p.y += 0.012 * math.sin(math.pi * s)
        if s > 0.82:
            h = (s - 0.82) / 0.18
            p.y -= 0.05 * h * h
            p -= d * 0.015 * h * h
        pts.append(tuple(p))
    tips.append(Vector(pts[-3]))
    parts.append(tube(f"tine{i}", pts, 0.0075, M_BAMBOO, sides=6, flat=0.35, r_end=0.005))

# 横撑：两道弯竹条横绑在齿上（沿扇形的弧）
for j, rad in enumerate((0.13, 0.25)):
    arc = []
    for k in range(17):
        ang = (k / 16 * 2 - 1) * (SPREAD + math.radians(4))
        arc.append((math.sin(ang) * rad, -0.008 + 0.01 * math.sin(math.pi * k / 16) * 0, HANDLE_TOP + math.cos(ang) * rad))
    parts.append(tube(f"crossbar{j}", arc, 0.0045, M_SIDE, sides=6, flat=0.6))
    # 绑绳：在每根齿和横撑交叉处一小圈
    for i in range(0, TINES, 2 if TINES < 13 else 4):
        u = i / (TINES - 1) * 2 - 1
        ang = u * SPREAD
        c = Vector((math.sin(ang) * rad, -0.004, HANDLE_TOP + math.cos(ang) * rad))
        parts.append(tube(f"tie{j}.{i}", [tuple(c + Vector((0, 0, -0.005))), tuple(c + Vector((0, 0, 0.005)))], 0.0075, M_CORD, sides=6))
# 柄和齿的接头：一段朱红绳缠绕
parts.append(tube("binding", [(0, 0, HANDLE_TOP - 0.035), (0, 0, HANDLE_TOP + 0.03)], 0.0145, M_CORD, sides=8))

# 墨线外壳：每个部件复制一份，沿法线外扩，翻转法线，只画背面
for ob in list(parts):
    ink = ob.copy()
    ink.data = ob.data.copy()
    ink.name = ob.name + ".ink"
    coll.objects.link(ink)
    ink.data.materials.clear()
    ink.data.materials.append(M_INK)
    bm = bmesh.new()
    bm.from_mesh(ink.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for v in bm.verts:
        v.co += v.normal * 0.0026
    for f in bm.faces:
        f.normal_flip()
    bm.to_mesh(ink.data)
    bm.free()
    parts.append(ink)

# 合并成一个网格（两个材质槽以上也没关系）
bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = "edo.kumade"

# 挂点（空节点），挂在齿面前方 2 cm
mounts = {"mount.sparrow-feather": -0.55, "mount.red-heart": 0.0, "mount.scarab": 0.55}
for name, u in mounts.items():
    ang = u * SPREAD
    rad = 0.19 if u else 0.17
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.02
    e.location = (math.sin(ang) * rad, -0.03, HANDLE_TOP + math.cos(ang) * rad)
    coll.objects.link(e)
    e.parent = body

tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
bpy.ops.object.select_all(action="SELECT")
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", use_selection=True, export_yup=True, export_apply=True)
zs = [v.co.z for v in body.data.vertices]
print(f"[kumade] {tris} 面  高 {max(zs) - min(zs):.3f} m  {os.path.getsize(OUT) / 1e3:.0f} KB")
