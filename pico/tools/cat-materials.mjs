// Run after portrait_rig.py -- --pico cat.noir cat.min. Keep the source GLBs intact.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const pico = fileURLToPath(new URL('../', import.meta.url))
const out = join(pico, 'cat-models')
mkdirSync(out, {recursive: true})

// Add local X rotations to the single-use, sampled quaternion tracks.
// The front wrist curls before the roll and opens before the paw bears weight.
function tailorCloth(gltf, bytes, bin, clips) {
  const bump = (t, start, end) => t <= start || t >= end ? 0 :
    Math.sin(Math.PI * (t - start) / (end - start)) ** 2
  const tracks = {
    'peel-off': {
      spine1: t => 6 * bump(t, .12, 1.7),
      chest: t => 8 * bump(t, .38, 1.7) - 4 * bump(t, 1.68, 2.5),
      neck: t => -12 * bump(t, .15, 1.65) + 5 * bump(t, 1.6, 2.45),
      'upperarm.L': t => -14 * bump(t, .35, 1.55),
      'forearm.L': t => 22 * bump(t, .42, 1.63),
      'fpaw.L': t => -13 * bump(t, .55, 1.58),
      tail1: t => -16 * bump(t, .85, 2.1) + 7 * bump(t, 2, 2.58),
    },
    idle: {
      neck: t => -3 * bump(t, .14, 2.12) + 2 * bump(t, 2.14, 3.92),
      tail1: t => 6 * bump(t, .35, 2.55) - 3 * bump(t, 2.46, 4),
    },
  }
  for (const [id, curves] of Object.entries(tracks)) {
    const clip = clips.get(id)
    for (const [bone, curve] of Object.entries(curves)) {
      const channel = clip.channels.find(c => c.target.path === 'rotation' && gltf.nodes[c.target.node].name === bone)
      const {input, output} = clip.samplers[channel.sampler]
      const q = gltf.accessors[output], times = gltf.accessors[input]
      assert(q.type === 'VEC4' && q.componentType === 5126 && times.count === q.count)
      assert(gltf.animations.flatMap(a => a.samplers).filter(s => s.output === output).length === 1)
      assert(gltf.accessors.filter(a => a.bufferView === q.bufferView).length === 1)
      const offset = (a, i, stride) => {
        const v = gltf.bufferViews[a.bufferView]
        return bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0) + i * (v.byteStride ?? stride)
      }
      for (let i = 1; i < q.count - 1; i++) {
        const half = curve(bytes.readFloatLE(offset(times, i, 4))) * Math.PI / 360
        if (!half) continue
        const s = Math.sin(half), c = Math.cos(half), pos = offset(q, i, 16)
        const [x,y,z,w] = [0,4,8,12].map(n => bytes.readFloatLE(pos + n))
        const rot = [x*c+w*s, y*c+z*s, z*c-y*s, w*c-x*s]
        assert(Math.abs(Math.hypot(...rot)-1) < .001)
        rot.forEach((r,j) => bytes.writeFloatLE(r, pos + j*4))
      }
      delete q.min
      delete q.max
    }
  }
}

// A small amount of the original pigment remains visible even in deep shadow.
// The existing ORM texture controls local variations in the bronze patina.
const surfaces = {
  noir:           { rough: .74, fill: .25 },
  min:            { rough: .93, fill: .15 },
  'ukiyo-white':  { rough: .86, fill: .055, normal: .86 },
  'joseon-tabby': { rough: .82, fill: .10, normal: .84 },
  'quilt-red':    { rough: .93, fill: .14, normal: 1.18 },
  'bastet-bronze':{ rough: .90, fill: .09, normal: .92, metal: .78 }
}

