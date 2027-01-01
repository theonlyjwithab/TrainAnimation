// Schnitt der Kleidung für die 3D-Figur (docs/avatar.md): schneidet Hose und Oberteil aus dem Netz
// des Körpers. Gerechnet wird am Grundkörper, damit der Schnitt mit den Muskeln mitwächst.
type NormSex = 'm' | 'f'

type Point = readonly [number, number, number]
/** Abstand zum Rand der Kleidung, innen positiv */
export type Edge = (x: number, y: number, z: number) => number

export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function smoothstep(from: number, to: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Der Bund liegt hinten höher, damit er über dem Po sitzt; bei der Frau gleicht er die breitere
 * Hüfte aus. */
const shorts =
  (female: boolean, longer: number): Edge =>
  (x, y, z) => {
    const side = Math.abs(x)
    // Hände und Unterarme hängen auf Höhe der Hose
    if (side > 2.3 && y > 0.9) return -1
    const leg = -1.15 - longer + 0.18 * smoothstep(0.4, 2, side)
    const back = female ? mix(2.45, 2.08, smoothstep(0, 1.1, side)) : 2.3
    const waist = mix(back, 1.66, smoothstep(-0.35, 1, z))
    return Math.min(waist - y, y - leg)
  }

const top = (bottom: number): Edge => (x, y, z) => {
  const side = Math.abs(x)
  const front = smoothstep(0.35, 1.42, side)
  const back = mix(4.9, 6.7, smoothstep(0.2, 1.4, side))
  const neck = mix(back, mix(5, 6.7, front * front), smoothstep(-0.5, 0.7, z))
  // Haltungstest: unter der Achsel enger, darunter ganz um die Seite herum
  const arm = mix(1.68, 1.8, smoothstep(5.6, 5.0, y)) + 0.45 * smoothstep(4.4, 3.9, y)
  return Math.min(y - bottom, neck - y, arm - side)
}

/** Kleidungsstücke, von innen nach außen */
export const clothes = (sex: NormSex, longer = 0, bottom = 3.62): Edge[] =>
  sex === 'f' ? [shorts(true, longer), top(bottom)] : [shorts(false, longer)]

export interface Cut {
  /** Dreiecke aus den neuen Punkten */
  index: Uint32Array
  /** Jeder neue Punkt liegt zwischen zwei Punkten des Körpers, um ``t`` von ``a`` nach ``b``. */
  a: Uint32Array
  b: Uint32Array
  t: Float32Array
}

/** Alle Dreiecke innerhalb von ``edge``; die am Rand werden genau an ihm abgeschnitten. */
export function cutOut(index: Uint32Array, at: (vertex: number) => Point, edge: Edge): Cut {
  const inside = new Map<number, number>()
  const distance = (v: number) => {
    let d = inside.get(v)
    if (d === undefined) inside.set(v, (d = edge(...at(v))))
    return d
  }
  const points: [number, number, number][] = []
  const numbers = new Map<string, number>()
  const add = (a: number, b: number) => {
    const key = `${a} ${b}`
    let number = numbers.get(key)
    if (number === undefined) {
      numbers.set(key, (number = points.length))
      points.push([a, b, a === b ? 0 : crossing(at(a), at(b), edge)])
    }
    return number
  }
  const triangles: number[] = []
  for (let i = 0; i < index.length; i += 3) {
    const corners = [index[i], index[i + 1], index[i + 2]]
    const polygon: number[] = []
    corners.forEach((from, k) => {
      const to = corners[(k + 1) % 3]
      if (distance(from) > 0) polygon.push(add(from, from))
      // Immer von innen nach außen, damit Nachbarn denselben Punkt bekommen
      if (distance(from) > 0 !== distance(to) > 0)
        polygon.push(distance(from) > 0 ? add(from, to) : add(to, from))
    })
    for (let k = 2; k < polygon.length; k++) triangles.push(polygon[0], polygon[k - 1], polygon[k])
  }
  return {
    index: Uint32Array.from(triangles),
    a: Uint32Array.from(points, (p) => p[0]),
    b: Uint32Array.from(points, (p) => p[1]),
    t: Float32Array.from(points, (p) => p[2]),
  }
}

/** Wo der Rand die Strecke von ``a`` (innen) nach ``b`` (außen) schneidet, durch Halbieren */
function crossing(a: Point, b: Point, edge: Edge): number {
  let from = 0
  let to = 1
  for (let i = 0; i < 12; i++) {
    const t = (from + to) / 2
    if (edge(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)) > 0) from = t
    else to = t
  }
  return from
}

/** Dreiecke, die nicht weit unter der Kleidung liegen; die anderen blitzten an Falten durch. */
export function uncovered(index: Uint32Array, at: (vertex: number) => Point, edges: Edge[]) {
  const hidden = (v: number) => edges.some((edge) => edge(...at(v)) > 0.5)
  const known = new Map<number, boolean>()
  const covered = (v: number) => {
    if (!known.has(v)) known.set(v, hidden(v))
    return known.get(v)
  }
  const left: number[] = []
  for (let i = 0; i < index.length; i += 3)
    if (!(covered(index[i]) && covered(index[i + 1]) && covered(index[i + 2])))
      left.push(index[i], index[i + 1], index[i + 2])
  return Uint32Array.from(left)
}
