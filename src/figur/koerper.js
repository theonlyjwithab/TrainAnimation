// Körper, Kleidung und Verformung der Figur. Rechnet nur Punkte aus, gezeichnet wird in bild/buehne.js.
import figure from './daten/figure.json'
import { loadMesh, UNIT } from './assets.ts'
import { clothes, cutOut, mix, smoothstep, uncovered } from './clothes.ts'
import { boneMatrices, ironed, neighbours, normals, plain, relax, smooth } from './deform.js'
import { bodySkeleton, shapes } from './form.js'

export const MUSCLE_NAMES = figure.muscles
const GROUPS = figure.muscles.length + 1

/** Hose: ``length`` 0 ist der Schnitt, den Eljo freigegeben hat (Saum steigt zur Seite leicht an), 1 reicht bis
 * knapp übers Knie. Oberteil der Frau: 0 ist kurz, 1 reicht bis in den Bund. */
const cuts = (sex, { shorts, top }) => {
  const [long, upper] = clothes(sex, mix(0, 3.1, shorts), mix(3.62, 1.45, top))
  const hem = (x, y) => y - mix(-0.8, 0.05, smoothstep(0.4, 2.0, Math.abs(x))) * (1 - shorts) + shorts * 3.9
  return [(x, y, z) => Math.min(long(x, y, z), hem(x, y)), ...(upper ? [upper] : [])]
}

export async function buildBody(sex, look) {
  const { muscleMass } = look
  const mesh = await loadMesh(sex)
  const sk = bodySkeleton(figure, sex, look)
  const morphs = shapes(figure, sex, look.body[sex]).map(([name, amount]) => [mesh.morph(name), mesh.morph(name + 'Eyes'), amount])
  const { welded, index } = mesh
  const count = welded.reduce((a, b) => Math.max(a, b), 0) + 1
  const joint = Uint32Array.from(index, (v) => welded[v])
  const one = new Uint32Array(count)
  welded.forEach((w, v) => (one[w] = v))
  const bones = sk.bones.length
  const rest = new Float32Array(count * 3)
  const weights = new Float32Array(count * bones)
  /** Weg, um den sich der Bizeps beim Beugen zusätzlich wölbt */
  const swell = new Float32Array(count * 3)
  const biceps = MUSCLE_NAMES.indexOf('bizeps')
  for (let w = 0; w < count; w++) {
    const v = one[w]
    let amount = 0
    for (let k = 0; k < GROUPS; k++) amount += mesh.muscles[v * GROUPS + k] * muscleMass
    amount /= 255
    for (let k = 0; k < 3; k++) {
      rest[w * 3 + k] = (mesh.untrained[v * 3 + k] + mesh.trained[v * 3 + k] * amount) * UNIT
      for (const [way, , share] of morphs) rest[w * 3 + k] += way[v * 3 + k] * UNIT * share
      swell[w * 3 + k] = (mesh.trained[v * 3 + k] * UNIT * mesh.muscles[v * GROUPS + biceps] * 0.35) / 255
    }
    for (let k = 0; k < 4; k++) weights[w * bones + mesh.boneIndex[v * 4 + k]] += mesh.boneWeight[v * 4 + k] / 255
  }
  for (let w = 0; w < count; w++)
    for (const s of ['.L', '.R']) {
      const foot = w * bones + sk.at['foot' + s]
      const share = smoothstep(-0.28, 0.28, rest[w * 3 + 2] - sk.H('toe' + s).z)
      weights[w * bones + sk.at['toe' + s]] = weights[foot] * share
      weights[foot] *= 1 - share
    }
  const near = neighbours(joint, count)
  // Nur Rumpf, Hüfte und Schultern glätten; Kopf, Hände und Füße bleiben unberührt
  const mask = new Float32Array(count)
  const ref = (v) => [0, 1, 2].map((k) => mesh.rest[v * 3 + k] * UNIT)
  for (let w = 0; w < count; w++) {
    const [x, y] = ref(one[w])
    mask[w] = smoothstep(4.2, 3.6, Math.abs(x)) * smoothstep(6.9, 6.2, y) * smoothstep(-5.5, -4.6, y)
  }
  // Punkte, denen ein Gerät in der Hand nicht zu nahe kommen darf: Rumpf und Beine
  const trunk = []
  const armBones = new Set(sk.bones.flatMap((b, i) => /arm|wrist|meta|finger|shoulder|clavicle/.test(b.name) ? [i] : []))
  for (let w = 0; w < count; w++) {
    let arm = 0
    for (const b of armBones) arm += weights[w * bones + b]
    if (arm < 0.05) trunk.push(w)
  }
  const eyes = Float32Array.from(mesh.eyes, (v, i) => morphs.reduce((sum, [, way, share]) => sum + way[i] * share, v) * UNIT - sk.heads[sk.at.head].getComponent(i % 3))
  return {
    sex, sk, mesh, welded, index, joint, rest, swell, weights, bones, near, mask, ref, count, trunk, eyes,
    ...tailor({ mesh, ref, edges: cuts(sex, look.clothing), welded, index }),
  }
}

