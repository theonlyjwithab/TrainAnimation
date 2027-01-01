// Haltung einer Übung in Maßen der Figur: Knochen ausrechnen, Hände und Füße an einen Punkt bewegen.
// Läuft ohne Netz und Grafik, also auch in Node: Editor und Server rechnen dadurch genau gleich.
import { Vector3 } from 'three'
import { armAngles, armFrom, barOf, JOINTS } from '../kern/uebung.js'
import { carry, handAxes, handFrom, solve, turn, v3, wrap } from './rig.js'

const RAD = Math.PI / 180
const limit = (v, a, b) => Math.min(b, Math.max(a, v))
const tidy = (v) => v.toArray().map((x) => +x.toFixed(4) + 0)
const bound = (name, v) => +limit(v, JOINTS[name].min, JOINTS[name].max).toFixed(1)
/** x zeigt in Übungen immer nach außen; R ist gespiegelt */
const own = (v, side) => (side === 'L' ? v.clone() : new Vector3(-v.x, v.y, v.z))

export const BAR_RADIUS = 0.14

/** Griffe sind je Hand und Stärke immer gleich, deshalb gemerkt */
export function gripFor(sk, r) {
  sk.grips ??= {}
  return (sk.grips[r] ??= { L: wrap(sk, 'L', r), R: wrap(sk, 'R', r) })
}

// Gespeicherte Punkte sind Anteile an Körpermaßen. Höhe 0 bleibt bei jeder Figur der Boden.
const legOf = ({ size: s }) => s.thigh + s.shin
const tall = (sk) => legOf(sk) + sk.size.trunk
const armOf = ({ size: s }) => s.upperarm + s.forearm
/** Abstände am Netz (form.js): Hüftgelenk zu Rücken und Sitzfläche, Handgelenk zur aufliegenden Hand und zum
 * Unterarm, Lage der Stange auf dem Rücken ab spine01 */
const facts = (sk) => sk.facts
export const benchHeight = (sk) => (sk.size.shin + sk.sole) * 0.85
export const seatHeight = (sk) => (sk.size.shin + sk.sole) * 0.97
const has = (setup, type) => setup.equipment.some((e) => e.type === type)
/** Haltung samt dem, was für die ganze Übung gilt */
export const posed = (e, p) => ({ ...e.poses[p], setup: { support: e.support, equipment: e.equipment } })
const onToes = ({ setup }) => setup.support === 'plank' || setup.support === 'forearms'

/** Bezugspunkt und Maßstab für Hände mit festem Ziel. Im Stütz zählt ab der Schulter bei fast
 * gestreckten Armen, damit die Hände bei jeder Figur unter den Schultern stehen. */
function handFrame(sk, pose) {
  const { size: s } = sk, x = s.shoulders / 2
  if (!onToes(pose)) return { origin: new Vector3(), scale: new Vector3(x, tall(sk), tall(sk)) }
  const low = pose.setup.support === 'forearms'
  const key = low ? 'refLow' : 'ref'
  sk[key] ??= (() => {
    const body = plank(sk, { ...pose, lift: 0.965, spine: 0, neck: 0 })
    return solve(sk, { ...body, arm: HANGING }).P[sk.at['upperarm01.L']].z
  })()
  return {
    origin: new Vector3(0, low ? facts(sk).forearm : facts(sk).palm, sk[key]),
    scale: new Vector3(x, tall(sk), low ? s.forearm : tall(sk)),
  }
}
const HANGING = { upper: [0, -1, 0], fore: [0, -1, 0.1] }

