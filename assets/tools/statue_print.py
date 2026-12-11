"""Gayer-Anderson cat statue: Sketchfab scan → in-app model + 3D-printable STL (P1S, build volume 256³ mm).

Source: danielpett "The Gayer-Anderson cat" (CC BY 4.0), downloaded by duami into assets/print/gayer-anderson/src/
(glb / gltf / obj / fbx / zip all work; a zip is extracted into a temp folder first). Attribution is in print/gayer-anderson/ATTRIBUTION.md.

  B=/Applications/Blender.app/Contents/MacOS/Blender
  $B -b --python assets/tools/statue_print.py -- <scan file or folder> [--yaw 0] [--height 0.42] [--skip-app] [--skip-print]

What it does:
  1. Orient: tallest axis is vertical; the side where the head is goes forward (the head sits above the front legs; the tail end of the body is at the back); --yaw adds an extra turn.
     Scale to real size --height (the statue is 42 cm), origin at the centre of the bottom.
  2. In-app version: export a high-detail version to assets/hd/statue.gayer-anderson.glb, then run lod.py
     (prop ≤ 10k faces, re-unwrap UVs and bake colour + normal maps to 2048) → assets/models/statue.gayer-anderson.glb.
  3. Print version (written to print/gayer-anderson/out/):
     cut the bottom flat (removes the ragged edge at the bottom of the scan) → fill holes → add a base plate with rounded corners (4 mm thick, 5 mm margin)
     → voxel remesh into one watertight solid → decimate → engrave the attribution on the underside (reversed, reads correctly from below)
     - 1:2 (21 cm): one piece, gayer-anderson-1to2.stl
     - 1:1 (42 cm): taller than the P1S build height (256 mm), so it is cut horizontally into two sections with two locating pin holes on the cut face
       (Ø5.4 mm, 10 mm deep); print pins separately with pin.stl (Ø5 × 18 mm, 4 pieces incl. spares), glue together
     Each file is checked for being watertight (zero non-manifold edges) and fitting in 250 mm; results go into report.json.
"""
import sys
import os
import json
import math
import glob
import zipfile
import tempfile
import argparse
import subprocess
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, 'assets/print/gayer-anderson/out')
argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('--height', type=float, default=0.42)
ap.add_argument('--yaw', type=float, default=0.0)
ap.add_argument('--slot', default='statue.gayer-anderson')
ap.add_argument('--out', default=OUT)
ap.add_argument('--skip-app', action='store_true')
ap.add_argument('--skip-print', action='store_true')
ap.add_argument('--split', type=float, default=0.45, help='1:1 cut height (fraction of the statue height)')
a = ap.parse_args(argv)
os.makedirs(a.out, exist_ok=True)
REPORT = {'src': a.src}

EXTS = ('.glb', '.gltf', '.obj', '.fbx', '.stl', '.ply')


def find_model(src):
    if os.path.isdir(src) or src.lower().endswith('.zip'):
        d = src
        if src.lower().endswith('.zip'):
            d = tempfile.mkdtemp(prefix='scan_')
            zipfile.ZipFile(src).extractall(d)
        files = [f for f in glob.glob(os.path.join(d, '**', '*'), recursive=True) if f.lower().endswith(EXTS)]
        if not files:
            sys.exit(f'No model file found in {src}')
        files.sort(key=lambda f: (EXTS.index(os.path.splitext(f)[1].lower()), -os.path.getsize(f)))
        return files[0]
    return src


def import_any(path):
    ext = os.path.splitext(path)[1].lower()
    if ext in ('.glb', '.gltf'):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == '.obj':
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == '.fbx':
        bpy.ops.import_scene.fbx(filepath=path)
    elif ext == '.stl':
        bpy.ops.wm.stl_import(filepath=path)
    elif ext == '.ply':
        bpy.ops.wm.ply_import(filepath=path)


def dims(o):
    """Real size from the vertices (o.dimensions doesn't refresh right after editing the mesh directly)."""
    co = np.empty(len(o.data.vertices) * 3, dtype=np.float64)
    o.data.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    return co.max(0) - co.min(0)


