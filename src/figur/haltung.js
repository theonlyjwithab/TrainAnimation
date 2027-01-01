// Macht aus einer Übung die Knochen der gewählten Figur: Füße stehen am Boden, Geräte liegen in der
// Hand und stoßen nirgends an. Alles in Maßen der Figur, damit es bei anderem Körperbau weiter passt.
import { Matrix4, Quaternion, Vector3 } from 'three'
import { armAngles, armFrom, barOf, poseAt } from '../kern/uebung.js'
import { normals } from './deform.js'
import { roughSkin } from './koerper.js'
import { BAR_RADIUS, benchHeight, footPoint, gripFor, own, seatHeight, specFor } from './pose.js'
import { solve, turn as rotation } from './rig.js'

/** Kurzhantel in Einheiten der Figur (eine entspricht etwa 10 cm) */
export const DUMBBELL = { grip: 0.155, inner: 0.7, outer: 1.32, head: 0.52 }

/** Lage der Kurzhantel in der Hand; ihre Achse ist die y-Achse, wie bei Zylindern in three.js */
function heldAt(me, solved, side) {
  const g = gripFor(me.sk, DUMBBELL.grip)[side]
  const w = me.sk.at['wrist.' + side]
  const turn = solved.Q[w].clone()
  const at = g.centre.clone().sub(me.sk.heads[w]).applyQuaternion(turn).add(solved.P[w])
  return { at, turn: turn.multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), g.axis)) }
}

/** Wie tief der Körper in der Hantel steckt (kleiner als 0: Abstand) */
function depth(me, points, held) {
  const into = new Matrix4().compose(held.at, held.turn, new Vector3(1, 1, 1)).invert()
  const v = new Vector3()
  let worst = -Infinity
  for (const w of me.trunk) {
    v.fromArray(points, w * 3)
    if (v.distanceToSquared(held.at) > 6) continue
    v.applyMatrix4(into)
    const r = Math.hypot(v.x, v.z)
    worst = Math.max(worst, Math.min(DUMBBELL.head - r, DUMBBELL.outer - Math.abs(v.y)))
  }
  return worst
}

/** Abstand der Hantel zur Mitte vor dem Körper: Dort käme ihr die andere entgegen */
function toMiddle(held, side) {
  const axis = Math.abs(new Vector3(0, 1, 0).applyQuaternion(held.turn).x)
  return (side === 'L' ? 1 : -1) * held.at.x - axis * DUMBBELL.outer - Math.sqrt(1 - Math.min(1, axis * axis)) * DUMBBELL.head
}

/** Stellen der Bewegung, an denen die Hantel frei sein muss, je Endstellung */
const NEAR = { start: [0, 0.05, 0.1, 0.15, 0.2, 0.3], end: [1, 0.9, 0.8, 0.7] }

/** Oberarm in beiden Endstellungen so weit abspreizen, bis die Hantel auf dem ganzen Weg frei ist;
 * Hand und Unterarm schwenken mit */
function clear(me, exercise) {
  const fitted = { ...exercise, poses: { start: { ...exercise.poses.start }, end: { ...exercise.poses.end } } }
  // Rumpf und Beine hängen nicht von den Armen ab, also je Stelle nur einmal rechnen
  const body = new Map()
  const points = (t, solved) => body.get(t) ?? body.set(t, roughSkin(me, solved)).get(t)
  for (const at of ['start', 'end']) for (const side of ['L', 'R']) {
    const key = 'arm' + side
    const original = exercise.poses[at][key]
    if (original.hand) continue // festgehaltene Hand bleibt, wo sie ist
    const a = armAngles(original)
    const holds = (arm, ok) => {
      fitted.poses[at][key] = arm
      return NEAR[at].every((t) => {
        const solved = solve(me.sk, specFor(me.sk, poseAt(fitted, t), gripFor(me.sk, DUMBBELL.grip)))
        return ok(t, solved, heldAt(me, solved, side))
      })
    }
    /** Kleinste Änderung bis ``most`` Grad, mit der die Bedingung ``ok`` gilt */
    const least = (arm, most, ok) => {
      if (holds(arm(0), ok)) return 0
      let low = 0, high = most
      for (let i = 0; i < 6; i++) { const m = (low + high) / 2; if (holds(arm(m), ok)) high = m; else low = m }
      return high
    }
    // Erst Unterarm nach außen, bis sich die Hanteln vorne nicht treffen, dann Oberarm weg vom Körper
    const out = least((v) => (v ? armFrom({ ...a, armTwist: a.armTwist - v }) : original), 40, (t, _, held) => toMiddle(held, side) > 0.03)
    const arm = (v) => (v || out ? armFrom({ ...a, armTwist: a.armTwist - out, armSide: a.armSide + v }) : original)
    fitted.poses[at][key] = arm(least(arm, 40, (t, solved, held) => depth(me, points(t, solved), held) < -0.05))
  }
  return fitted
}

