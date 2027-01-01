// Geräte als einfache eigene Formen. Maße in Einheiten der Figur (eine entspricht etwa 10 cm).
import { CylinderGeometry, Group, Mesh, Quaternion, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { DUMBBELL } from '../figur/haltung.js'
import { BAR_RADIUS } from '../figur/pose.js'

const UP = new Vector3(0, 1, 0)
/** Bausteine: legen Formen in eine Gruppe */
function kit(group) {
  const add = (geometry, material) => {
    const m = new Mesh(geometry, material)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    return m
  }
  return {
    /** Kasten: Breite, Höhe, Tiefe; Mitte */
    box: (w, h, d, x, y, z, material, round = 0.08) => {
      const m = add(new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1)), material)
      m.position.set(x, y, z)
      return m
    },
    /** Rohr von a nach b */
    tube: (a, b, r, material) => {
      const from = new Vector3(...a), way = new Vector3(...b).sub(from)
      const m = add(new CylinderGeometry(r, r, way.length(), 40), material)
      m.position.copy(from).addScaledVector(way, 0.5)
      m.quaternion.setFromUnitVectors(UP, way.normalize())
      return m
    },
  }
}

const BUILD = {
  kurzhantel(g, { light, dark }) {
    const { grip, inner, outer, head } = DUMBBELL, { tube } = kit(g)
    tube([0, -inner, 0], [0, inner, 0], grip, light)
    for (const s of [-1, 1]) {
      const l = outer - inner, mid = ((inner + outer) / 2) * s
      // Kanten leicht abgesetzt, damit die Scheibe im Dunkeln eine helle Linie bekommt
      tube([0, inner * s, 0], [0, outer * s, 0], head * 0.94, dark)
      tube([0, mid - l * 0.36, 0], [0, mid + l * 0.36, 0], head, dark)
      tube([0, mid - l / 2 - 0.02, 0], [0, mid + l / 2 + 0.02, 0], head * 0.45, light)
    }
  },
  langhantel(g, { light, dark }) {
    const { tube } = kit(g)
    tube([-6.9, 0, 0], [6.9, 0, 0], BAR_RADIUS, light)
    for (const s of [-1, 1]) {
      tube([5 * s, 0, 0], [5.14 * s, 0, 0], 0.3, light)
      tube([5.14 * s, 0, 0], [5.48 * s, 0, 0], 1.6, dark)
      tube([5.1 * s, 0, 0], [5.52 * s, 0, 0], 1.25, dark)
      tube([5.52 * s, 0, 0], [5.78 * s, 0, 0], 1.1, dark)
      tube([5.78 * s, 0, 0], [6.9 * s, 0, 0], 0.24, light)
    }
  },
  matte(g, { mat }, { from, to }) { kit(g).box(6.6, 0.16, to - from, 0, -0.08, (from + to) / 2, mat, 0.07) },
  bank(g, { light, dark }, { height, from, to }) {
    const { box } = kit(g), l = to - from
    box(2.9, 0.55, l, 0, height - 0.275, (from + to) / 2, dark, 0.2)
    box(0.5, 0.3, l * 0.82, 0, height - 0.68, (from + to) / 2, light)
    for (const z of [from + l * 0.14, to - l * 0.14]) {
      box(0.5, height - 0.6, 0.5, 0, (height - 0.6) / 2, z, light)
      box(3.2, 0.3, 0.5, 0, 0.15, z, light)
    }
  },
  box(g, { light, dark }, { height, at }) {
    const { box } = kit(g)
    box(5.4, height, 4.4, 0, height / 2, at, light, 0.12)
    box(5.5, 0.22, 4.5, 0, height - 0.1, at, dark, 0.08)
  },
  klimmzugstange(g, { light, dark }, { height, half }) {
    const { box, tube } = kit(g)
    tube([-half, height, 0], [half, height, 0], BAR_RADIUS, light)
    for (const s of [-1, 1]) {
      box(0.5, height + 0.5, 0.5, half * s, (height + 0.5) / 2, 0, light)
      box(0.6, 0.35, 6, half * s, 0.175, 0, dark)
    }
  },
  latzug(g, { light, dark }, { seat, thigh, top, z }) {
    const { box, tube } = kit(g), back = thigh + 3.4
    box(3, 0.5, 3.4, 0, seat - 0.25, -0.1, dark, 0.2)
    box(0.5, seat - 0.5, 0.5, 0, (seat - 0.5) / 2, 0, light)
    // Polster über den Oberschenkeln
    tube([-2.3, seat + 2.15, thigh * 0.62], [2.3, seat + 2.15, thigh * 0.62], 0.42, dark)
    box(0.35, 0.35, back - thigh * 0.62, 0, seat + 2.15, (back + thigh * 0.62) / 2, light)
    box(0.5, 0.35, back + 2.4, 0, 0.175, back / 2, light)
    box(4.4, 0.35, 0.6, 0, 0.175, -1, light)
    // Säule, Ausleger, Gewichte
    box(0.6, top, 0.6, 0, top / 2, back, light)
    box(0.5, 0.5, back - z + 0.6, 0, top - 0.25, (back + z) / 2, light)
    box(5, 0.4, 2, 0, 0.2, back + 1.3, light)
    for (let i = 0; i < 9; i++) box(2.6, 0.48, 1.3, 0, 0.9 + i * 0.52, back + 1.3, dark, 0.06)
    for (const x of [-0.8, 0.8]) tube([x, 0.3, back + 1.3], [x, top - 0.3, back + 1.3], 0.08, light)
    box(2.4, 0.35, 1.6, 0, top - 0.25, back + 1, light)
    tube([-0.15, top - 0.75, z], [0.15, top - 0.75, z], 0.5, dark)
    // Stange und Seil bewegen sich
    const bar = new Group(), moving = kit(bar)
    moving.tube([-4.2, 0, 0], [4.2, 0, 0], BAR_RADIUS, light)
    for (const s of [-1, 1]) moving.tube([4.15 * s, 0.02, 0], [5.3 * s, -0.55, 0], BAR_RADIUS, dark)
    moving.tube([0, 0, 0], [0, 0.6, 0], 0.1, dark)
    const rope = kit(g).tube([0, 0, 0], [0, 1, 0], 0.05, dark)
    g.add(bar)
    const pulley = new Vector3(0, top - 0.75, z)
    return (at) => {
      bar.position.copy(at)
      const from = at.clone().add(new Vector3(0, 0.6, 0)), way = pulley.clone().sub(from)
      rope.scale.y = way.length()
      rope.position.copy(from).addScaledVector(way, 0.5)
      rope.quaternion.copy(new Quaternion().setFromUnitVectors(UP, way.normalize()))
    }
  },
}

/** Gerät aufbauen. Rückgabe: Gruppe und ``place``, das sie an die Stelle eines Einzelbilds setzt. */
export function buildGear(type, size, materials) {
  const group = new Group()
  const move = BUILD[type](group, materials, size ?? {})
  return {
    group,
    place({ at, turn, bar }) {
      if (move) return move(bar)
      if (type === 'langhantel') return group.position.copy(bar)
      group.position.copy(at)
      group.quaternion.copy(turn)
    },
  }
}
