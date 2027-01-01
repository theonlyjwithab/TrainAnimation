import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openStore } from '../server/speicher.js'
import { apply, EXERCISE_COMMANDS } from '../src/kern/befehle.js'
import { armAngles, armFrom, duration, fileNames, timeline, upgrade } from '../src/kern/uebung.js'
import { animate, changed } from '../src/bild/webp.js'

const exercise = upgrade(JSON.parse(await readFile(new URL('../uebungen/bizeps-curls.json', import.meta.url))))

test('Winkel und Richtungen lassen sich verlustfrei umrechnen', () => {
  for (const elbow of [5, 60, 150]) for (const armForward of [-40, 0, 90, 170]) for (const armSide of [0, 30, 80]) for (const armTwist of [-60, 0, 80]) {
    const back = armAngles(armFrom({ elbow, armForward, armSide, armTwist, roll: 0, wrist: 0 }))
    for (const [k, v] of Object.entries({ elbow, armForward, armSide, armTwist })) assert.ok(Math.abs(back[k] - v) < 0.4, `${k}: ${back[k]} statt ${v}`)
  }
})
test('Befehl ändert nur das Gemeinte und nie den alten Stand', () => {
  const before = structuredClone(exercise)
  const next = apply(EXERCISE_COMMANDS, exercise, { command: 'setJoint', joint: 'elbow', value: 90, pose: 'end', side: 'L' })
  assert.deepEqual(exercise, before)
  assert.ok(Math.abs(armAngles(next.poses.end.armL).elbow - 90) < 0.1)
  assert.deepEqual(next.poses.end.armR, exercise.poses.end.armR)
  assert.deepEqual(next.poses.start, exercise.poses.start)
})
test('Unmögliche Angaben werden abgelehnt', () => {
  const run = (a) => () => apply(EXERCISE_COMMANDS, exercise, a)
  assert.throws(run({ command: 'setJoint', joint: 'elbow', value: 200 }), /außerhalb/)
  assert.throws(run({ command: 'setJoint', joint: 'elbow', value: '90' }), /Zahl/)
  assert.throws(run({ command: 'setMuscle', muscle: 'knie', role: 'primary' }), /gibt es nicht/)
  assert.throws(run({ command: 'toString' }), /gibt es nicht/)
})
test('Schleife: beginnt am Start, erreicht das Ende, dauert so lange wie eingestellt', () => {
  const frames = timeline(exercise.timing, 12)
  assert.equal(frames[0].t, 0)
  assert.equal(frames.filter((f) => f.t === 1).length, 1)
  assert.ok(frames.at(-1).t < 0.05)
  assert.ok(Math.abs(frames.reduce((s, f) => s + f.ms, 0) - duration(exercise.timing) * 1000) < 20)
})
test('Dateinamen', () => {
  assert.deepEqual(fileNames(exercise), { still: 'bizeps-curls.webp', animation: 'bizeps-curls-animiert.webp' })
  assert.equal(fileNames({ name: 'Überzüge am Kabel', trainwiseId: 42 }).still, '42-ueberzuege-am-kabel.webp')
})
test('Speicher: Befehl, Rückgängig, Wiederholen und fremde Pfade', async () => {
  const root = await mkdtemp(join(tmpdir(), 'editor-'))
  await cp(new URL('../uebungen', import.meta.url), join(root, 'uebungen'), { recursive: true })
  await cp(new URL('../figur', import.meta.url), join(root, 'figur'), { recursive: true })
  const db = openStore(root), id = 'bizeps-curls'
  // Gleichzeitige Befehle dürfen sich nicht überschreiben
  await Promise.all([db.run(id, { command: 'setFigure', figure: 'f' }), db.run(id, { command: 'setStance', width: 2 })])
  let r = await db.get(id)
  assert.deepEqual([r.state.figure, r.state.poses.end.footL.at[0]], ['f', 2])
  await db.run(id, { command: 'undo' })
  r = await db.run(id, { command: 'undo' })
  assert.deepEqual(r.state, exercise)
  assert.equal(r.canUndo, false)
  r = await db.run(id, { command: 'redo' })
  assert.equal(r.state.figure, 'f')
  await assert.rejects(db.get('../figur/aussehen'))
  await assert.rejects(db.savePicture('../x.webp', ''))
  await db.savePicture('a.webp', 'neu')
  assert.deepEqual(await db.pictures(), { current: [], fresh: ['a.webp'] })
  await db.accept()
  assert.deepEqual(await db.pictures(), { current: ['a.webp'], fresh: [] })
  await writeFile(join(root, 'ausgabe/a.webp'), 'x')
})
test('WebP: Kopf stimmt, geänderter Ausschnitt beginnt auf geraden Punkten', () => {
  const a = new Uint8ClampedArray(8 * 8 * 4), b = a.slice()
  assert.equal(changed(a, b, 8, 8), null)
  b[(3 * 8 + 5) * 4] = 200
  assert.deepEqual(changed(a, b, 8, 8), { x: 4, y: 2, width: 2, height: 2 })
  const single = Uint8Array.from([...'RIFF\x0e\0\0\0WEBPVP8L\x02\0\0\0\x2f\0'].map((c) => c.charCodeAt(0)))
  const out = animate([{ x: 0, y: 0, width: 8, height: 8, ms: 100, file: single }], 8, 8)
  assert.equal(new DataView(out.buffer).getUint32(4, true), out.length - 8)
})
