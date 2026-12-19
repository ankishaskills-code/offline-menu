// Builds the demo menu's 3D models (GLB) procedurally with Three.js.
// They show how the viewer, motion and steam work. A real restaurant replaces them
// with photogrammetry scans of its own dishes (see docs in README).
// Usage: node tools/gen-demo-models.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// GLTFExporter needs FileReader to build a binary GLB; Node has Blob but no FileReader.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = b
      this.onload?.({ target: this })
      this.onloadend?.({ target: this })
    })
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((b) => {
      this.result = `data:${blob.type};base64,${Buffer.from(b).toString('base64')}`
      this.onload?.({ target: this })
      this.onloadend?.({ target: this })
    })
  }
}

const out = join(import.meta.dirname, '..', 'public', 'demo', 'models')
mkdirSync(out, { recursive: true })

/* ---------- helpers ---------- */

let seed = 1
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return s - Math.floor(s)
}
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const xf = x - xi, yf = y - yi, zf = z - zi
  const u = (t) => t * t * (3 - 2 * t)
  const l = (a, b, t) => a + (b - a) * t
  let v = 0
  const c = []
  for (let k = 0; k < 8; k++) c.push(hash(xi + (k & 1), yi + ((k >> 1) & 1), zi + ((k >> 2) & 1)))
  v = l(l(l(c[0], c[1], u(xf)), l(c[2], c[3], u(xf)), u(yf)), l(l(c[4], c[5], u(xf)), l(c[6], c[7], u(xf)), u(yf)), u(zf))
  return v
}
const fbm = (x, y, z) => noise(x, y, z) * 0.6 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.1
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Vertex colours from a function of position (colours given in sRGB 0..1). */
function paint(geo, fn) {
  const pos = geo.attributes.position
  const colors = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = fn(pos.getX(i), pos.getY(i), pos.getZ(i), i)
    c.setRGB(r, g, b, THREE.SRGBColorSpace)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geo
}

/** Push vertices along their normals by noise, for an organic, hand-made surface. */
function bumpy(geo, amount, freq) {
  // Drop uv/normal first so vertices on seams merge and displacement doesn't open cracks
  geo.deleteAttribute('uv')
  geo.deleteAttribute('normal')
  geo = mergeVertices(geo)
  geo.computeVertexNormals()
  const pos = geo.attributes.position, nor = geo.attributes.normal
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const d = (fbm(x * freq + 10, y * freq, z * freq) - 0.5) * amount
    pos.setXYZ(i, x + nor.getX(i) * d, y + nor.getY(i) * d, z + nor.getZ(i) * d)
  }
  geo.computeVertexNormals()
  return geo
}

const mat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, ...o })
const solid = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), roughness: 0.5, metalness: 0, ...o })
function mesh(geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], name) {
  const m = new THREE.Mesh(geo, material)
  m.position.set(...pos)
  m.rotation.set(...rot)
  m.scale.set(...scale)
  if (name) m.name = name
  return m
}

function plate(r = 1, color = '#f5f2ec') {
  const pts = [
    [0, 0], [r * 0.62, 0], [r * 0.66, 0.012], [r * 0.7, 0.03], [r * 0.9, 0.06], [r, 0.085], [r * 1.01, 0.075], [r * 0.92, 0.05], [r * 0.7, 0.04], [r * 0.6, 0.045], [0, 0.045],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  return mesh(new THREE.LatheGeometry(pts, 96), solid(color, { roughness: 0.22 }), [0, 0, 0], [0, 0, 0], [1, 1, 1], 'plate')
}

/** Bowl from a lathe profile: outer wall, rim, inner wall. Returns { group, innerY } */
function bowl(r, h, material, { flare = 1.15, thick = 0.03 } = {}) {
  const pts = [
    [0, 0], [r * 0.55, 0], [r * 0.6, 0.02], [r * 0.95, h * 0.55], [r * flare, h], [r * flare - thick, h], [r * 0.95 - thick, h * 0.55], [r * 0.6 - thick, thick + 0.01], [0, thick + 0.01],
  ].map(([x, y]) => new THREE.Vector2(x, y))
  return mesh(new THREE.LatheGeometry(pts, 72), material)
}

/** Liquid or food surface: a disc with gentle ripples and a slight dome. */
function surface(radius, y, colorFn, bumpAmt = 0.01, freq = 6, segs = 64) {
  const ring = new THREE.RingGeometry(0.0001, radius, segs, 14)
  ring.rotateX(-Math.PI / 2)
  const g = bumpy(ring, bumpAmt, freq)
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    const rr = Math.sqrt(x * x + z * z) / radius
    pos.setY(i, (fbm(x * freq, 3, z * freq) - 0.5) * bumpAmt + (1 - rr * rr) * bumpAmt * 0.8)
  }
  g.computeVertexNormals()
  paint(g, colorFn)
  return { geo: g, y }
}