def select(*objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def load_oriented():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    path = find_model(a.src)
    REPORT['file'] = path
    import_any(path)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in [o for o in bpy.context.scene.objects if o.type != 'MESH']:
        bpy.data.objects.remove(o, do_unlink=True)
    select(*objs)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.parent = None
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix()
    me = o.data
    P = np.array([v.co[:] for v in me.vertices])
    ext = P.max(0) - P.min(0)
    up = int(np.argmax(ext))
    if up != 2 and ext[2] < 0.6 * ext[up]:      # clearly lying down (height under 60% of the longest dimension) before standing it up; a seated statue is upright anyway
        R = Matrix.Rotation(math.pi / 2, 4, 'X' if up == 1 else 'Y')
        me.transform(R)
        P = np.array([v.co[:] for v in me.vertices])
        if P[:, 2].max() - P[:, 2].mean() < P[:, 2].mean() - P[:, 2].min():   # upside down
            me.transform(Matrix.Rotation(math.pi, 4, 'X'))
            P = np.array([v.co[:] for v in me.vertices])
    # Forward: the horizontal direction from the whole body's centroid to the top region's (head) centroid → turn it to -Y (glTF +Z)
    zmin, zmax = P[:, 2].min(), P[:, 2].max()
    top = P[P[:, 2] > zmin + 0.85 * (zmax - zmin)]
    d = top[:, :2].mean(0) - P[:, :2].mean(0)
    ang = math.atan2(d[1], d[0])
    yaw = -math.pi / 2 - ang + math.radians(a.yaw)
    REPORT['auto_front_deg'] = round(math.degrees(ang), 1)
    me.transform(Matrix.Rotation(yaw, 4, 'Z'))
    P = np.array([v.co[:] for v in me.vertices])
    k = a.height / (P[:, 2].max() - P[:, 2].min())
    me.transform(Matrix.Scale(k, 4))
    P = np.array([v.co[:] for v in me.vertices])
    c = (P.min(0) + P.max(0)) / 2
    me.transform(Matrix.Translation(Vector((-c[0], -c[1], -P[:, 2].min()))))
    me.update()
    o.name = 'statue'
    REPORT['source_tris'] = sum(len(p.vertices) - 2 for p in me.polygons)
    REPORT['size_m'] = [round(float(x), 4) for x in dims(o)]
    return o


def app_version(o):
    hd = os.path.join(ROOT, 'assets/hd', a.slot + '.glb')
    os.makedirs(os.path.dirname(hd), exist_ok=True)
    select(o)
    bpy.ops.export_scene.gltf(filepath=hd, export_format='GLB', use_selection=True, export_yup=True,
                              export_image_format='JPEG', export_jpeg_quality=92)
    out = os.path.join(ROOT, 'assets/models', a.slot + '.glb')
    rep = os.path.join(ROOT, 'assets/reports', a.slot + '.json')
    cmd = [bpy.app.binary_path, '-b', '--python', os.path.join(HERE, 'lod.py'), '--', hd, out,
           '--kind', 'prop', '--rebake', '--normal', '--report', rep]
    r = subprocess.run(cmd, capture_output=True, text=True)
    REPORT['app'] = {'hd': hd, 'out': out, 'ok': r.returncode == 0 and os.path.exists(out)}
    if os.path.exists(rep):
        REPORT['app']['report'] = json.load(open(rep))
    if r.returncode:
        REPORT['app']['stderr'] = r.stderr[-1500:]


# ---------- print version ----------
def bm_of(o):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    return bm


def nonmanifold(o):
    bm = bm_of(o)
    n = sum(1 for e in bm.edges if not e.is_manifold)
    bm.free()
    return n


def cut_flat(o, z):
    """Cut flat at height z, discard everything below, fill the opening (removes the ragged scan bottom)."""
    bm = bm_of(o)
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1), clear_inner=True)
    bnd = [e for e in bm.edges if e.is_boundary]
    if bnd:
        bmesh.ops.holes_fill(bm, edges=bnd, sides=0)
    bm.to_mesh(o.data)
    bm.free()


def fill_holes(o):
    bm = bm_of(o)
    bnd = [e for e in bm.edges if e.is_boundary]
    if bnd:
        bmesh.ops.holes_fill(bm, edges=bnd, sides=0)
    bm.to_mesh(o.data)
    bm.free()
    return len(bnd)


def apply_mod(o, m):
    select(o)
    bpy.ops.object.modifier_apply(modifier=m.name)


