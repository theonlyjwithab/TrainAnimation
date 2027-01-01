// Aufbau einer gespeicherten Übung. Läuft im Browser und in Node, ohne three.js.
// Eine Übung enthält nur Haltung, Bewegung, Muskeln, Geräte und Kamera. Wie die Figur aussieht,
// steht getrennt davon in figur/aussehen.json.
export const MUSCLES = ['schultern', 'brust', 'bizeps', 'trizeps', 'bauch', 'oberer_ruecken',
  'unterer_ruecken', 'gesaess', 'quadrizeps', 'beinbeuger', 'waden']
export const POSES = ['start', 'end']
export const SIDES = ['L', 'R']
/** Was sich festhalten lässt. Festgehalten heißt: gleiche Stelle in Start- und Endposition. */
export const HOLDS = ['hand.L', 'hand.R', 'foot.L', 'foot.R']
export const GEAR = ['kurzhantel', 'langhantel', 'matte', 'bank', 'box', 'klimmzugstange', 'latzug']
/** Geräte mit einer Stange, die beide Hände fassen */
const BARS = ['langhantel', 'klimmzugstange', 'latzug']
export const barOf = ({ equipment }) => equipment.find((e) => BARS.includes(e.type))
/** Angaben je Gerät: carried (hands, back), width (Griffweite, 1 = schulterbreit), grip (over, under), Box in cm */
export const gearDefaults = (type) => ({
  kurzhantel: { heldBy: ['hand.L', 'hand.R'] },
  langhantel: { carried: 'hands', width: 1.3, grip: 'over' },
  klimmzugstange: { width: 1.5, grip: 'over' }, latzug: { width: 1.7, grip: 'over' },
  box: { height: 40, forward: 45 },
}[type] ?? {})
/** Worauf der Körper ruht. Bestimmt, was sich bewegt, wenn Hände oder Hüfte gezogen werden. */
export const SUPPORTS = {
  stand: 'Stand', back: 'Rückenlage', seat: 'Sitz', plank: 'Stütz auf den Händen', forearms: 'Unterarmstütz', hang: 'Hang',
}

const RAD = Math.PI / 180
const round = (v, n = 4) => +v.toFixed(n) + 0
const unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l) }
const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0)
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sum = (...parts) => parts.reduce((s, [v, f]) => s.map((x, i) => x + v[i] * f), [0, 0, 0])
const limit = (v, a, b) => Math.min(b, Math.max(a, v))

/** Einstellbare Gelenke mit Grenzen in Grad (Maße: Anteil) */
export const JOINTS = {
  elbow: { label: 'Ellbogen beugen', min: 5, max: 150, unit: '°', arm: true },
  armForward: { label: 'Oberarm vor / zurück', min: -50, max: 175, unit: '°', arm: true },
  armSide: { label: 'Oberarm abspreizen', min: -10, max: 88, unit: '°', arm: true },
  armTwist: { label: 'Oberarm drehen', min: -80, max: 90, unit: '°', arm: true },
  roll: { label: 'Unterarm drehen', min: -10, max: 180, unit: '°', arm: true },
  wrist: { label: 'Handgelenk beugen', min: -60, max: 70, unit: '°', arm: true },
  lean: { label: 'Rumpf neigen', min: -30, max: 90, unit: '°' },
  spine: { label: 'Rücken runden', min: -30, max: 60, unit: '°' },
  neck: { label: 'Kopf senken', min: -45, max: 45, unit: '°' },
  hips: { label: 'Hüfthöhe', min: 0.35, max: 1, step: 0.001, unit: '' },
  hipsForward: { label: 'Hüfte vor / zurück', min: -0.6, max: 0.6, step: 0.005, unit: '' },
  lift: { label: 'Arme strecken (Stütz)', min: 0.3, max: 0.99, step: 0.005, unit: '' },
  turn: { label: 'Fuß nach außen', min: -20, max: 60, unit: '°', leg: true },
  heel: { label: 'Ferse heben', min: -25, max: 75, unit: '°', leg: true },
  knee: { label: 'Knie nach außen', min: -45, max: 60, unit: '°', leg: true },
}

// Der Arm ist als Richtung von Ober- und Unterarm gespeichert (x nach außen, y hoch, z nach vorne).
// Das passt zu jeder Armlänge. Für Regler und Befehle rechnen diese beiden Funktionen in Winkel um.
/** Bezug für die Drehung des Oberarms: dorthin beugt der Ellbogen bei Drehung 0 */
function bendAxes(u) {
  // Kürzeste Drehung von „Arm hängt“ nach u, angewandt auf „nach vorne“
  const from = [0, -1, 0]
  const axis = cross(from, u), c = dot(from, u)
  const f = [0, 0, 1]
  const k = 1 / (1 + c)
  const ahead = c < -0.9999 ? [0, 0, -1] : sum([f, c], [cross(axis, f), 1], [axis, dot(axis, f) * k])
  return [ahead, cross(u, ahead)]
}
export function armAngles({ upper, fore, roll, wrist }) {
  const u = unit(upper), l = unit(fore)
  const bend = Math.acos(limit(dot(u, l), -1, 1))
  const [ahead, side] = bendAxes(u)
  return {
    elbow: round(bend / RAD, 1),
    armForward: round(Math.atan2(u[2], -u[1]) / RAD, 1),
    armSide: round(Math.asin(limit(u[0], -1, 1)) / RAD, 1),
    armTwist: round(Math.atan2(dot(l, side), dot(l, ahead)) / RAD, 1),
    roll, wrist,
  }
}
export function armFrom(a) {
  const f = a.armForward * RAD, s = a.armSide * RAD, b = a.elbow * RAD, t = a.armTwist * RAD
  const u = [Math.sin(s), -Math.cos(s) * Math.cos(f), Math.cos(s) * Math.sin(f)]
  const [ahead, side] = bendAxes(u)
  const l = sum([u, Math.cos(b)], [ahead, Math.sin(b) * Math.cos(t)], [side, Math.sin(b) * Math.sin(t)])
  return { upper: u.map((v) => round(v)), fore: l.map((v) => round(v)), roll: a.roll, wrist: a.wrist }
}