function scatter(group, n, radius, y, make) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * radius
    const m = make(i)
    m.position.set(Math.cos(a) * d, y, Math.sin(a) * d)
    m.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.6)
    group.add(m)
  }
}

const leafGeo = () => {
  const g = new THREE.SphereGeometry(0.03, 8, 6)
  g.scale(1, 0.18, 0.6)
  return g
}

/* ---------- dishes ---------- */

const steel = solid('#c9ccd1', { metalness: 0.9, roughness: 0.28 })

function masalaDosa() {
  seed = 11
  const g = new THREE.Group()
  g.add(plate(1.15))
  // Long crisp roll, slightly curved, golden with darker browning
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(-0.95, 0, 0.05), new THREE.Vector3(-0.3, 0, -0.04), new THREE.Vector3(0.3, 0, -0.04), new THREE.Vector3(0.95, 0, 0.06)])
  let roll = new THREE.TubeGeometry(curve, 120, 0.17, 32, false)
  roll.scale(1, 0.78, 1)
  roll = bumpy(roll, 0.012, 14)
  paint(roll, (x, y, z) => {
    const n = fbm(x * 9, y * 9, z * 9)
    const spots = Math.pow(fbm(x * 22 + 5, y * 22, z * 22), 3) * 2.2
    const base = lerp3([0.93, 0.66, 0.28], [0.72, 0.4, 0.13], n)
    return lerp3(base, [0.42, 0.2, 0.07], Math.min(1, spots))
  })
  g.add(mesh(roll, mat({ roughness: 0.55 }), [0, 0.19, 0.12]))
  // Potato masala peeking out of both ends
  for (const side of [-1, 1]) {
    let fill = new THREE.SphereGeometry(0.13, 24, 16)
    fill = bumpy(fill, 0.05, 9)
    paint(fill, (x, y, z) => (fbm(x * 30, y * 30, z * 30) > 0.72 ? [0.2, 0.5, 0.15] : lerp3([0.98, 0.78, 0.25], [0.85, 0.58, 0.12], fbm(x * 12, y * 12, z * 12))))
    g.add(mesh(fill, mat({ roughness: 0.8 }), [side * 0.95, 0.17, 0.17], [0, 0, 0], [0.55, 0.8, 0.95]))
  }
  // Sambar, coconut chutney, tomato chutney in steel bowls at the back
  const sides = [
    { x: -0.55, z: -0.62, r: 0.2, col: (x, y, z) => lerp3([0.78, 0.36, 0.1], [0.6, 0.25, 0.06], fbm(x * 10, 0, z * 10)), bits: '#c8761e' },
    { x: 0.05, z: -0.7, r: 0.17, col: (x, y, z) => (fbm(x * 40, 0, z * 40) > 0.75 ? [0.15, 0.1, 0.05] : [0.96, 0.94, 0.86]), bits: '#3b7d2a' },
    { x: 0.55, z: -0.6, r: 0.15, col: (x, y, z) => lerp3([0.8, 0.2, 0.1], [0.62, 0.12, 0.06], fbm(x * 10, 0, z * 10)), bits: '#f2d16b' },
  ]
  for (const s of sides) {
    const b = new THREE.Group()
    b.add(bowl(s.r, s.r * 0.75, steel, { flare: 1.1, thick: 0.012 }))
    const sf = surface(s.r * 1.02, 0, s.col, 0.01, 10)
    b.add(mesh(sf.geo, mat({ roughness: 0.35 }), [0, s.r * 0.62, 0]))
    scatter(b, 7, s.r * 0.7, s.r * 0.64, () => mesh(new THREE.SphereGeometry(0.012, 6, 4), solid(s.bits)))
    b.position.set(s.x, 0.045, s.z)
    g.add(b)
  }
  scatter(g, 10, 0.9, 0.05, () => mesh(leafGeo(), solid('#3f8f2f', { roughness: 0.7 })))
  return g
}

