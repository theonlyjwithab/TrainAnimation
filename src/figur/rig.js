// Haltung aus Vorgaben je Gliedmaße rechnen (inverse Kinematik). Alles richtet sich nach den
// Gelenkpunkten der gewählten Figur, feste Längen kommen nicht vor.
import { Matrix4, Quaternion, Vector3 } from 'three'

export const v3 = (a) => (a.isVector3 ? a.clone() : new Vector3(...a))
const RAD = Math.PI / 180
export const turn = (axis, degrees) =>
  new Quaternion().setFromAxisAngle(v3(axis).normalize(), degrees * RAD)
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

/** Achsen aus Hauptrichtung ``u`` und ungefährer zweiter Richtung ``w`` */
function frame(u, w) {
  const a = u.clone().normalize()
  const b = w.clone().addScaledVector(a, -w.dot(a)).normalize()
  return new Matrix4().makeBasis(a, b, a.clone().cross(b))
}
/** Drehung, die (u, w) auf (u2, w2) legt */
export const carry = (u, w, u2, w2) =>
  new Quaternion().setFromRotationMatrix(frame(u2, w2).multiply(frame(u, w).transpose()))
/** Anteil der Drehung ``q`` um die Achse ``u``, im Bogenmaß */
function twist(q, u) {
  const t = 2 * Math.atan2(q.x * u.x + q.y * u.y + q.z * u.z, q.w)
  return Math.atan2(Math.sin(t), Math.cos(t))
}

/** Gelenkpunkte der Figur, ergänzt um einen Zehenknochen je Fuß */
export function skeleton(figure, sex, shapes = []) {
  const bones = figure.bones.map((b) => ({ ...b }))
  const heads = figure.figures[sex].heads.map((h) => new Vector3(...h))
  for (const [name, amount] of shapes)
    figure.figures[sex].morphs[name].forEach((d, i) => heads[i].addScaledVector(v3(d), amount))
  for (const s of ['.L', '.R']) {
    const foot = bones.findIndex((b) => b.name === 'foot' + s)
    bones.push({ name: 'toe' + s, parent: foot })
    heads.push(heads[foot].clone()) // Lage folgt aus dem Netz, siehe placeToes
  }
  const at = Object.fromEntries(bones.map((b, i) => [b.name, i]))
  const H = (name) => heads[at[name]]
  return { bones, heads, at, H, size: measure(H) }
}

/** Körpermaße, nach denen sich die Haltungen richten */
export function measure(H) {
  const gap = (a, b) => H(a).distanceTo(H(b))
  return {
    thigh: gap('upperleg01.L', 'lowerleg01.L'), shin: gap('lowerleg01.L', 'foot.L'),
    upperarm: gap('upperarm01.L', 'lowerarm01.L'), forearm: gap('lowerarm01.L', 'wrist.L'),
    hips: H('upperleg01.L').x * 2, shoulders: H('upperarm01.L').x * 2,
    trunk: H('upperarm01.L').y - H('upperleg01.L').y,
  }
}

/** Zehengrundgelenk aus der Form des Fußes: gut zwei Drittel der Strecke Knöchel bis Zehenspitze */
export function placeToes(sk, rest, isFoot) {
  for (const [s, sign] of [['.L', 1], ['.R', -1]]) {
    const foot = sk.H('foot' + s)
    let tip = -Infinity, sole = Infinity
    for (let v = 0; v < rest.length / 3; v++) if (isFoot(v, s)) {
      tip = Math.max(tip, rest[v * 3 + 2])
      sole = Math.min(sole, rest[v * 3 + 1])
    }
    sk.sole = foot.y - sole
    sk.toe = 0.2
    sk.heads[sk.at['toe' + s]].set(foot.x + 0.15 * sign, sole + sk.toe + 0.06, foot.z + (tip - foot.z) * 0.68)
  }
}