/** Stütz auf den Zehen: Körper gestreckt, Neigung so, dass die Schultern auf die gewünschte Höhe kommen */
function plank(sk, pose) {
  const { size: s } = sk, k = facts(sk)
  const height = pose.setup.support === 'forearms' ? k.forearm + s.upperarm * 0.995 : k.palm + armOf(sk) * pose.lift
  const leg = { ankleLocal: [(s.hips / 2) * (pose.footL.at[0] - 1), -legOf(sk) * 0.997, 0], poleLocal: [0.05, 0, 1], out: 0, heel: 64, toe: 4 }
  const spec = { at: [0, 0, 0], spine: pose.spine, neck: pose.neck, leg }
  let low = 35, high = 100, P
  for (let i = 0; i < 18; i++) {
    spec.pitch = (low + high) / 2
    P = solve(sk, { ...spec, arm: HANGING }).P
    if (P[sk.at['upperarm01.L']].y - P[sk.at['toe.L']].y + sk.toe > height) low = spec.pitch
    else high = spec.pitch
  }
  // Die Zehen stehen fest, der Körper dreht sich um sie
  const toe = P[sk.at['toe.L']]
  return { ...spec, at: [0, sk.toe - toe.y, -tall(sk) * 0.6 - toe.z] }
}

// --- Stange in den Händen -----------------------------------------------------------------------

/** Arm samt Hand bis zur Stange */
const reachOf = (sk) => armOf(sk) + 0.95
/** Richtung zur Stange und wie weit sich die Schulter dafür hebt (Grad) */
function toBar(sk, pose, bar) {
  const dx = (bar.width - 1) * sk.size.shoulders / 2, R = reachOf(sk)
  const v = new Vector3(0, pose.bar[0] * R, pose.bar[1] * R)
  const most = Math.sqrt(Math.max(0.1, (R * 0.985) ** 2 - dx * dx))
  if (v.length() > most) v.setLength(most)
  const full = v.clone().setX(dx), far = full.length() / R
  const up = new Vector3(0, 1, 0).applyQuaternion(turn([1, 0, 0], pitchOf(pose)))
  const raised = Math.acos(limit(-full.normalize().dot(up), -1, 1)) / RAD
  return { v, lift: limit((raised - 60) / 120, 0, 1) * 46 * limit((far - 0.3) / 0.6, 0, 1) }
}
const pitchOf = (pose) => pose.lean - (pose.setup.support === 'back' ? 90 : 0)

/** Wie schräg (Tangens) eine Hand die Stange höchstens fasst */
const TILT = 0.42
/** Arme so, dass beide Hände die Stange bei ``point`` (x nach außen) fassen */
function grasp(sk, body, arm, point, over, shoulder) {
  const grip = gripFor(sk, BAR_RADIUS), { fw, pa } = handAxes(sk, 'L'), w = sk.H('wrist.L')
  const pole = v3(arm.upper).applyQuaternion(turn([1, 0, 0], body.pitch)).toArray()
  const spec = { shoulder, pole, grip, hand: point.toArray(), fingers: [0, 1, 0], palm: [0, 0, 1] }
  // Hand liegt in Verlängerung des Unterarms; dessen Richtung hängt wieder von der Hand ab
  // Die Armknochen liegen nicht genau auf einer Linie; ``extra`` gleicht aus, was am Handgelenk fehlt
  const extra = new Vector3()
  let goal = null
  for (let i = 0; i < 8; i++) {
    const { P } = solve(sk, { ...body, arm: spec })
    if (goal) extra.add(goal.clone().sub(P[sk.at['wrist.L']])).clampLength(0, 0.25)
    const fore = P[sk.at['wrist.L']].clone().sub(P[sk.at['lowerarm01.L']])
    const flat = Math.hypot(fore.y, fore.z)
    // Schräg zur Stange greift die Hand nur ein Stück weit, den Rest knickt das Handgelenk
    fore.x = limit(fore.x, -flat * TILT, flat * TILT)
    if (flat > 0.2) {
      // Nur halb nachführen, sonst pendelt es bei manchen Körpermaßen hin und her
      fore.normalize()
      if (i) fore.add(v3(spec.fingers)).normalize()
      spec.fingers = fore.toArray()
      // Achse der Stange ist x; Obergriff: Zeigefinger innen, Untergriff: außen
      spec.palm = v3(spec.fingers).cross(new Vector3(over ? -1 : 1, 0, 0)).normalize().toArray()
    }
    const q = carry(fw, pa, v3(spec.fingers), v3(spec.palm))
    goal = point.clone().sub(grip.L.centre.clone().sub(w).applyQuaternion(q))
    spec.hand = goal.clone().add(extra).toArray()
  }
  return spec
}

