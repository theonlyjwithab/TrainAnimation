import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { Vector3 } from 'three'
import { skeletons } from '../src/figur/form.js'
import { specFor } from '../src/figur/pose.js'
import { handAxes, handFrom, solve } from '../src/figur/rig.js'
import { upgradeLook } from '../src/kern/befehle.js'
import { poseAt, upgrade } from '../src/kern/uebung.js'

const read = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url)))
const bodies = skeletons(await read('../src/figur/daten/figure.json'), upgradeLook(await read('../figur/aussehen.json')))
const DEG = 180 / Math.PI

// Drehung des Unterarms: 0 = Handfläche zur Schulter, 90 = Hammergriff, 180 = Obergriff. Weiter dreht kein Mensch.
for (const file of (await readdir(new URL('../uebungen/', import.meta.url))).filter((f) => f.endsWith('.json')))
  test(`${file}: Unterarme und Handgelenke bleiben auf dem ganzen Weg natürlich`, async () => {
    const e = upgrade(await read(`../uebungen/${file}`)), floor = ['plank', 'forearms'].includes(e.support)
    for (const figure of ['m', 'f']) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const sk = bodies[figure], { P, Q } = solve(sk, specFor(sk, poseAt({ ...e, figure }, t)))
      const at = (n) => P[sk.at[n + '.L']]
      const upper = at('lowerarm01').clone().sub(at('upperarm01')).normalize(), fore = at('wrist').clone().sub(at('lowerarm01')).normalize()
      const { fw, pa } = handAxes(sk, 'L'), q = Q[sk.at['wrist.L']], face = pa.applyQuaternion(q)
      const wrist = fw.applyQuaternion(q).angleTo(fore) * DEG
      assert.ok(wrist < (floor ? 88 : 42), `${figure} ${t}: Handgelenk ${wrist}`)
      if (upper.angleTo(fore) * DEG < 15) continue // bei gestrecktem Arm gibt es keine Beugerichtung
      const flat = handFrom({ upper, fore }).face
      face.addScaledVector(fore, -face.dot(fore))
      const roll = Math.atan2(face.dot(new Vector3().crossVectors(fore, flat)), face.dot(flat)) * DEG
      assert.ok((roll + 360) % 360 < 192 || roll > -3 && roll < 0, `${figure} ${t}: Unterarm ${roll}`)
    }
  })
