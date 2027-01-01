// Verformt den Körper auf dem Prozessor. ``plain`` ist das bisherige Verfahren (jeder Punkt folgt
// höchstens vier Knochen). ``smooth`` glättet danach und trägt die Feinheiten der Grundform wieder
// auf („Delta Mush“): Das verteilt Knicke an Hüfte und Schulter auf eine größere Fläche.
import { Matrix4, Vector3 } from 'three'

export function neighbours(index, count) {
  const sets = Array.from({ length: count }, () => [])
  const add = (a, b) => { if (a !== b && !sets[a].includes(b)) sets[a].push(b) }
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = index[t + k], b = index[t + ((k + 1) % 3)]
      add(a, b); add(b, a)
    }
  const start = new Uint32Array(count + 1)
  sets.forEach((s, i) => (start[i + 1] = start[i] + s.length))
  return { start, list: Uint32Array.from(sets.flat()) }
}

/** Punkte zu ihren Nachbarn ziehen; ``mask`` je Punkt 0 bis 1. Punkte mit 0 kosten keine Zeit. */
export function relax(p, near, times, mask, strength = 0.5) {
  const count = near.start.length - 1
  const active = []
  for (let v = 0; v < count; v++)
    if ((!mask || mask[v] > 0) && near.start[v + 1] > near.start[v]) active.push(v)
  let from = p.slice()
  let to = p.slice()
  for (let n = 0; n < times; n++) {
    for (let i = 0; i < active.length; i++) {
      const v = active[i], at = v * 3
      const a = near.start[v], b = near.start[v + 1]
      const f = strength * (mask ? mask[v] : 1)
      let x = 0, y = 0, z = 0
      for (let k = a; k < b; k++) {
        const o = near.list[k] * 3
        x += from[o]; y += from[o + 1]; z += from[o + 2]
      }
      const g = f / (b - a)
      to[at] = from[at] * (1 - f) + x * g
      to[at + 1] = from[at + 1] * (1 - f) + y * g
      to[at + 2] = from[at + 2] * (1 - f) + z * g
    }
    const old = from
    from = to
    to = old
  }
  return from
}

export function normals(p, index) {
  const n = new Float32Array(p.length)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3
    const x1 = p[b] - p[a], y1 = p[b + 1] - p[a + 1], z1 = p[b + 2] - p[a + 2]
    const x2 = p[c] - p[a], y2 = p[c + 1] - p[a + 1], z2 = p[c + 2] - p[a + 2]
    const x = y1 * z2 - z1 * y2, y = z1 * x2 - x1 * z2, z = x1 * y2 - y1 * x2
    for (const o of [a, b, c]) { n[o] += x; n[o + 1] += y; n[o + 2] += z }
  }
  for (let k = 0; k < n.length; k += 3) {
    const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1
    n[k] /= l; n[k + 1] /= l; n[k + 2] /= l
  }
  return n
}

/** Eine Tangente je Punkt: Richtung zum ersten Nachbarn, quer zur Normalen */
function axes(p, n, near, v, out) {
  const at = v * 3, o = near.list[near.start[v]] * 3
  const nx = n[at], ny = n[at + 1], nz = n[at + 2]
  let x = p[o] - p[at], y = p[o + 1] - p[at + 1], z = p[o + 2] - p[at + 2]
  const d = x * nx + y * ny + z * nz
  x -= d * nx; y -= d * ny; z -= d * nz
  const l = Math.hypot(x, y, z) || 1
  x /= l; y /= l; z /= l
  out[0] = x; out[1] = y; out[2] = z
  out[3] = ny * z - nz * y; out[4] = nz * x - nx * z; out[5] = nx * y - ny * x
  out[6] = nx; out[7] = ny; out[8] = nz
}

export function boneMatrices(sk, { Q, P }) {
  const one = new Vector3(1, 1, 1)
  return Q.map((q, i) =>
    new Matrix4().compose(P[i], q, one)
      .multiply(new Matrix4().makeTranslation(sk.heads[i].clone().negate())).elements)
}

/** ``weights``: je Punkt ein Streifen von Anteilen, ein Wert je Knochen */
export function plain(rest, weights, bones, matrices) {
  const out = new Float32Array(rest.length)
  for (let v = 0, at = 0; at < rest.length; v++, at += 3) {
    const x = rest[at], y = rest[at + 1], z = rest[at + 2]
    for (let k = v * bones; k < (v + 1) * bones; k++) {
      const w = weights[k]
      if (!w) continue
      const m = matrices[k - v * bones]
      out[at] += w * (m[0] * x + m[4] * y + m[8] * z + m[12])
      out[at + 1] += w * (m[1] * x + m[5] * y + m[9] * z + m[13])
      out[at + 2] += w * (m[2] * x + m[6] * y + m[10] * z + m[14])
    }
  }
  return out
}

export function smooth(rest, posed, index, near, mask, times) {
  const r = relax(rest, near, times, mask)
  const s = relax(posed, near, times, mask)
  const rn = normals(r, index), sn = normals(s, index)
  const A = new Float32Array(9), B = new Float32Array(9)
  const out = s.slice()
  for (let v = 0, at = 0; at < rest.length; v++, at += 3) {
    if (!mask[v] || near.start[v] === near.start[v + 1]) continue
    axes(r, rn, near, v, A); axes(s, sn, near, v, B)
    const x = rest[at] - r[at], y = rest[at + 1] - r[at + 1], z = rest[at + 2] - r[at + 2]
    for (let i = 0; i < 3; i++) {
      const d = A[i * 3] * x + A[i * 3 + 1] * y + A[i * 3 + 2] * z
      for (let k = 0; k < 3; k++) out[at + k] += B[i * 3 + k] * d
    }
  }
  return out
}

/** Gestauchte Stellen (Achsel, Leiste) zusätzlich glätten, sonst wirft die Oberfläche dort Falten */
export function ironed(rest, posed, near, mask, times) {
  const squeezed = new Float32Array(mask.length)
  const length = (p, a, b) => Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2])
  for (let v = 0; v < mask.length; v++) {
    let now = 0, before = 0
    for (let k = near.start[v]; k < near.start[v + 1]; k++) {
      now += length(posed, v * 3, near.list[k] * 3)
      before += length(rest, v * 3, near.list[k] * 3)
    }
    const t = Math.min(1, Math.max(0, (0.9 - now / (before || 1)) / 0.4))
    squeezed[v] = t
  }
  // Maske selbst weich auslaufen lassen
  let soft = squeezed
  for (let n = 0; n < 12; n++) {
    const next = new Float32Array(soft.length)
    for (let v = 0; v < soft.length; v++) {
      const a = near.start[v], b = near.start[v + 1]
      let sum = 0
      for (let k = a; k < b; k++) sum += soft[near.list[k]]
      next[v] = b > a ? 0.4 * soft[v] + (0.6 * sum) / (b - a) : 0
    }
    soft = next
  }
  return relax(posed, near, times, soft.map((v, i) => Math.min(1, v * 1.6) * mask[i]))
}