def base_plate(o, thick, margin):
    """Rounded-rectangle base plate: covers the footprint of the bottom 2% of the statue plus margin."""
    P = np.array([v.co[:] for v in o.data.vertices])
    h = P[:, 2].max()
    foot = P[P[:, 2] < h * 0.02]
    lo, hi = foot[:, :2].min(0) - margin, foot[:, :2].max(0) + margin
    w, d = hi - lo
    r = min(w, d) * 0.18
    bpy.ops.mesh.primitive_cube_add(size=1)
    p = bpy.context.object
    p.scale = (w, d, thick)
    p.location = ((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, -thick / 2 + 0.0005)
    bpy.ops.object.transform_apply(scale=True, location=True)
    # Only round the 4 vertical edges (select by edge direction, then bevel)
    select(p)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='EDGE')
    bm = bmesh.from_edit_mesh(p.data)
    for e in bm.edges:
        dv = e.verts[1].co - e.verts[0].co
        e.select_set(abs(dv.z) > 1e-6 and abs(dv.x) < 1e-6 and abs(dv.y) < 1e-6)
    bmesh.update_edit_mesh(p.data)
    bpy.ops.mesh.bevel(offset=r, segments=8, affect='EDGES')
    bpy.ops.object.mode_set(mode='OBJECT')
    return p, (w, d)


def engrave(o, text, width, depth):
    """Engrave text on the underside (mirrored on X so it reads correctly from below)."""
    bpy.ops.object.text_add()
    t = bpy.context.object
    t.data.body = text
    t.data.align_x = 'CENTER'
    t.data.align_y = 'CENTER'
    t.data.extrude = depth
    bpy.context.view_layer.update()
    s = width / max(t.dimensions.x, 1e-6)
    t.scale = (-s, s, 1)                                  # mirror: reads correctly from below
    zbot = min((o.matrix_world @ v.co).z for v in o.data.vertices)
    t.location = (0, 0, zbot)
    select(t)
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.transform_apply(scale=True, location=True)
    b = o.modifiers.new('engrave', 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.object = t
    b.solver = 'EXACT'
    apply_mod(o, b)
    bpy.data.objects.remove(t, do_unlink=True)


def solidify_print(src, height, voxel, faces, label):
    """Duplicate src → scale to the print height (metres = real size) → cut flat at the bottom, fill holes, add base plate → voxel remesh → decimate → engrave."""
    o = src.copy()
    o.data = src.data.copy()
    bpy.context.collection.objects.link(o)
    s = height / dims(src)[2]
    o.data.transform(Matrix.Scale(s, 4))
    H = dims(o)[2]
    cut_flat(o, H * 0.006)                               # trim the bottom 0.6% (ragged scan edge)
    holes = fill_holes(o)
    o.data.transform(Matrix.Translation(Vector((0, 0, -min(v.co.z for v in o.data.vertices)))))
    plate, (pw, pd) = base_plate(o, 0.004, 0.005)
    select(o, plate)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
    rm = o.modifiers.new('rm', 'REMESH')
    rm.mode = 'VOXEL'
    rm.voxel_size = voxel
    rm.use_smooth_shade = False
    apply_mod(o, rm)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tris > faces:
        d = o.modifiers.new('dec', 'DECIMATE')
        d.ratio = faces / tris
        apply_mod(o, d)
    engrave(o, label, min(pw, pd * 2.2) * 0.75, 0.0006)
    o.data.transform(Matrix.Translation(Vector((0, 0, -min(v.co.z for v in o.data.vertices)))))
    return o, {'holes_filled_edges': holes, 'plate_mm': [round(pw * 1000, 1), round(pd * 1000, 1)]}


def stl(o, name):
    path = os.path.join(a.out, name)
    select(o)
    bpy.ops.wm.stl_export(filepath=path, export_selected_objects=True, global_scale=1000.0, ascii_format=False,
                          apply_modifiers=True)
    mm = [round(float(x) * 1000, 1) for x in dims(o)]
    nm = nonmanifold(o)
    info = {'file': name, 'mm': mm, 'tris': sum(len(p.vertices) - 2 for p in o.data.polygons),
            'non_manifold_edges': nm, 'fits_P1S': mm[2] <= 250 and max(mm[:2]) <= 250,
            # if it doesn't fit, check whether turning it 45° on the plate fits (diagonal use)
            'fits_P1S_rotated45': mm[2] <= 250 and (mm[0] + mm[1]) / math.sqrt(2) <= 250,
            'bytes': os.path.getsize(path)}
    print('[stl]', info)
    return info


def split(o, frac):
    """Cut horizontally into two pieces, fill the cut faces, add two locating pin holes in the cut face."""
    H = dims(o)[2]
    z = H * frac
    parts = []
    for keep_top in (False, True):
        p = o.copy()
        p.data = o.data.copy()
        bpy.context.collection.objects.link(p)
        bm = bm_of(p)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, z), plane_no=(0, 0, 1),
                               clear_inner=keep_top, clear_outer=not keep_top)
        bnd = [e for e in bm.edges if e.is_boundary]
        bmesh.ops.holes_fill(bm, edges=bnd, sides=0)
        bm.to_mesh(p.data)
        bm.free()
        parts.append(p)
    # Pin positions: on the cut cross-section, the two points that are farthest apart along the long axis and still well inside the solid
    bm = bm_of(o)
    r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1))
    pts = np.array([v.co[:2] for v in r['geom_cut'] if isinstance(v, bmesh.types.BMVert)])
    bm.free()
    c = pts.mean(0)
    cov = np.cov((pts - c).T)
    axis = np.linalg.eigh(cov)[1][:, -1]
    proj = (pts - c) @ axis
    span = proj.max() - proj.min()
    pins = [c + axis * (proj.min() + span * 0.3), c + axis * (proj.min() + span * 0.7)]
    for p in parts:
        for xy in pins:
            bpy.ops.mesh.primitive_cylinder_add(radius=0.0027, depth=0.022, vertices=32, location=(xy[0], xy[1], z))
            cyl = bpy.context.object
            b = p.modifiers.new('pin', 'BOOLEAN')
            b.operation = 'DIFFERENCE'
            b.object = cyl
            b.solver = 'EXACT'
            apply_mod(p, b)
            bpy.data.objects.remove(cyl, do_unlink=True)
    # Lay the top piece's cut face flat on the build plate (cut face down)
    top = parts[1]
    top.data.transform(Matrix.Translation(Vector((0, 0, -z))))
    return parts[0], top, {'cut_mm': round(z * 1000, 1), 'pins_mm': [[round(v * 1000, 1) for v in xy] for xy in pins]}


