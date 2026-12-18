#!/usr/bin/env python3
"""把一个或几个 GLB 嵌进 assets/review/viewer.html，生成单文件审阅页（双击就能开，也能发布成 Artifact）。

  python3 assets/tools/review_page.py assets/review/cat.ukiyo-white.html \
      "减面 2 万:assets/models/cat.ukiyo-white.glb" --kind cat --title "白猫 · 减面版"

每个模型写成「标签:路径」；不写标签就用文件名。页面上的面数 / 贴图检查和 viewer.html 一样。
单页上限按 16 MB 算，高精版（几十 MB）不要嵌，用 viewer.html?src= 在本地看。
"""
import argparse
import base64
import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('models', nargs='+')
ap.add_argument('--kind', default='cat')
ap.add_argument('--view', default='three')
ap.add_argument('--title', default='')
a = ap.parse_args()

models = []
for m in a.models:
    label, _, path = m.rpartition(':') if ':' in m else ('', '', m)
    p = pathlib.Path(path)
    models.append({'name': label or p.stem, 'b64': base64.b64encode(p.read_bytes()).decode()})
html = (HERE.parent / 'review' / 'viewer.html').read_text()
embed = json.dumps({'kind': a.kind, 'view': a.view, 'models': models}, ensure_ascii=False)
html = html.replace('<script type="importmap">', f'<script>window.EMBED = {embed};</script>\n<script type="importmap">', 1)
if a.title:
    html = html.replace('<title>跟着咪去看展 · 资产查看</title>', f'<title>{a.title}</title>', 1)
out = pathlib.Path(a.out)
out.write_text(html)
mb = out.stat().st_size / 1e6
print(f'{out}  {mb:.1f} MB' + ('  ⚠ 超过 16 MB，不能发布' if mb > 16 else ''))
