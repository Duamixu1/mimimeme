"""把若干张图拼成一张对照表（每行一组），给 duami 审 2D 用。用 Blender 自带的 numpy，不用装 PIL。

  /Applications/Blender.app/Contents/MacOS/Blender -b --python assets/tools/sheet.py -- <输出.png> <每格边长> \
      "a.png,b.png,c.png" "d.png,,f.png" ...

每个参数是一行，逗号分隔；空的位置留灰。
"""
import sys
import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, W, rows = args[0], int(args[1]), [r.split(',') for r in args[2:]]
cols = max(len(r) for r in rows)
px = np.full((W * len(rows), W * cols, 4), 0.78, dtype=np.float32)
px[..., 3] = 1
for i, row in enumerate(rows):
    for j, path in enumerate(row):
        if not path:
            continue
        im = bpy.data.images.load(path)
        w, h = im.size
        k = W / max(w, h)
        im.scale(max(1, round(w * k)), max(1, round(h * k)))
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        y0 = (len(rows) - 1 - i) * W + (W - h) // 2
        x0 = j * W + (W - w) // 2
        px[y0:y0 + h, x0:x0 + w] = a
img = bpy.data.images.new('sheet', W * cols, W * len(rows))
img.pixels = px.ravel()
img.filepath_raw = out
img.file_format = 'PNG'
img.save()
print('[sheet]', out)