const footAt = (sk, { at }) => new Vector3(at[0] * sk.size.hips / 2, sk.sole + at[1] * legOf(sk), at[2] * legOf(sk))

/** Knöchel (x nach außen): Bei gehobener Ferse dreht der Fuß um den Ballen, der bleibt stehen. */
function ankle(sk, foot) {
  const at = footAt(sk, foot)
  if (foot.heel <= 0) return at
  const ball = sk.H('toe.L').clone().sub(sk.H('foot.L'))
  const out = turn([0, 1, 0], foot.turn)
  return at.add(ball.clone().applyQuaternion(out)).sub(ball.applyQuaternion(turn([1, 0, 0], foot.heel)).applyQuaternion(out))
}
/** Höhe der Klimmzugstange: Füße bleiben auch bei gestreckten Beinen über dem Boden */
export const highBar = (sk) => (reachOf(sk) + sk.size.trunk + legOf(sk) + sk.sole) * 1.03
/** Hüfte geht beim Vorneigen so weit zurück, dass die Figur über den Füßen bleibt */
const balance = (sk, pose) => Math.sin(pose.lean * RAD) * sk.size.trunk * 0.45
const hipZ = (sk, pose) => pose.hipsForward * legOf(sk) - balance(sk, pose)
/** Füße, auf denen die Figur steht: der tiefste und alle auf gleicher Höhe */
function standing(pose) {
  const feet = [pose.footL, pose.footR]
  const low = Math.min(...feet.map((f) => f.at[1]))
  return feet.filter((f) => f.at[1] < low + 0.01)
}

const poleOf = (foot) => { const k = (foot.turn + foot.knee) * RAD; return [Math.sin(k), 0.3, Math.cos(k)] }
function legSpec(at, foot) {
  return {
    ankle: at.toArray(), pole: poleOf(foot), out: foot.turn, heel: foot.heel,
    // Zehen bleiben am Boden, wenn sich nur die Ferse hebt
    toe: foot.heel > 0 && foot.at[1] < 0.01 ? 0 : foot.heel,
  }
}
/** Hüfthöhe im Stand: so hoch, wie das am weitesten entfernte tragende Bein erlaubt */
function standHeight(sk, pose, z) {
  const leg = legOf(sk), length = leg * Math.min(pose.hips, 0.999)
  return Math.min(...standing(pose).map((f) => {
    const a = ankle(sk, f)
    return a.y + Math.sqrt(Math.max((leg * 0.15) ** 2, length ** 2 - (a.x - sk.size.hips / 2) ** 2 - (a.z - z) ** 2))
  }))
}