function butterChicken() {
  seed = 23
  const g = new THREE.Group()
  g.add(bowl(0.55, 0.32, solid('#24211f', { roughness: 0.35 }), { flare: 1.2 }))
  const sf = surface(0.6, 0, (x, y, z) => {
    const n = fbm(x * 7, 1, z * 7)
    return lerp3([0.86, 0.36, 0.12], [0.7, 0.22, 0.07], n)
  }, 0.025, 7)
  g.add(mesh(sf.geo, mat({ roughness: 0.28 }), [0, 0.27, 0]))
  scatter(g, 9, 0.38, 0.28, () => {
    let c = new THREE.IcosahedronGeometry(0.075, 2)
    c = bumpy(c, 0.035, 10)
    paint(c, (x, y, z) => lerp3([0.85, 0.42, 0.15], [0.45, 0.16, 0.05], Math.pow(fbm(x * 18, y * 18, z * 18), 1.5)))
    return mesh(c, mat({ roughness: 0.45 }), [0, 0, 0], [0, 0, 0], [1.2, 0.75, 1])
  })
  // Cream swirl
  const pts = []
  for (let i = 0; i <= 80; i++) {
    const t = i / 80, a = t * Math.PI * 3.2, r = 0.05 + t * 0.32
    pts.push(new THREE.Vector3(Math.cos(a) * r, 0.3 + Math.sin(t * 9) * 0.004, Math.sin(a) * r))
  }
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.012, 8), solid('#fbf3e4', { roughness: 0.3 })))
  scatter(g, 14, 0.42, 0.31, () => mesh(leafGeo(), solid('#3e8c2c', { roughness: 0.7 })))
  return g
}

function chickenBiryani() {
  seed = 37
  const g = new THREE.Group()
  const copper = mat({ metalness: 0.95, roughness: 0.32 })
  const handiPts = [[0, 0], [0.38, 0], [0.5, 0.08], [0.56, 0.2], [0.52, 0.34], [0.44, 0.4], [0.47, 0.44], [0.45, 0.45], [0.41, 0.41], [0.48, 0.33], [0.52, 0.2], [0.47, 0.09], [0.36, 0.03], [0, 0.03]].map(([x, y]) => new THREE.Vector2(x, y))
  const handi = new THREE.LatheGeometry(handiPts, 80)
  paint(handi, (x, y, z) => lerp3([0.82, 0.45, 0.25], [0.55, 0.26, 0.13], fbm(x * 6, y * 6, z * 6)))
  g.add(mesh(handi, copper))
  // Mound of rice: white and saffron grains, with fine surface detail
  let rice = new THREE.SphereGeometry(0.43, 96, 48, 0, Math.PI * 2, 0, Math.PI / 2)
  rice.scale(1, 0.42, 1)
  rice = bumpy(rice, 0.025, 38)
  paint(rice, (x, y, z) => {
    const grain = hash(Math.floor(x * 90), Math.floor(y * 90), Math.floor(z * 90))
    const saffron = fbm(x * 5 + 3, y * 5, z * 5)
    if (saffron > 0.62) return lerp3([0.98, 0.7, 0.2], [0.95, 0.52, 0.1], grain)
    return lerp3([0.98, 0.96, 0.9], [0.9, 0.85, 0.72], grain)
  })
  g.add(mesh(rice, mat({ roughness: 0.7 }), [0, 0.36, 0]))
  // Chicken pieces, fried onion, mint
  scatter(g, 5, 0.26, 0.47, () => {
    let c = new THREE.CapsuleGeometry(0.045, 0.1, 6, 12)
    c = bumpy(c, 0.02, 12)
    paint(c, (x, y, z) => lerp3([0.72, 0.35, 0.12], [0.4, 0.17, 0.05], fbm(x * 15, y * 15, z * 15)))
    return mesh(c, mat({ roughness: 0.5 }), [0, 0, 0], [0, 0, 0], [1, 1, 1])
  })
  scatter(g, 26, 0.34, 0.5, () => mesh(new THREE.TorusGeometry(0.018, 0.004, 4, 10, Math.PI * 1.3), solid('#6b3512', { roughness: 0.6 })))
  scatter(g, 10, 0.3, 0.51, () => mesh(leafGeo(), solid('#4a9a35', { roughness: 0.7 })))
  return g
}