for (const [name, surface] of Object.entries(surfaces)) {
  const portrait = name === 'noir' || name === 'min'
  const base = 'cat.' + name
  const src = join(pico, portrait ? 'build/portrait-rigs' : '../assets/models')
  const bytes = readFileSync(join(src, base + '.glb'))
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(4), 2)
  const end = 20 + bytes.readUInt32LE(12)
  const gltf = JSON.parse(bytes.toString('utf8', 20, end))
  const meta = JSON.parse(readFileSync(join(src, base + '.actions.json'))).actions
  const clips = new Map(gltf.animations.map(a => [a.name, a]))
  if (name === 'quilt-red') tailorCloth(gltf, bytes, end + 8, clips)
  for (const id in meta) assert(clips.has(id), base + ' missing ' + id)
  if (portrait) {
    const moves = (id, bone) => clips.get(id).channels.some(c => gltf.nodes[c.target.node].name === bone)
    for (const side of ['L','R']) {
      assert(moves('settle', 'wrist' + side))
      for (const direction of ['left','right','center']) assert(moves('watch-' + direction, 'ear' + side))
      if (name === 'min') assert(moves('tickle', 'ear' + side))
    }
  }
  if (name === 'ukiyo-white') {
    // Move the ten contacts onto night_sfx.py's accents (3 + 3 + 3 + 1).
    const clip = clips.get('clap-paws')
    const inputs = new Set(clip.samplers.map(s => s.input))
    const oldBeats = [0, .4, .8, 1.6, 2, 2.4, 3.2, 3.6, 4, 4.8, 5.4]
    const newBeats = [0, .27, .54, 1.25, 1.52, 1.79, 2.5, 2.77, 3.04, 3.75, 4.35]
    for (const index of inputs) {
      const a = gltf.accessors[index]
      const v = gltf.bufferViews[a.bufferView]
      assert(a.type === 'SCALAR' && a.componentType === 5126 && a.count === 163)
      assert(!gltf.animations.some(c => c !== clip && c.samplers.some(s => s.input === index)))
      assert(!gltf.accessors.some(other => other !== a && other.bufferView === a.bufferView))
      const start = end + 8 + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
      for (let i = 0; i < a.count; i++) {
        const offset = start + i * (v.byteStride ?? 4)
        const t = bytes.readFloatLE(offset)
        assert(Math.abs(t - i / 30) < .00001)
        const j = oldBeats.findIndex(time => time > i / 30) - 1
        const adjusted = j < 0 ? newBeats.at(-1) : newBeats[j] + (i / 30 - oldBeats[j]) *
          (newBeats[j + 1] - newBeats[j]) / (oldBeats[j + 1] - oldBeats[j])
        bytes.writeFloatLE(adjusted, offset)
      }
      a.max = [newBeats.at(-1)]
    }
    const manifest = JSON.parse(readFileSync(join(src, base + '.actions.json')))
    manifest.actions['clap-paws'].seconds = newBeats.at(-1)
    writeFileSync(join(out, base + '.actions.json'), JSON.stringify(manifest, null, 2) + '\n')
  }
  for (const material of gltf.materials) {
    const pbr = material.pbrMetallicRoughness
    assert(pbr.baseColorTexture)
    delete material.extensions?.KHR_materials_unlit
    if (!Object.keys(material.extensions ?? {}).length) delete material.extensions
    pbr.metallicFactor = surface.metal ?? 0
    pbr.roughnessFactor = surface.rough
    if (material.normalTexture) material.normalTexture.scale = surface.normal
    material.emissiveTexture = pbr.baseColorTexture
    material.emissiveFactor = [surface.fill, surface.fill, surface.fill]
  }
  for (const k of ['extensionsUsed', 'extensionsRequired']) {
    if (gltf[k]) gltf[k] = gltf[k].filter(x => x !== 'KHR_materials_unlit')
    if (!gltf[k]?.length) delete gltf[k]
  }
  // Texture, skin and animation offsets are relative to BIN.
  const json = Buffer.from(JSON.stringify(gltf))
  const padded = Buffer.alloc((json.length + 3) & ~3, 32)
  json.copy(padded)
  const glb = Buffer.concat([bytes.subarray(0, 20), padded, bytes.subarray(end)])
  glb.writeUInt32LE(glb.length, 8)
  glb.writeUInt32LE(padded.length, 12)
  writeFileSync(join(out, base + '.glb'), glb)
  if (portrait) copyFileSync(join(src, base + '.actions.json'), join(out, base + '.actions.json'))
  console.log(base, gltf.skins[0].joints.length, 'joints', clips.size, 'clips')
}
