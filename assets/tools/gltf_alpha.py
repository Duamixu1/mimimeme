#!/usr/bin/env python3
"""给 GLB 里的材质补 alphaMode。Blender 导出不受光（KHR_materials_unlit）材质时不写透明度，贴图的 alpha 就被忽略了。

  python3 assets/tools/gltf_alpha.py <文件.glb> <材质名>=<BLEND|MASK[:cutoff]> [...]
  例：python3 assets/tools/gltf_alpha.py assets/models/edo.hairpins.glb hairpins.paper=MASK:0.5 pin.pulled=MASK:0.5

只改 JSON 块，二进制数据原样保留。
"""
import json
import struct
import sys


def main():
    path, specs = sys.argv[1], dict(a.split("=", 1) for a in sys.argv[2:])
    data = open(path, "rb").read()
    magic, ver, _ = struct.unpack("<III", data[:12])
    jlen, jtype = struct.unpack("<II", data[12:20])
    j = json.loads(data[20:20 + jlen])
    rest = data[20 + jlen:]
    hit = []
    for m in j.get("materials", []):
        spec = specs.get(m.get("name"))
        if not spec:
            continue
        mode, _, cut = spec.partition(":")
        m["alphaMode"] = mode
        if mode == "MASK":
            m["alphaCutoff"] = float(cut or 0.5)
        m["doubleSided"] = True
        hit.append(m["name"])
    js = json.dumps(j, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    out = struct.pack("<III", magic, ver, 12 + 8 + len(js) + len(rest)) + struct.pack("<II", len(js), jtype) + js + rest
    open(path, "wb").write(out)
    missing = set(specs) - set(hit)
    print(path, "改了", hit, ("没找到 " + ", ".join(missing)) if missing else "")


if __name__ == "__main__":
    main()
