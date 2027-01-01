import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openStore } from '../server/speicher.js'
import { skeletons } from '../src/figur/form.js'
import { BAR_RADIUS, gripFor, specFor } from '../src/figur/pose.js'
import { solve } from '../src/figur/rig.js'
import { apply, LOOK_COMMANDS, upgradeLook } from '../src/kern/befehle.js'
import { poseAt } from '../src/kern/uebung.js'

const read = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url)))
const figure = await read('../src/figur/daten/figure.json')
const plain = upgradeLook({ colors: {}, muscleMass: 0.75, light: {} })
const change = (l, command, args) => apply(LOOK_COMMANDS, l, { command, ...args })
const WIDE = { build: 1, shoulders: 1, hips: 1, height: 200 }, SMALL = { build: -1, shoulders: -1, hips: -1, height: 150 }
const body = (figure2, args) => skeletons(figure, change(plain, 'setBody', { figure: figure2, ...args }))[figure2]

test('Ohne Regler bleibt die Figur genau die Vorlage', () => {
  for (const sex of ['m', 'f']) figure.figures[sex].heads.forEach((h, i) => assert.deepEqual(skeletons(figure, plain)[sex].heads[i].toArray(), h))
})
test('Größe kommt in cm an: Kopf hebt sich um den Unterschied', () => {
  for (const sex of ['m', 'f']) {
    const head = (height) => { const sk = body(sex, { height }); return sk.H('head').y - sk.H('foot.L').y + sk.sole }
    assert.ok(Math.abs((head(190) - head(160)) * 10 - 30) < 4, `${sex} ${head(190) - head(160)}`)
  }
})
for (const id of ['kniebeugen', 'bankdruecken', 'klimmzuege', 'latzug']) for (const sex of ['m', 'f'])
  test(`${id} (${sex}): Hände bleiben bei jedem Körperbau an der Stange`, async () => {
    const e = { ...(await read(`../uebungen/${id}.json`)), figure: sex }
    for (const args of [WIDE, SMALL, { build: 1, height: 150 }]) for (const t of [0, 0.5, 1]) {
      const sk = body(sex, args), spec = specFor(sk, poseAt(e, t)), { P, Q } = solve(sk, spec), w = sk.at['wrist.L']
      const c = gripFor(sk, BAR_RADIUS).L.centre.clone().sub(sk.heads[w]).applyQuaternion(Q[w]).add(P[w])
      const off = Math.hypot(c.y - spec.barAt.y, c.z - spec.barAt.z)
      assert.ok(off < 0.06, `${JSON.stringify(args)} ${t}: ${off}`)
    }
  })
for (const id of ['liegestuetze', 'kniebeugen', 'bankdruecken']) test(`${id}: Füße und Hände stehen bei jedem Körperbau fest`, async () => {
  const e = await read(`../uebungen/${id}.json`)
  for (const args of [WIDE, SMALL]) {
    const sk = body(e.figure, args), at = (t) => solve(sk, specFor(sk, poseAt(e, t))).P
    for (const bone of ['toe.L', 'toe.R', ...(id === 'liegestuetze' ? ['wrist.L', 'wrist.R'] : [])])
      for (const t of [0.5, 1]) assert.ok(at(t)[sk.at[bone]].distanceTo(at(0)[sk.at[bone]]) < 0.03, `${bone} ${t}`)
  }
})
test('Befehle prüfen ihre Grenzen und lassen sich zurücknehmen', async () => {
  assert.throws(() => change(plain, 'setBody', { figure: 'm', height: 250 }), /außerhalb/)
  assert.throws(() => change(plain, 'setBody', { figure: 'x', build: 1 }), /Figur/)
  assert.throws(() => change(plain, 'setClothing', { schal: 1 }), /gibt es nicht/)
  assert.deepEqual(change(change(plain, 'setBody', { figure: 'f', build: 1 }), 'resetBody', { figure: 'f' }), plain)
  const root = await mkdtemp(join(tmpdir(), 'editor-'))
  for (const d of ['uebungen', 'figur']) await cp(new URL(`../${d}`, import.meta.url), join(root, d), { recursive: true })
  const db = openStore(root), before = (await db.get('aussehen')).state
  assert.equal((await db.run('aussehen', { command: 'setBody', figure: 'f', height: 180 })).state.body.f.height, 180)
  assert.deepEqual((await db.run('aussehen', { command: 'undo' })).state, before)
})