/** Vorgaben für ``solve`` aus einer Haltung (siehe ``posed`` und ``poseAt``) */
export function specFor(sk, pose, grip = 'loose') {
  const { support, equipment } = pose.setup, bar = barOf(pose.setup), k = facts(sk)
  let body
  if (onToes(pose)) body = plank(sk, pose)
  else {
    body = { at: [0, 0, 0], pitch: pitchOf(pose), spine: pose.spine, neck: pose.neck }
    if (support === 'stand') { const z = hipZ(sk, pose); body.at = [0, standHeight(sk, pose, z), z] }
    if (support === 'back') body.at = [0, (has(pose.setup, 'bank') ? benchHeight(sk) : 0) + k.back, 0]
    if (support === 'seat') body.at = [0, seatHeight(sk) + k.seat, 0]
    for (const s of ['L', 'R']) body['leg' + s] = legSpec(ankle(sk, pose['foot' + s]), pose['foot' + s])
  }
  const trunk = (shoulder = [0, 0]) => solve(sk, { ...body, arm: { ...HANGING, shoulder } }).P
  let barAt = null, arms
  if (bar) {
    const x = bar.width * sk.size.shoulders / 2, over = bar.grip !== 'under'
    let shoulder = [0, 0]
    if (bar.carried === 'back') {
      const { P, Q } = solve(sk, { ...body, arm: HANGING }), i = sk.at.spine01
      shoulder = [0, -24] // Schulterblätter zusammen, sonst müssten sich Ober- und Unterarm zu weit verdrehen
      barAt = new Vector3(0, ...k.rack).applyQuaternion(Q[i]).add(P[i])
    } else {
      const { v, lift } = toBar(sk, pose, bar)
      shoulder = [lift, 0]
      const from = trunk(shoulder)[sk.at['upperarm01.L']].clone().setX(0)
      if (support === 'hang') {
        // Die Stange hängt fest, der Körper bewegt sich
        barAt = new Vector3(0, highBar(sk), 0)
        body.at = barAt.clone().sub(v).sub(from).toArray()
      } else barAt = from.add(v)
    }
    if (support === 'hang') for (const s of ['L', 'R']) {
      const f = pose['foot' + s], leg = legOf(sk)
      body['leg' + s] = legSpec(new Vector3(f.at[0] * sk.size.hips / 2, body.at[1] + f.at[1] * leg, body.at[2] + f.at[2] * leg), f)
    }
    arms = ['L', 'R'].map((s) => grasp(sk, body, pose['arm' + s], barAt.clone().setX(x), over, shoulder))
  } else {
    const { origin, scale } = handFrame(sk, pose)
    arms = ['L', 'R'].map((s) => {
      const arm = pose['arm' + s]
      return arm.hand
        ? {
            hand: v3(arm.hand.at).multiply(scale).add(origin).toArray(), fingers: arm.hand.fingers, palm: arm.hand.face,
            pole: v3(arm.upper).applyQuaternion(turn([1, 0, 0], body.pitch)).toArray(), grip: onToes(pose) ? 'flat' : grip,
          }
        : { ...arm, grip }
    })
  }
  return { ...body, armL: arms[0], armR: arms[1], barAt, equipment }
}

const jointsOf = (sk, pose, side) => {
  const { P, Q } = solve(sk, specFor(sk, pose))
  const at = (n) => own(P[sk.at[`${n}.${side}`]], side)
  return { P, Q, shoulder: at('upperarm01'), elbow: at('lowerarm01'), wrist: at('wrist'), hip: at('upperleg01'), knee: at('lowerleg01'), ankle: at('foot') }
}

/** Neigung des Beckens, auf das sich die Richtungen der Arme beziehen */
const tilt = (sk, pose) => (onToes(pose) ? plank(sk, pose).pitch : pitchOf(pose))
const storeHand = (sk, pose, to) => {
  const { origin, scale } = handFrame(sk, pose)
  return tidy(to.clone().sub(origin).divide(scale))
}

/** Arm mit Richtungen so einstellen, dass das Handgelenk möglichst nah an ``goal`` kommt */
function aim(sk, pose, side, goal, pole) {
  const arm = pose['arm' + side], { upperarm: a, forearm: b } = sk.size
  const { shoulder } = jointsOf(sk, pose, side)
  const reach = (bend) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(bend * RAD))
  const way = goal.clone().sub(shoulder)
  const L = limit(way.length(), reach(JOINTS.elbow.max), reach(JOINTS.elbow.min))
  way.normalize()
  const p = pole.clone().addScaledVector(way, -pole.dot(way))
  if (p.length() < 1e-3) p.set(0, -0.3, -1).addScaledVector(way, -way.dot(new Vector3(0, -0.3, -1)))
  p.normalize()
  const c = (a * a + L * L - b * b) / (2 * a * L)
  const upper = way.clone().multiplyScalar(c).addScaledVector(p, Math.sqrt(Math.max(0, 1 - c * c)))
  const fore = way.multiplyScalar(L).addScaledVector(upper, -a)
  const back = turn([1, 0, 0], tilt(sk, pose)).invert()
  return limited({ ...arm, upper: tidy(upper.applyQuaternion(back)), fore: tidy(fore.applyQuaternion(back)) })
}
/** Arm in die Grenzen der Gelenke zurückholen */
function limited(arm) {
  const a = armAngles(arm)
  if (a.armForward < -115) a.armForward += 360 // Arm hinter dem Kopf, nicht hinter dem Rücken
  for (const k of Object.keys(a)) a[k] = bound(k, a[k])
  return armFrom(a)
}