def render_preview(objs, path):
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'SINGLE'
    sc.render.resolution_x, sc.render.resolution_y = 1200, 600
    for ob in bpy.context.scene.objects:
        ob.hide_render = ob not in objs
    x = 0.0
    for ob in objs:
        ob.location.x = x - min((ob.matrix_world @ v.co).x for v in ob.data.vertices) + 0.02
        bpy.context.view_layer.update()
        x = max((ob.matrix_world @ v.co).x for v in ob.data.vertices)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    pts = []
    for ob in objs:
        co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
        ob.data.vertices.foreach_get('co', co)
        pts += [ob.matrix_world @ Vector(c) for c in co.reshape(-1, 3)[::50]]
    lo = Vector([min(p[i] for p in pts) for i in range(3)])
    hi = Vector([max(p[i] for p in pts) for i in range(3)])
    c = (lo + hi) / 2
    cam.data.ortho_scale = max(hi.x - lo.x, (hi.z - lo.z) * 2) * 1.1
    cam.location = c + Vector((0.3, -2, 0.6))
    cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    o = load_oriented()
    print('[orient]', REPORT['size_m'], 'source tris', REPORT['source_tris'], 'auto front', REPORT['auto_front_deg'])
    if not a.skip_app:
        app_version(o)
        print('[app]', REPORT['app'].get('ok'), REPORT['app'].get('report', {}).get('tris'))
    if a.skip_print:
        return
    label = 'Gayer-Anderson cat  scan: danielpett  CC BY 4.0'
    REPORT['print'] = {}
    half, info = solidify_print(o, 0.21, 0.00035, 800000, label)
    info.update(stl(half, 'gayer-anderson-1to2.stl'))
    REPORT['print']['1to2'] = info
    full, info = solidify_print(o, 0.42, 0.0006, 1200000, label)
    bot, top, sinfo = split(full, a.split)
    info.update(sinfo)
    info['bottom'] = stl(bot, 'gayer-anderson-1to1-bottom.stl')
    info['top'] = stl(top, 'gayer-anderson-1to1-top.stl')
    bpy.ops.mesh.primitive_cylinder_add(radius=0.0025, depth=0.018, vertices=32, location=(0, 0, 0.009))
    pin = bpy.context.object
    info['pin'] = stl(pin, 'pin.stl')
    REPORT['print']['1to1'] = info
    o.hide_render = True
    render_preview([half, bot, top], os.path.join(a.out, 'preview.png'))
    with open(os.path.join(a.out, 'report.json'), 'w') as f:
        json.dump(REPORT, f, ensure_ascii=False, indent=1)
    print('[done]', os.path.join(a.out, 'report.json'))


main()
