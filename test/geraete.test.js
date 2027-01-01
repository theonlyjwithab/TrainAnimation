import assert from 'node:assert/strict'
import { cp, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openStore } from '../server/speicher.js'
import { BAR_RADIUS, gripFor, highBar, posed, specFor } from '../src/figur/pose.js'
import { skeletons } from '../src/figur/form.js'
import { solve } from '../src/figur/rig.js'
import { apply, EXERCISE_COMMANDS, upgradeLook } from '../src/kern/befehle.js'
import { poseAt } from '../src/kern/uebung.js'

const read = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url)))
const figure = await read('../src/figur/daten/figure.json')
const look = upgradeLook(await read('../figur/aussehen.json'))
const bodies = skeletons(figure, look)
const load = (id) => read(`../uebungen/${id}.json`)
const run = (e, command, args) => apply(EXERCISE_COMMANDS, e, { command, ...args }, bodies)
const at = (e, t) => { const sk = bodies[e.figure], spec = specFor(sk, poseAt(e, t)); return { sk, spec, ...solve(sk, spec) } }
const TIMES = [0, 0.2, 0.4, 0.6, 0.8, 1]

for (const id of ['kniebeugen', 'bankdruecken', 'klimmzuege', 'latzug']) for (const figure of ['m', 'f'])
  test(`${id} (${figure}): beide Hände bleiben an derselben Stelle der Stange`, async () => {
    const e = { ...(await load(id)), figure }
    const width = e.equipment.find((g) => g.width).width
    for (const t of TIMES) {
      const { sk, spec, P, Q } = at(e, t)
      for (const side of ['L', 'R']) {
        const w = sk.at['wrist.' + side]
        const c = gripFor(sk, BAR_RADIUS)[side].centre.clone().sub(sk.heads[w]).applyQuaternion(Q[w]).add(P[w])
        const x = (side === 'L' ? 1 : -1) * width * sk.size.shoulders / 2
        assert.ok(Math.hypot(c.x - x, c.y - spec.barAt.y, c.z - spec.barAt.z) < 0.05, `${t} ${side}: ${c.toArray()} ${x} ${spec.barAt.toArray()}`)
      }
    }
  })
for (const id of ['liegestuetze', 'unterarmstuetz']) for (const figure of ['m', 'f'])
  test(`${id} (${figure}): Hände und Zehen stehen fest`, async () => {
    const e = { ...(await load(id)), figure }, first = at(e, 0)
    for (const t of TIMES) for (const bone of ['wrist.L', 'wrist.R', 'finger3-1.L', 'toe.L', 'toe.R']) {
      const i = first.sk.at[bone]
      assert.ok(at(e, t).P[i].distanceTo(first.P[i]) < 0.01, `${bone} ${t}`)
    }
    if (id === 'unterarmstuetz') assert.ok(Math.abs(first.P[first.sk.at['lowerarm01.L']].y - 0.41) < 0.12, 'Ellbogen am Boden')
  })
test('Hang: Die Stange steht, der Körper bewegt sich, auch beim Ziehen an der Hüfte', async () => {
  const e = await load('klimmzuege'), sk = bodies.m
  const hip = at(e, 1).spec.at
  const n = run(e, 'moveHips', { pose: 'end', to: [0, hip[1] * 10 - 10, hip[2] * 10] })
  assert.ok(Math.abs(at(n, 1).spec.at[1] - hip[1] + 1) < 0.25, `${at(n, 1).spec.at[1]} ${hip[1]}`)
  for (const t of TIMES) assert.equal(at(n, t).spec.barAt.y, highBar(sk))
})
test('Stange ziehen kommt am Ziel an', async () => {
  const e = await load('bankdruecken'), b = specFor(bodies.m, posed(e, 'end')).barAt
  const n = run(e, 'moveBar', { pose: 'end', to: [0, b.y * 10 + 8, b.z * 10 + 3] })
  const now = specFor(bodies.m, posed(n, 'end')).barAt
  assert.ok(Math.hypot(now.y - b.y - 0.8, now.z - b.z - 0.3) < 0.15, `${now.toArray()} ${b.toArray()}`)
})
test('Unpassende Geräte und Befehle werden abgelehnt', async () => {
  const curls = await load('bizeps-curls'), pull = await load('klimmzuege'), push = await load('liegestuetze')
  assert.throws(() => run(curls, 'setEquipment', { types: ['kurzhantel', 'langhantel'] }), /Nur ein Gerät/)
  assert.throws(() => run(curls, 'setEquipment', { types: ['klimmzugstange'] }), /gehören zusammen/)
  assert.throws(() => run(pull, 'setEquipment', { types: [] }), /gehören zusammen/)
  assert.throws(() => run(push, 'setEquipment', { types: ['kurzhantel'] }), /Boden/)
  assert.throws(() => run(push, 'hold', { part: 'hand.L', on: false }), /bleiben fest/)
  assert.throws(() => run(pull, 'moveHand', { to: [0, 0, 0] }), /Stange/)
  const box = run(curls, 'setEquipment', { types: ['kurzhantel', 'box'] })
  assert.equal(run(box, 'setBox', { height: 60 }).equipment[1].height, 60)
})
test('Übung anlegen und löschen', async () => {
  const root = await mkdtemp(join(tmpdir(), 'editor-'))
  for (const d of ['uebungen', 'figur']) await cp(new URL('../' + d, import.meta.url), join(root, d), { recursive: true })
  const db = openStore(root)
  const made = await db.create({ name: ' Schrägbank ', from: 'bankdruecken' })
  assert.deepEqual([made.id, made.state.name, made.state.support], ['schraegbank', 'Schrägbank', 'back'])
  await assert.rejects(db.create({ name: 'schrägbank', from: 'bankdruecken' }), /schon/)
  await assert.rejects(db.create({ name: 'Aussehen', from: 'bankdruecken' }), /schon/)
  await assert.rejects(db.create({ name: 'x', from: '../figur/aussehen' }), /Ungültig/)
  await db.remove('schraegbank')
  assert.equal((await db.all()).exercises.some((r) => r.id === 'schraegbank'), false)
  assert.equal((await readdir(join(root, 'uebungen/papierkorb'))).length, 1)
})
