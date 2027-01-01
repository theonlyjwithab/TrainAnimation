// Misst am Netz, wo Körper, Hände und Füße aufliegen (läuft im Browser, gestartet von messen.mjs).
import figure from '../src/figur/daten/figure.json'
import { buildBody, roughSkin } from '../src/figur/koerper.js'
import { specFor } from '../src/figur/pose.js'
import { placeToes, solve } from '../src/figur/rig.js'
import { poseAt } from '../src/kern/uebung.js'

const NEUTRAL = { build: 0, shoulders: 0, hips: 0 }
/** Auflage so, wie sie im Bild zählt: tiefster Punkt der Körperteile ``bones`` unter einem Gelenk */
function below(me, e, joint, bones, near = () => true) {
  const solved = solve(me.sk, specFor(me.sk, poseAt(e, 0))), p = roughSkin(me, solved), at = solved.P[me.sk.at[joint]]
  const use = me.sk.bones.flatMap((b, i) => (bones.test(b.name) ? [i] : []))
  let low = Infinity
  for (let w = 0; w < me.count; w++) {
    let share = 0
    for (const b of use) share += me.weights[w * me.bones + b]
    if (share > 0.5 && near(p[w * 3 + 2] - at.z)) low = Math.min(low, p[w * 3 + 1])
  }
  return at.y - low
}
/** Abstand der Stange auf dem Rücken zur Haut, wenn sie bei ``rack`` (ab spine01, Anteile am Rumpf) liegt */
function rackGap(me, e, rack) {
  const solved = solve(me.sk, specFor(me.sk, poseAt(e, 0))), p = roughSkin(me, solved), i = me.sk.at.spine01
  const at = solved.P[i].clone().set(0, ...rack).applyQuaternion(solved.Q[i]).add(solved.P[i])
  let gap = Infinity
  for (const w of me.trunk) gap = Math.min(gap, Math.hypot(p[w * 3 + 1] - at.y, p[w * 3 + 2] - at.z))
  return gap
}

export async function measure(sex, exercises, { shape, muscleMass = 0.75, base, still }) {
  const body = { ...NEUTRAL, height: figure.figures[sex].height * 10, ...shape }
  const look = { muscleMass, body: { [sex]: body }, clothing: { shorts: 0, top: 0 } }
  const me = await buildBody(sex, look), ex = (id) => ({ ...exercises[id], figure: sex })
  placeToes(me.sk, me.rest, (v, s) => me.weights[v * me.bones + me.sk.at['foot' + s]] + me.weights[v * me.bones + me.sk.at['toe' + s]] > 0.6)
  const toe = me.sk.H('toe.L').toArray()
  const hand = /wrist|metacarpal|finger/
  const squat = ex('kniebeugen')
  // Gleicher Abstand zur Haut wie bei der Vorlage; gesucht schräg nach hinten oben
  const scale = still ? me.sk.size.trunk / still.trunk : 1
  const rack = (d) => [base.rack[0] * scale + d, base.rack[1] * scale - d]
  let low = -0.6, high = 1.2
  const want = still?.rackGap
  if (want) for (let i = 0; i < 16; i++) { const m = (low + high) / 2; if (rackGap(me, squat, rack(m)) < want) low = m; else high = m }
  return {
    trunk: me.sk.size.trunk, rackGap: rackGap(me, squat, rack(0)),
    sole: me.sk.sole, toe,
    back: below(me, ex('bankdruecken'), 'upperleg01.L', /^(root|pelvis|spine|upperleg)/, (z) => z < 0.5),
    seat: below(me, ex('latzug'), 'upperleg01.L', /^(root|pelvis|spine|upperleg)/, (z) => Math.abs(z) < 1.5),
    palm: below(me, ex('liegestuetze'), 'wrist.L', hand),
    forearm: below(me, ex('unterarmstuetz'), 'lowerarm01.L', /lowerarm/),
    rack: want ? rack((low + high) / 2) : base.rack,
  }
}