/** Abstand der Stange zu Kopf, Rumpf und Beinen (ab der Mitte der Stange) */
function barGap(me, points, at) {
  let d = Infinity
  for (const w of me.trunk) d = Math.min(d, Math.hypot(points[w * 3 + 1] - at.y, points[w * 3 + 2] - at.z))
  return d
}
/** Stange in den Händen so weit vom Körper weg, dass sie auf dem ganzen Weg frei ist: im Liegen nach
 * oben, sonst nach vorne */
function clearBar(me, exercise) {
  const fitted = { ...exercise, poses: { start: { ...exercise.poses.start }, end: { ...exercise.poses.end } } }
  const k = exercise.support === 'back' ? 0 : 1
  for (const [at, ts] of [['start', [0, 0.15, 0.3]], ['end', [1, 0.9, 0.8, 0.65, 0.5]]])
    for (let i = 0; i < 14; i++) {
      const short = Math.max(...ts.map((t) => {
        const spec = specFor(me.sk, poseAt(fitted, t))
        return BAR_RADIUS + 0.03 - barGap(me, roughSkin(me, solve(me.sk, spec)), spec.barAt)
      }))
      if (short <= 0) break
      const bar = [...fitted.poses[at].bar]
      bar[k] += Math.max(0.012, short / 7)
      fitted.poses[at] = { ...fitted.poses[at], bar }
    }
  return fitted
}

/** Messpunkte am Arm: Knochen, Anteil bis zum nächsten Gelenk, halbe Dicke. Der Oberarm darf leicht am Rumpf anliegen. */
const ARM = [['upperarm01', 'lowerarm01', 0.6, 0.35], ['upperarm01', 'lowerarm01', 0.8, 0.35],
  ...[0.5, 0.48, 0.42, 0.32, 0.25].map((thick, i) => ['lowerarm01', 'wrist', i / 4, thick])]
/** Kleinster Abstand des Arms zu Rumpf und Beinen; kleiner als 0: er steckt darin */
function armGap(me, solved, side) {
  const points = roughSkin(me, solved), out = normals(points, me.joint)
  const joint = (n) => solved.P[me.sk.at[`${n}.${side}`]]
  let gap = Infinity
  for (const [from, to, share, thick] of ARM) {
    const p = joint(from).clone().lerp(joint(to), share)
    let near = Infinity, at = 0
    for (const w of me.trunk) {
      const d = (points[w * 3] - p.x) ** 2 + (points[w * 3 + 1] - p.y) ** 2 + (points[w * 3 + 2] - p.z) ** 2
      if (d < near) { near = d; at = w * 3 }
    }
    const outside = (p.x - points[at]) * out[at] + (p.y - points[at + 1]) * out[at + 1] + (p.z - points[at + 2]) * out[at + 2] > 0
    gap = Math.min(gap, (outside ? 1 : -1) * Math.sqrt(near) - thick)
  }
  return gap
}
/** Stange auf dem Rücken: Ellbogen nach hinten schwenken, bis die Arme auf dem ganzen Weg neben dem Körper liegen */
function clearElbows(me, exercise) {
  const fitted = { ...exercise, poses: { start: { ...exercise.poses.start }, end: { ...exercise.poses.end } } }
  for (const side of ['L', 'R']) {
    let best = { gap: -Infinity, more: 0 }
    for (let more = 0; more <= 50; more += 10) {
      for (const at of ['start', 'end']) {
        const arm = exercise.poses[at]['arm' + side]
        fitted.poses[at]['arm' + side] = { ...arm, upper: new Vector3(...arm.upper).applyQuaternion(rotation([1, 0, 0], more)).toArray() }
      }
      const gap = Math.min(...[0, 0.5, 1].map((t) => armGap(me, solve(me.sk, specFor(me.sk, poseAt(fitted, t))), side)))
      if (gap > best.gap + 0.01) best = { gap, more, poses: structuredClone(fitted.poses) }
      if (gap > 0) break
    }
    fitted.poses = best.poses
  }
  return fitted
}