/** Handgelenk nach ``to`` (x nach außen). Der Ellbogen bleibt in seiner bisherigen Beugeebene. */
export function moveHand(sk, pose, side, to) {
  const arm = pose['arm' + side]
  if (arm.hand) return { ...arm, hand: { ...arm.hand, at: storeHand(sk, pose, to) } }
  const base = turn([1, 0, 0], tilt(sk, pose))
  const upper = v3(arm.upper).applyQuaternion(base), plane = upper.clone().cross(v3(arm.fore).applyQuaternion(base)).normalize()
  const way = to.clone().sub(jointsOf(sk, pose, side).shoulder).normalize()
  return aim(sk, pose, side, to, way.cross(plane).addScaledVector(upper, 0.1))
}
/** Ellbogen in Richtung ``to`` schwenken; die Hand bleibt, wo sie ist */
export function moveElbow(sk, pose, side, to) {
  const { shoulder, wrist } = jointsOf(sk, pose, side)
  const pole = to.clone().sub(shoulder).normalize()
  const arm = pose['arm' + side]
  if (arm.hand || barOf(pose.setup)) return { ...arm, upper: tidy(pole.applyQuaternion(turn([1, 0, 0], tilt(sk, pose)).invert())) }
  return aim(sk, pose, side, wrist, pole)
}
/** Fuß versetzen: ``to`` ist das Sprunggelenk bei flachem Fuß */
export function moveFoot(sk, pose, side, to) {
  if (pose.setup.support === 'hang') {
    const [, y, z] = specFor(sk, pose).at
    const at = [limit(to.x / (sk.size.hips / 2), -1, 8), (to.y - y) / legOf(sk), (to.z - z) / legOf(sk)]
    const far = Math.hypot(at[1], at[2])
    if (far > 1) { at[1] /= far; at[2] /= far }
    return { ...pose['foot' + side], at: at.map((v) => +v.toFixed(4) + 0) }
  }
  const hip = new Vector3(sk.size.hips / 2, 0, pose.setup.support === 'stand' ? hipZ(sk, pose) : 0), leg = legOf(sk)
  const flat = new Vector3(to.x - hip.x, 0, to.z - hip.z)
  if (flat.length() > leg * 0.95) flat.setLength(leg * 0.95)
  const y = limit((to.y - sk.sole) / leg, 0, 1.2)
  const at = [limit((flat.x + hip.x) / (sk.size.hips / 2), -1, 8), y < 0.015 ? 0 : y, (flat.z + hip.z) / leg]
  return { ...pose['foot' + side], at: at.map((v) => +v.toFixed(4) + 0) }
}
/** Lage des flachen Fußes, von der aus gezogen wird */
export const footPoint = (sk, pose, side) =>
  pose.setup.support === 'hang' || onToes(pose) ? jointsOf(sk, pose, side).ankle : footAt(sk, pose['foot' + side])
/** Knie in Richtung ``to`` drehen */
export function moveKnee(sk, pose, side, to) {
  const foot = pose['foot' + side]
  const { hip, ankle: a } = jointsOf(sk, pose, side)
  const way = a.clone().sub(hip).normalize()
  const want = to.clone().sub(hip)
  want.addScaledVector(way, -want.dot(way)).normalize()
  let best = -Infinity, knee = foot.knee
  for (let k = JOINTS.knee.min; k <= JOINTS.knee.max; k++) {
    const t = (foot.turn + k) * RAD, p = new Vector3(Math.sin(t), 0.3, Math.cos(t))
    const score = p.addScaledVector(way, -p.dot(way)).normalize().dot(want)
    if (score > best) { best = score; knee = k }
  }
  return { ...foot, knee }
}
/** Hüfte heben, senken, vor und zurück; die Füße bleiben stehen. Im Hang zieht sich der Körper hoch,
 * im Stütz senkt er sich. Rückgabe: die geänderten Werte der Haltung. */