function gulabJamun() {
  seed = 41
  const g = new THREE.Group()
  g.add(bowl(0.32, 0.22, solid('#f4efe6', { roughness: 0.2 }), { flare: 1.25 }))
  g.add(mesh(surface(0.36, 0, () => [0.85, 0.52, 0.18], 0.006, 8).geo, mat({ roughness: 0.08, transparent: true, opacity: 0.78 }), [0, 0.17, 0]))
  for (const [x, z] of [[-0.1, 0.02], [0.11, -0.03]]) {
    let b = new THREE.SphereGeometry(0.11, 40, 28)
    b = bumpy(b, 0.008, 18)
    paint(b, (px, py, pz) => lerp3([0.45, 0.16, 0.06], [0.26, 0.08, 0.03], fbm(px * 20, py * 20, pz * 20)))
    g.add(mesh(b, mat({ roughness: 0.18 }), [x, 0.23, z]))
  }
  scatter(g, 8, 0.16, 0.34, () => mesh(new THREE.BoxGeometry(0.035, 0.006, 0.012), solid('#8bb34a', { roughness: 0.6 })))
  return g
}

function masalaChai() {
  seed = 53
  const g = new THREE.Group()
  g.add(plate(0.45, '#efe7da'))
  const kPts = [[0, 0.045], [0.17, 0.045], [0.19, 0.08], [0.25, 0.4], [0.255, 0.42], [0.235, 0.42], [0.228, 0.4], [0.17, 0.08], [0, 0.08]].map(([x, y]) => new THREE.Vector2(x, y))
  let k = new THREE.LatheGeometry(kPts, 64)
  paint(k, (x, y, z) => lerp3([0.68, 0.33, 0.18], [0.5, 0.22, 0.11], fbm(x * 14, y * 14, z * 14)))
  g.add(mesh(k, mat({ roughness: 0.92 })))
  g.add(mesh(surface(0.232, 0, (x, y, z) => {
    const r = Math.sqrt(x * x + z * z) / 0.232
    return r > 0.82 ? [0.88, 0.75, 0.58] : lerp3([0.72, 0.5, 0.3], [0.8, 0.6, 0.4], fbm(x * 20, 0, z * 20))
  }, 0.004, 14).geo, mat({ roughness: 0.3 }), [0, 0.375, 0]))
  // Two biscuits on the saucer
  for (const [x, z, a] of [[0.3, 0.1, 0.4], [0.27, -0.14, -0.3]]) {
    let b = new THREE.CylinderGeometry(0.075, 0.075, 0.018, 32)
    b = bumpy(b, 0.004, 25)
    paint(b, (px, py, pz) => lerp3([0.88, 0.66, 0.36], [0.72, 0.48, 0.22], fbm(px * 30, py * 30, pz * 30)))
    g.add(mesh(b, mat({ roughness: 0.85 }), [x, 0.06, z], [0.1, a, 0]))
  }
  return g
}