const FLAT = [[2, 4, 6], [2, 4, 6], [2, 4, 6], [2, 4, 6]]
const LOOSE = [[22, 42, 58], [26, 48, 64], [30, 52, 70], [34, 56, 74]]
const HANDS = { flat: FLAT, loose: LOOSE }
const THUMB = [[0.86, 0.22, 0.5], [0.72, -0.35, 0.6], [0.3, -0.9, 0.3]]
/** Halbe Dicke von Finger und Handteller (Einheiten der Figur) */
const FINGER = 0.075
const PALM = 0.13

/** Achsen der Hand in Grundhaltung: zu den Fingern, zum Zeigefinger, aus der Handfläche heraus */
export function handAxes(sk, side) {
  const h = (n) => sk.H(`${n}.${side}`)
  const fw = h('finger3-1').clone().sub(h('wrist')).normalize()
  const ra = h('finger2-1').clone().sub(h('finger5-1'))
  ra.addScaledVector(fw, -ra.dot(fw)).normalize()
  return { fw, ra, pa: fw.clone().cross(ra).multiplyScalar(side === 'L' ? 1 : -1) }
}

/** Griff mit Halbmesser ``r`` in der Hand: Mitte (Grundhaltung) und Beugung je Fingerglied. Jedes
 * Glied legt sich als Tangente an den Griff, deshalb passt es zu jeder Hand und jeder Griffstärke. */
export function wrap(sk, side, r) {
  const h = (n) => sk.H(`${n}.${side}`)
  const { fw, ra, pa } = handAxes(sk, side)
  const centre = new Vector3()
  for (const f of [2, 3, 4, 5]) centre.addScaledVector(h(`finger${f}-1`), 0.25)
  centre.addScaledVector(pa, PALM + r).addScaledVector(fw, 0.02)
  const R = r + FINGER
  const curl = [2, 3, 4, 5].map((f) => {
    const joint = h(`finger${f}-1`).clone().sub(centre)
    let x = joint.dot(fw), y = joint.dot(pa), last = 0
    return [1, 2, 3].map((j) => {
      const length = j < 3 ? h(`finger${f}-${j + 1}`).distanceTo(h(`finger${f}-${j}`)) : 0
      let to = Math.atan2(-y, -x)
      if (to < last - 0.6) to += 2 * Math.PI
      let angle = to - Math.asin(Math.min(1, R / Math.hypot(x, y)))
      angle = Math.min(last + 1.9, Math.max(last, angle))
      x += Math.cos(angle) * length
      y += Math.sin(angle) * length
      last = angle
      return angle / RAD
    })
  })
  // Daumen: feste Grundrichtung, aber jedes Glied endet außen am Griff statt darin
  const point = h('finger1-1').clone()
  const thumb = THUMB.map(([a, b, c], i) => {
    const length = i < 2 ? h(`finger1-${i + 2}`).distanceTo(h(`finger1-${i + 1}`)) : h('finger1-3').distanceTo(h('finger1-2'))
    const next = fw.clone().multiplyScalar(a).addScaledVector(ra, b).addScaledVector(pa, c).normalize()
      .multiplyScalar(length).add(point)
    const out = next.clone().sub(centre)
    out.addScaledVector(ra, -out.dot(ra))
    const gap = R + 0.03 - out.length()
    if (gap > 0) next.addScaledVector(out.normalize(), gap)
    const to = next.clone().sub(point).normalize()
    point.addScaledVector(to, length)
    return to
  })
  return { centre, axis: ra, curl, thumb }
}

/**
 * ``spec``: at (Lage der Hüftmitte), pitch/yaw (Becken), spine/neck (Beugung nach vorne, gesamt),
 * arm/leg je Seite oder für beide (dann gespiegelt). Ein Arm hat entweder ein Ziel für die Hand
 * (hand, pole) oder Richtungen (upper, fore, roll, wrist); x zeigt dabei immer nach außen. Rückgabe: Drehung und Lage je Knochen (Welt).
 */