/** Übung an die Figur anpassen. Rückgabe: Funktion, die zur Stelle ``t`` die Knochen liefert. */
export function fitExercise(me, exercise) {
  const held = exercise.equipment.some((e) => e.type === 'kurzhantel')
  const bar = barOf(exercise)
  const fitted = held ? clear(me, exercise) : bar ? (bar.carried === 'back' ? clearElbows : clearBar)(me, exercise) : exercise
  const size = gearSizes(me.sk, fitted)
  return (t) => {
    const pose = poseAt(fitted, t)
    const spec = specFor(me.sk, pose, held ? gripFor(me.sk, DUMBBELL.grip) : 'loose')
    const solved = solve(me.sk, spec)
    const flex = {}
    for (const side of ['L', 'R']) {
      const [a, b, c] = ['upperarm01', 'lowerarm01', 'wrist'].map((n) => solved.P[me.sk.at[`${n}.${side}`]])
      const bend = b.clone().sub(a).angleTo(c.clone().sub(b)) * (180 / Math.PI)
      flex[side] = Math.max(0, Math.min(1, (bend - 20) / 100))
    }
    const gear = held ? ['L', 'R'].map((side) => ({ type: 'kurzhantel', ...heldAt(me, solved, side) })) : []
    for (const g of exercise.equipment) if (g.type !== 'kurzhantel')
      gear.push({ type: g.type, at: new Vector3(), turn: new Quaternion(), size: size[g.type], bar: spec.barAt })
    return { solved, flex, gear, barAt: spec.barAt }
  }
}
/** Maße der Geräte für diese Figur: Bank und Sitz richten sich nach ihren Beinen */
function gearSizes(sk, exercise) {
  const s = sk.size, sizes = {}
  const at = (t) => { const spec = specFor(sk, poseAt(exercise, t)); return { spec, P: solve(sk, spec).P } }
  const { spec, P } = at(0)
  const zs = P.map((p) => p.z)
  sizes.matte = { from: Math.min(...zs) - 1.2, to: Math.max(...zs) + (exercise.support === 'back' ? 1 : 1.6) }
  sizes.bank = exercise.support === 'back'
    ? { height: benchHeight(sk), from: -(s.trunk + 3.6), to: 1.1 }
    : exercise.support === 'seat' ? { height: seatHeight(sk), from: -5, to: 1.6 } : { height: benchHeight(sk), from: 3, to: 11 }
  const box = exercise.equipment.find((e) => e.type === 'box')
  if (box) sizes.box = { height: box.height / 10, at: box.forward / 10 }
  sizes.klimmzugstange = { height: spec.barAt?.y, half: Math.max(5, (s.shoulders / 2) * 2.4) }
  const top = Math.max(...[0, 1].map((t) => at(t).spec.barAt?.y ?? 0))
  sizes.latzug = { seat: seatHeight(sk), thigh: s.thigh, top: top + 2.2, z: at(0).spec.barAt?.z }
  return sizes
}

/** Zum Prüfen: wie tief steckt eine Hantel bei ``t`` im Körper, und wie weit rutschen die Füße */
export function inspect(me, exercise, t) {
  const { solved, gear, barAt } = fitExercise(me, exercise)(t)
  const held = gear.filter((g) => g.type === 'kurzhantel')
  const points = roughSkin(me, solved)
  const pose = poseAt(exercise, t)
  return {
    depth: Math.max(-9, ...held.map((h) => depth(me, points, h))),
    feet: ['L', 'R'].map((s) => solved.P[me.sk.at['foot.' + s]].distanceTo(own(footPoint(me.sk, pose, s), s))),
    bar: barAt && { gap: barGap(me, points, barAt), hands: ['L', 'R'].map((s) => {
      const g = gripFor(me.sk, BAR_RADIUS)[s], w = me.sk.at['wrist.' + s]
      const c = g.centre.clone().sub(me.sk.heads[w]).applyQuaternion(solved.Q[w]).add(solved.P[w])
      return Math.hypot(c.y - barAt.y, c.z - barAt.z)
    }) },
    low: points.reduce((m, v, i) => (i % 3 === 1 ? Math.min(m, v) : m), 9),
  }
}