function paneerTikka() {
  seed = 67
  const g = new THREE.Group()
  g.add(plate(1.0, '#2a2522'))
  const pieces = []
  for (let s = 0; s < 2; s++) {
    const skewer = new THREE.Group()
    skewer.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.5, 8), steel, [0, 0, 0], [0, 0, Math.PI / 2]))
    for (let i = 0; i < 7; i++) {
      const x = -0.55 + i * 0.18
      const kind = i % 3
      let geo, col, rough = 0.6
      if (kind === 0) {
        geo = bumpy(new THREE.BoxGeometry(0.13, 0.13, 0.13, 6, 6, 6), 0.014, 12)
        col = (px, py, pz) => {
          const edge = Math.max(Math.abs(px), Math.abs(py), Math.abs(pz)) / 0.07
          const char = Math.pow(fbm(px * 30, py * 30, pz * 30), 2) * edge * 1.6
          return lerp3(lerp3([0.98, 0.8, 0.5], [0.95, 0.62, 0.28], fbm(px * 10, py * 10, pz * 10)), [0.35, 0.15, 0.05], Math.min(1, char))
        }
      } else if (kind === 1) {
        geo = bumpy(new THREE.BoxGeometry(0.12, 0.12, 0.03, 4, 4, 2), 0.008, 10)
        col = (px, py, pz) => lerp3([0.2, 0.55, 0.15], [0.1, 0.35, 0.08], fbm(px * 20, py * 20, pz * 20))
        rough = 0.35
      } else {
        geo = new THREE.TorusGeometry(0.06, 0.014, 8, 24, Math.PI)
        col = (px, py, pz) => lerp3([0.85, 0.6, 0.75], [0.55, 0.2, 0.4], fbm(px * 25, py * 25, pz * 25))
        rough = 0.4
      }
      paint(geo, col)
      const m = mesh(geo, mat({ roughness: rough }), [x, 0, 0], [rand() * 0.5, Math.PI / 2 + rand() * 0.4, rand() * 0.4])
      skewer.add(m)
      pieces.push(m)
    }
    skewer.position.set(0, 0.12, s === 0 ? 0.13 : -0.13)
    skewer.rotation.y = s === 0 ? 0.12 : -0.08
    g.add(skewer)
  }
  // Lemon wedge and onion rings
  const lemon = new THREE.SphereGeometry(0.09, 24, 16, 0, Math.PI)
  paint(lemon, () => [0.98, 0.88, 0.35])
  g.add(mesh(lemon, mat({ roughness: 0.4 }), [0.6, 0.08, -0.45], [Math.PI / 2, 0, 0.6]))
  scatter(g, 4, 0.25, 0.06, () => mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 28), solid('#e8d6e8', { roughness: 0.4 })))
  g.children.slice(-4).forEach((m) => {
    m.position.x -= 0.55
    m.position.z += 0.5
    m.rotation.x = Math.PI / 2
  })
  return g
}

/* ---------- export ---------- */

const dishes = { 'masala-dosa': masalaDosa, 'butter-chicken': butterChicken, 'chicken-biryani': chickenBiryani, 'gulab-jamun': gulabJamun, 'masala-chai': masalaChai, 'paneer-tikka': paneerTikka }
const exporter = new GLTFExporter()
for (const [slug, build] of Object.entries(dishes)) {
  const scene = new THREE.Scene()
  scene.add(build())
  let tris = 0
  scene.traverse((o) => {
    if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3
  })
  const glb = await exporter.parseAsync(scene, { binary: true })
  writeFileSync(join(out, `${slug}.glb`), Buffer.from(glb))
  console.log(`${slug}.glb  ${(glb.byteLength / 1024).toFixed(0)} KB  ${Math.round(tris).toLocaleString()} triangles`)
}
