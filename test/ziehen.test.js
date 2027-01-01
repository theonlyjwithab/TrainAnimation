import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { own, specFor } from '../src/figur/pose.js'
import { skeletons } from '../src/figur/form.js'
import { solve } from '../src/figur/rig.js'
import { apply, EXERCISE_COMMANDS, upgradeLook } from '../src/kern/befehle.js'
import { armAngles, poseAt, upgrade } from '../src/kern/uebung.js'

const read = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url)))
const exercise = upgrade(await read('../uebungen/bizeps-curls.json'))
const figure = await read('../src/figur/daten/figure.json')
const look = upgradeLook(await read('../figur/aussehen.json'))
const bodies = skeletons(figure, look)
const run = (e, command, args) => apply(EXERCISE_COMMANDS, e, { command, ...args }, bodies)
/** Gelenk in cm, x nach außen */
const where = (e, t, bone, side, figure = e.figure) => {
  const sk = bodies[figure]
  return own(solve(sk, specFor(sk, poseAt(e, t))).P[sk.at[`${bone}.${side}`]], side).multiplyScalar(10)
}
const off = (v, to) => Math.hypot(v.x - to[0], v.y - to[1], v.z - to[2])

for (const figure of ['m', 'f']) test(`Hand, Fuß und Hüfte erreichen ihr Ziel (${figure})`, () => {
  let e = run(exercise, 'setFigure', { figure })
  for (const to of [[30, 110, 30], [25, 150, 35], [50, 125, 15], [15, 120, 40]]) {
    const n = run(e, 'moveHand', { pose: 'end', side: 'L', to })
    assert.ok(off(where(n, 1, 'wrist', 'L'), to) < 0.3, `${to}: ${off(where(n, 1, 'wrist', 'L'), to)}`)
    assert.deepEqual([n.poses.start, n.poses.end.armR], [e.poses.start, e.poses.end.armR])
  }
  const y = bodies[figure].sole * 10
  e = run(e, 'moveFoot', { side: 'L', to: [20, y, 40] })
  e = run(e, 'moveFoot', { side: 'R', to: [15, y, -40] })
  for (const t of [0, 0.5, 1]) assert.ok(off(where(e, t, 'foot', 'L'), [20, y, 40]) + off(where(e, t, 'foot', 'R'), [15, y, -40]) < 0.1)
  const hip = where(e, 1, 'upperleg01', 'L')
  const low = run(e, 'moveHips', { pose: 'end', to: [0, hip.y - 25, hip.z + 5] })
  const now = where(low, 1, 'upperleg01', 'L')
  assert.ok(Math.abs(now.y - hip.y + 25) < 0.5 && Math.abs(now.z - hip.z - 5) < 0.5, `${now.y} ${hip.y}`)
  for (const t of [0, 0.3, 0.7, 1]) assert.ok(off(where(low, t, 'foot', 'L'), [20, y, 40]) < 0.1)
})
test('Ziehen außer Reichweite bleibt in den Grenzen der Gelenke', () => {
  for (const to of [[300, 300, 300], [0, 0, -300], [5, 140, 2], [-60, 130, 30], [20, 350, -10]]) {
    const a = armAngles(run(exercise, 'moveHand', { side: 'L', pose: 'end', to }).poses.end.armL)
    assert.ok(a.elbow >= 4.5 && a.elbow <= 150.5 && a.armForward >= -50.5 && a.armForward <= 175.5 && a.armSide <= 88.5, JSON.stringify(a))
  }
})
test('Ellbogen schwenken lässt die Hand stehen', () => {
  const before = where(exercise, 1, 'wrist', 'L')
  const e = run(exercise, 'moveElbow', { side: 'L', pose: 'end', to: [60, 125, 0] })
  assert.ok(off(where(e, 1, 'wrist', 'L'), before.toArray()) < 1)
  assert.ok(where(e, 1, 'lowerarm01', 'L').x > where(exercise, 1, 'lowerarm01', 'L').x + 2)
})
test('Festgehaltene Hand rutscht und dreht nicht, auch wenn sich der Körper senkt; Lösen lässt den Arm, wo er ist', () => {
  let e = run(exercise, 'moveHand', { side: 'L', pose: 'start', to: [30, 110, 40] })
  const at = where(e, 0, 'wrist', 'L').toArray()
  e = run(e, 'hold', { part: 'hand.L', on: true, pose: 'start' })
  const hip = where(e, 1, 'upperleg01', 'L')
  e = run(e, 'moveHips', { pose: 'end', to: [0, hip.y - 15, hip.z] })
  for (const t of [0, 0.25, 0.5, 0.75, 1]) assert.ok(off(where(e, t, 'wrist', 'L'), at) < 0.1)
  assert.throws(() => run(e, 'setJoint', { joint: 'elbow', value: 50, side: 'L' }), /festgehalten/)
  const free = run(e, 'hold', { part: 'hand.L', on: false })
  for (const t of [0, 1]) for (const bone of ['wrist', 'lowerarm01'])
    assert.ok(off(where(free, t, bone, 'L'), where(e, t, bone, 'L').toArray()) < 1, bone)
  // Seitliches Knicken im Handgelenk kennt der freie Arm nicht, dort darf sich nur die Hand selbst etwas drehen
  assert.ok(off(where(free, 0, 'finger3-1', 'L'), where(e, 0, 'finger3-1', 'L').toArray()) < 1)
  // Andere Figur: Hand bleibt auch dort in der ganzen Bewegung stehen
  const f = where(e, 0, 'wrist', 'L', 'f').toArray()
  for (const t of [0.5, 1]) assert.ok(off(where(e, t, 'wrist', 'L', 'f'), f) < 0.1)
})
test('Spiegeln: übertragen macht beide Seiten gleich, zweimal tauschen ist wie vorher', () => {
  let e = run(exercise, 'moveHand', { side: 'L', pose: 'end', to: [40, 150, 30] })
  e = run(e, 'hold', { part: 'foot.L', on: false })
  const copied = run(e, 'mirror', { from: 'L' })
  assert.deepEqual(copied.poses.end.armR, e.poses.end.armL)
  assert.deepEqual(copied.hold, [])
  assert.deepEqual(run(run(e, 'mirror', { from: 'swap' }), 'mirror', { from: 'swap' }), e)
})
test('Gelöster Fuß lässt sich nur in einer Position heben, der andere trägt', () => {
  let e = run(exercise, 'hold', { part: 'foot.R', on: false })
  e = run(e, 'moveFoot', { side: 'R', pose: 'end', to: [12, 40, 20] })
  assert.ok(off(where(e, 1, 'foot', 'R'), [12, 40, 20]) < 0.5)
  assert.equal(e.poses.start.footR.at[1], 0)
  assert.ok(Math.abs(where(e, 1, 'upperleg01', 'L').y - where(exercise, 1, 'upperleg01', 'L').y) < 0.1)
})
test('Gehobene Ferse: Ballen bleibt stehen', () => {
  const e = run(exercise, 'setJoint', { joint: 'heel', value: 40 })
  assert.ok(off(where(e, 0, 'toe', 'L'), where(exercise, 0, 'toe', 'L').toArray()) < 0.1)
  assert.ok(where(e, 0, 'foot', 'L').y > where(exercise, 0, 'foot', 'L').y + 5)
})