function tailor({ mesh, ref, edges, welded, index }) {
  const garments = edges.map((edge, n) => {
    const c = cutOut(index, ref, edge)
    const ids = new Map()
    const weld = Uint32Array.from(c.a, (a, v) => {
      const k = `${welded[a]} ${welded[c.b[v]]}`
      if (!ids.has(k)) ids.set(k, ids.size)
      return ids.get(k)
    })
    const joint = Uint32Array.from(c.index, (v) => weld[v])
    let near = neighbours(joint, ids.size)
    // Säume glätten sich nur entlang ihrer Kante
    const edgeUse = new Map()
    for (let t = 0; t < joint.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = joint[t + k], b = joint[t + ((k + 1) % 3)], id = a < b ? a * 1e6 + b : b * 1e6 + a
      edgeUse.set(id, (edgeUse.get(id) ?? 0) + 1)
    }
    const hem = new Map()
    for (const [id, uses] of edgeUse) if (uses === 1) {
      const a = Math.floor(id / 1e6), b = id % 1e6
      hem.set(a, [...(hem.get(a) ?? []), b]); hem.set(b, [...(hem.get(b) ?? []), a])
    }
    const start = new Uint32Array(ids.size + 1), list = []
    for (let v = 0; v < ids.size; v++) {
      for (const o of hem.get(v) ?? near.list.subarray(near.start[v], near.start[v + 1])) list.push(o)
      start[v + 1] = list.length
    }
    near = { start, list: Uint32Array.from(list) }
    const uv = new Float32Array(c.a.length * 2)
    for (let v = 0; v < c.a.length; v++) for (let k = 0; k < 2; k++)
      uv[v * 2 + k] = mix(mesh.uv[c.a[v] * 2 + k], mesh.uv[c.b[v] * 2 + k], c.t[v]) / 65535
    return { ...c, weld, joint, near, uv, size: ids.size, offset: 0.055 + n * 0.015 }
  })
  const skinIndex = uncovered(index, ref, edges.map((edge, n) => (x, y, z) => edge(x, y, z) + (n ? 0 : 0.3)))
  return { garments, skinIndex }
}

const spread = (small, weld) => {
  const out = new Float32Array(weld.length * 3)
  for (let v = 0; v < weld.length; v++) for (let k = 0; k < 3; k++) out[v * 3 + k] = small[weld[v] * 3 + k]
  return out
}

/** Nur Knochen, ohne Glätten: schnell, zum Messen und Ziehen */
export const roughSkin = (me, solved) => plain(me.rest, me.weights, me.bones, boneMatrices(me.sk, solved))

/** Haut und Kleidung für eine gelöste Haltung. ``flex``: Beugung der Ellbogen (0 bis 1) je Seite.
 * ``fine`` glättet Schultern, Hüfte und Stoff (langsam); ohne ist es die Vorschau beim Ziehen. */
export function deform(me, solved, flex, fine) {
  const rest = me.rest.slice()
  for (let k = 0; k < rest.length; k += 3) {
    const f = rest[k] > 0 ? flex.L : flex.R
    for (let i = 0; i < 3; i++) rest[k + i] += me.swell[k + i] * f
  }
  let p = plain(rest, me.weights, me.bones, boneMatrices(me.sk, solved))
  if (fine) p = ironed(rest, smooth(rest, p, me.joint, me.near, me.mask, 90), me.near, me.mask, 60)
  const n = normals(p, me.joint)
  const parts = [{ p: spread(p, me.welded), n: spread(n, me.welded) }]
  for (const c of me.garments) {
    let q = new Float32Array(c.size * 3)
    const out = new Float32Array(c.size * 3)
    for (let v = 0; v < c.a.length; v++) for (let k = 0; k < 3; k++) {
      const a = me.welded[c.a[v]] * 3 + k, b = me.welded[c.b[v]] * 3 + k
      out[c.weld[v] * 3 + k] = mix(n[a], n[b], c.t[v])
      q[c.weld[v] * 3 + k] = mix(p[a], p[b], c.t[v]) + out[c.weld[v] * 3 + k] * c.offset
    }
    if (fine) {
      // Falten glatt ziehen; nach innen darf der Stoff dabei nicht, sonst blitzt Haut durch
      const tight = q
      q = relax(q, c.near, 30)
      for (let k = 0; k < q.length; k += 3) {
        const inward = (tight[k] - q[k]) * out[k] + (tight[k + 1] - q[k + 1]) * out[k + 1] + (tight[k + 2] - q[k + 2]) * out[k + 2]
        if (inward > 0) for (let i = 0; i < 3; i++) q[k + i] += out[k + i] * inward
      }
    }
    parts.push({ p: spread(q, c.weld), n: spread(normals(q, c.joint), c.weld) })
  }
  const h = me.sk.at.head
  return { points: p, parts, eye: { at: solved.P[h].clone(), turn: solved.Q[h].clone() } }
}