export function solve(sk, spec) {
  const { bones, heads, at, H } = sk
  const Q = []
  const P = []
  const hip = H('upperleg01.L').clone().setX(0)
  const base = turn(Y, spec.yaw ?? 0).multiply(turn(X, spec.pitch ?? 0))
  const memo = {}
  bones.forEach(({ name, parent }, i) => {
    const Rp = parent < 0 ? new Quaternion() : Q[parent]
    P[i] =
      parent < 0
        ? v3(spec.at).add(heads[i].clone().sub(hip).applyQuaternion(base))
        : heads[i].clone().sub(heads[parent]).applyQuaternion(Rp).add(P[parent])
    Q[i] = rotation(name, Rp, P[i], i)
  })

  function rotation(name, Rp, here) {
    if (name === 'root') return base.clone()
    if (/^spine/.test(name)) return Rp.clone().multiply(turn(X, (spec.spine ?? 0) / 5))
    if (/^neck|^head/.test(name)) return Rp.clone().multiply(turn(X, (spec.neck ?? 0) / 4))
    const side = name.slice(-1)
    const s = side === 'L' ? 1 : -1
    const part = name.slice(0, -2)
    const own = (a) => new Vector3(a[0] * s, a[1], a[2])
    const h = (n) => H(`${n}.${side}`)
    const arm = spec['arm' + side] ?? spec.arm
    const leg = spec['leg' + side] ?? spec.leg
    const m = (memo[side] ??= {})

    /** Zwei Glieder: Ziel und Richtung, in die Ellbogen oder Knie zeigt */
    const limb = (first, second, end, restPole, goal, pole) => {
      const u0 = h(second).clone().sub(h(first))
      const l0 = h(end).clone().sub(h(second))
      const a = u0.length()
      const b = l0.length()
      const way = goal.clone().sub(here)
      const L = Math.min(way.length(), (a + b) * 0.9995)
      way.normalize()
      const p = pole.clone().addScaledVector(way, -pole.dot(way)).normalize()
      const c = (a * a + L * L - b * b) / (2 * a * L)
      const u = way.clone().multiplyScalar(c).addScaledVector(p, Math.sqrt(Math.max(0, 1 - c * c)))
      const l = way.clone().multiplyScalar(L).addScaledVector(u, -a).normalize()
      const n = way.clone().cross(p)
      const n0 = u0.clone().cross(restPole)
      return { u, l, first: carry(u0, n0, u, n), second: carry(l0, n0, l, n) }
    }

    if (part === 'clavicle' || part === 'shoulder01') {
      const [lift, fore] = arm.shoulder ?? [0, 0]
      return Rp.clone().multiply(turn(Z, (lift / 2) * s)).multiply(turn(Y, (-fore / 2) * s))
    }
    if (part === 'upperarm01') {
      const u0 = h('lowerarm01').clone().sub(h('upperarm01'))
      const l0 = h('wrist').clone().sub(h('lowerarm01'))
      const restPole = l0.clone().negate()
      const goal = arm.upper
        ? here.clone()
            .addScaledVector(own(arm.upper).applyQuaternion(base).normalize(), u0.length())
            .addScaledVector(own(arm.fore).applyQuaternion(base).normalize(), l0.length())
        : arm.handLocal
        ? own(arm.handLocal).applyQuaternion(base).add(here)
        : own(arm.hand)
      const pole = arm.upper ? own(arm.upper).applyQuaternion(base) : own(arm.pole)
      m.arm = limb('upperarm01', 'lowerarm01', 'wrist', restPole, goal, pole)
      // Verdrehung des Oberarms auf seine zwei Knochen verteilen
      const swing = new Quaternion().setFromUnitVectors(
        u0.clone().applyQuaternion(Rp).normalize(), m.arm.u).multiply(Rp)
      const rest = twist(m.arm.first.clone().multiply(swing.clone().invert()), m.arm.u)
      return turn(m.arm.u, (rest * 0.45) / RAD).multiply(swing)
    }
    if (part === 'upperarm02') return m.arm.first
    if (part === 'lowerarm01' || part === 'lowerarm02') {
      if (part === 'lowerarm01') return m.arm.second
      const share = twist(palm().multiply(m.arm.second.clone().invert()), m.arm.l)
      return turn(m.arm.l, (share * 0.5) / RAD).multiply(m.arm.second)
    }
    function palm() {
      const { fw, pa } = handAxes(sk, side)
      if (!arm.upper) return carry(fw, pa, own(arm.fingers), own(arm.palm))
      const { fingers, face } = handFrom(arm)
      return carry(fw, pa, own(fingers.toArray()).applyQuaternion(base), own(face.toArray()).applyQuaternion(base))
    }
    if (part === 'wrist') return (m.hand = palm())
    if (part.startsWith('metacarpal')) return Rp.clone()
    if (part.startsWith('finger')) {
      const f = +part[6]
      const j = +part[8]
      const { fw, ra, pa } = handAxes(sk, side)
      const seg = j < 3
        ? h(`finger${f}-${j + 1}`).clone().sub(h(`finger${f}-${j}`))
        : h(`finger${f}-3`).clone().sub(h(`finger${f}-2`))
      seg.normalize()
      const shape = arm.grip ?? 'loose'
      if (f === 1) {
        if (shape === 'loose') return m.hand.clone()
        if (shape === 'flat') {
          // Daumen in die Ebene der Handfläche legen
          const to = seg.clone().addScaledVector(pa, 0.12 - seg.dot(pa)).normalize()
          return m.hand.clone().multiply(new Quaternion().setFromUnitVectors(seg, to))
        }
        return m.hand.clone().multiply(new Quaternion().setFromUnitVectors(seg, shape[side].thumb[j - 1]))
      }
      const flat = seg.clone().addScaledVector(ra, -seg.dot(ra) * 0.8).normalize()
      const rest = Math.atan2(flat.dot(pa), flat.dot(fw)) / RAD
      return m.hand.clone()
        .multiply(turn(fw.clone().cross(pa), (typeof shape === 'object' ? shape[side].curl : HANDS[shape])[f - 2][j - 1] - rest))
        .multiply(new Quaternion().setFromUnitVectors(seg, flat))
    }
    if (part === 'pelvis') return Rp.clone()
    if (part === 'upperleg01') {
      const goal = leg.ankleLocal
        ? own(leg.ankleLocal).applyQuaternion(base).add(here)
        : own(leg.ankle)
      const pole = leg.poleLocal ? own(leg.poleLocal).applyQuaternion(base) : own(leg.pole)
      m.leg = limb('upperleg01', 'lowerleg01', 'foot', new Vector3(0.12 * s, 0, 1), goal, pole)
      return m.leg.first
    }
    if (part === 'upperleg02') return m.leg.first
    if (part === 'lowerleg01' || part === 'lowerleg02') return m.leg.second
    if (part === 'foot') return turn(Y, (leg.out ?? 6) * s).multiply(turn(X, leg.heel ?? 0))
    if (part === 'toe')
      return turn(Y, (leg.out ?? 6) * s).multiply(turn(X, leg.toe ?? leg.heel ?? 0))
    return Rp.clone()
  }
  return { Q, P }
}

/**
 * Richtung der Finger und der Handfläche aus dem Arm (x nach außen). ``roll`` dreht den Unterarm:
 * 0 = Handfläche zeigt in Beugerichtung (beim Curl zur Schulter), 90 = Hammergriff, 180 = Obergriff.
 * ``wrist`` beugt das Handgelenk zur Handfläche hin.
 */
export function handFrom({ upper, fore, roll = 0, wrist = 0 }) {
  const l = v3(fore).normalize()
  const bend = v3(upper).normalize().negate()
  bend.addScaledVector(l, -bend.dot(l)).normalize()
  const face = bend.clone().multiplyScalar(Math.cos(roll * RAD))
    .addScaledVector(l.clone().cross(bend), Math.sin(roll * RAD))
  const c = Math.cos(wrist * RAD), n = Math.sin(wrist * RAD)
  return {
    fingers: l.clone().multiplyScalar(c).addScaledVector(face, n),
    face: face.multiplyScalar(c).addScaledVector(l, -n),
  }
}