const between = (a, b, t) => a + (b - a) * t
/** Richtungen auf dem Bogen mischen, nicht auf der Sehne: So bleibt die Bewegung rund. */
export function arc(a, b, t) {
  const p = unit(a), q = unit(b)
  const w = Math.acos(limit(dot(p, q), -1, 1))
  if (w < 1e-4) return q
  return sum([p, Math.sin((1 - t) * w) / Math.sin(w)], [q, Math.sin(t * w) / Math.sin(w)])
}
export const mixArm = (a, b, t) => ({
  upper: arc(a.upper, b.upper, t), fore: arc(a.fore, b.fore, t),
  roll: between(a.roll, b.roll, t), wrist: between(a.wrist, b.wrist, t),
  ...(a.hand && b.hand && { hand: {
    at: a.hand.at.map((v, i) => between(v, b.hand.at[i], t)),
    fingers: arc(a.hand.fingers, b.hand.fingers, t), face: arc(a.hand.face, b.hand.face, t),
  } }),
})
const mixFoot = (a, b, t) => ({
  at: a.at.map((v, i) => between(v, b.at[i], t)),
  ...Object.fromEntries(['turn', 'heel', 'knee'].map((k) => [k, between(a[k], b[k], t)])),
})
/** Haltung zwischen Start (0) und Ende (1) */
export function poseAt(exercise, t) {
  const a = exercise.poses.start, b = exercise.poses.end
  const body = Object.fromEntries(['hips', 'hipsForward', 'lift', 'lean', 'spine', 'neck'].map((k) => [k, between(a[k], b[k], t)]))
  const setup = { support: exercise.support, equipment: exercise.equipment }
  const bar = a.bar.map((v, i) => between(v, b.bar[i], t))
  return { ...body, setup, bar, armL: mixArm(a.armL, b.armL, t), armR: mixArm(a.armR, b.armR, t),
    footL: mixFoot(a.footL, b.footL, t), footR: mixFoot(a.footR, b.footR, t) }
}

const ease = (t) => t * t * (3 - 2 * t)
/** Weg von 0 bis 1 zur Zeit ``s`` (Sekunden) in der Schleife */
export function phaseAt({ forward, holdEnd, back, holdStart }, s) {
  const t = s % (forward + holdEnd + back + holdStart)
  if (t < forward) return ease(t / forward)
  if (t < forward + holdEnd) return 1
  if (t < forward + holdEnd + back) return ease(1 - (t - forward - holdEnd) / back)
  return 0
}
export const duration = (t) => t.forward + t.holdEnd + t.back + t.holdStart
/** Einzelbilder der Schleife: Stelle in der Bewegung und Anzeigedauer in ms. Pausen sind ein Bild. */
export function timeline(timing, fps) {
  const steps = (seconds) => Math.max(2, Math.round(seconds * fps))
  const n = steps(timing.forward), m = steps(timing.back)
  const there = (timing.forward * 1000) / n, back = (timing.back * 1000) / m
  const frames = []
  for (let i = 0; i < n; i++) frames.push({ t: ease(i / n), ms: there + (i ? 0 : timing.holdStart * 1000) })
  for (let i = 0; i < m; i++) frames.push({ t: ease(1 - i / m), ms: back + (i ? 0 : timing.holdEnd * 1000) })
  return frames.map((f) => ({ ...f, ms: Math.round(f.ms) }))
}

/** Ältere Übungen auf den heutigen Aufbau bringen */
export function upgrade(e) {
  if (!(e.version >= 2)) {
    const { stance, ...rest } = e
    const foot = () => ({ at: [stance.width, 0, 0], turn: stance.turn, heel: 0, knee: 0 })
    const pose = (p) => ({ ...p, hipsForward: 0, footL: foot(), footR: foot() })
    e = { ...rest, version: 2, hold: ['foot.L', 'foot.R'], poses: { start: pose(e.poses.start), end: pose(e.poses.end) } }
  }
  if (e.version === 2) {
    const pose = (p) => ({ ...p, lift: 0.965, bar: [0.9, 0] })
    e = { ...e, version: 3, support: 'stand', poses: { start: pose(e.poses.start), end: pose(e.poses.end) } }
  }
  return e
}

export const slug = (name) => name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
  .replace(/ß/g, 'ss').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
/** Dateinamen der Ausgabe; mit der Übungs-ID aus TrainWise davor, sobald sie bekannt ist */
export function fileNames(exercise) {
  const base = (exercise.trainwiseId ? exercise.trainwiseId + '-' : '') + slug(exercise.name)
  return { still: `${base}.webp`, animation: `${base}-animiert.webp` }
}