export function moveHips(sk, pose, to) {
  const leg = legOf(sk), { support } = pose.setup
  if (support === 'hang') {
    const [, y, z] = specFor(sk, pose).at
    return { bar: cleanBar([pose.bar[0] - (to.y - y) / reachOf(sk), pose.bar[1] - (to.z - z) / reachOf(sk)]) }
  }
  if (support === 'plank') {
    const now = specFor(sk, pose).at[1]
    // Schultern bewegen sich etwa im Verhältnis der Abstände von den Zehen
    return { lift: bound2('lift', pose.lift + ((to.y - now) * tall(sk)) / leg / armOf(sk)) }
  }
  if (support !== 'stand') throw new Error('Der Körper liegt hier fest auf')
  const hipsForward = bound2('hipsForward', (to.z + balance(sk, pose)) / leg)
  const z = hipZ(sk, { ...pose, hipsForward })
  const need = standing(pose).map((f) => {
    const a = ankle(sk, f)
    return Math.hypot(Math.max(0, to.y - a.y), a.x - sk.size.hips / 2, a.z - z) / leg
  })
  return { hipsForward, hips: bound2('hips', Math.max(...need)) }
}
const bound2 = (name, v) => +limit(v, JOINTS[name].min, JOINTS[name].max).toFixed(3)
const cleanBar = (b) => b.map((v) => +limit(v, -1, 1).toFixed(4) + 0)
/** Stange nach ``to`` (Mitte); im Hang bewegt sich stattdessen der Körper */
export function moveBar(sk, pose, to) {
  const now = specFor(sk, pose).barAt
  return cleanBar([pose.bar[0] + (to.y - now.y) / reachOf(sk), pose.bar[1] + (to.z - now.z) / reachOf(sk)])
}

/** Hand genau dort festhalten, wo sie in dieser Haltung ist, samt Richtung der Handfläche */
export function fixHand(sk, pose, side) {
  const { Q, wrist } = jointsOf(sk, pose, side)
  const { fw, pa } = handAxes(sk, side), q = Q[sk.at['wrist.' + side]]
  return {
    ...pose['arm' + side],
    hand: {
      at: storeHand(sk, pose, wrist),
      fingers: tidy(own(fw.applyQuaternion(q), side)), face: tidy(own(pa.applyQuaternion(q), side)),
    },
  }
}
/** Festgehaltene Hand lösen; die Haltung bleibt */
export function freeHand(sk, pose, side) {
  const arm = pose['arm' + side]
  const { shoulder, elbow, wrist } = jointsOf(sk, pose, side)
  const back = turn([1, 0, 0], tilt(sk, pose)).invert()
  const dir = (a, b) => b.clone().sub(a).applyQuaternion(back).normalize()
  const upper = dir(shoulder, elbow), l = dir(elbow, wrist)
  const face = v3(arm.hand.face).applyQuaternion(back)
  const bent = -face.dot(l)
  face.addScaledVector(l, bent)
  const flat = handFrom({ upper, fore: l }).face
  return limited({
    upper: tidy(upper), fore: tidy(l),
    roll: Math.atan2(face.dot(l.clone().cross(flat)), face.dot(flat)) / RAD,
    wrist: Math.atan2(bent, face.length()) / RAD,
  })
}
/** Griffpunkte für den Editor, in Weltrichtung (nicht nach außen gespiegelt). Nur was sich bewegen lässt. */
export function handles(solved, sk, { support, equipment }) {
  const at = (n) => solved.P[sk.at[n]].clone()
  const both = (kind, bone) => ['L', 'R'].map((side) => ({ kind, side, at: at(`${bone}.${side}`) }))
  const toes = support === 'plank' || support === 'forearms'
  const fixedBar = support === 'hang' || barOf({ equipment })?.carried === 'back'
  return [...both('elbow', 'lowerarm01'), ...(toes ? [] : both('knee', 'lowerleg01')), ...(fixedBar ? [] : both('hand', 'wrist')), ...(toes ? [] : both('foot', 'foot')),
    ...(['back', 'seat', 'forearms'].includes(support) ? [] : [{ kind: 'hips', at: at('upperleg01.L').add(at('upperleg01.R')).multiplyScalar(0.5) }])]
}
export { own }
