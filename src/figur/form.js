// Körperbau: macht aus den Reglern (figur/aussehen.json, ``body``) das Skelett der Figur und die Maße,
// nach denen sich Haltungen richten. Läuft ohne Netz, damit Editor und Server gleich rechnen.
import { Vector3 } from 'three'
import { skeleton } from './rig.js'
import MEASURED from './daten/masse.js'

/** Regler je Figur: Name, Weg nach unten und nach oben (Formen in daten/*-formen.bin) */
const WAYS = { build: ['slim', 'heavy'], shoulders: ['narrowShoulders', 'wideShoulders'], hips: ['narrowHips', 'wideHips'] }
/** So viel cm wird die Figur mit der ganzen Form ``small`` kleiner, mit ``tall`` größer */
const SMALL = 36.64, TALL = 72.25

/** Welche Formen die Figur wie stark bekommt: [[Name, Anteil 0 bis 1], …] */
export function shapes(figure, sex, body) {
  const list = Object.entries(WAYS).map(([key, [down, up]]) => [body[key] < 0 ? down : up, Math.abs(body[key])])
  const more = body.height - figure.figures[sex].height * 10
  // Auf ganze cm gestellt: Die Figur aus der Vorlage bleibt genau, wie sie ist
  if (Math.abs(more) >= 0.5) list.push(more < 0 ? ['small', -more / SMALL] : ['tall', more / TALL])
  return list.filter(([, amount]) => amount)
}

/** Maße am Netz, siehe werkzeug/messen.mjs: Grundwert plus Beitrag je Form und Muskelmasse */
function factsOf(sex, list, muscleMass) {
  const { base, morphs, muscle } = MEASURED[sex]
  const sum = (key) => {
    const parts = [...list.map(([name, amount]) => [morphs[name][key], amount]),
      muscleMass < 0.75 ? [muscle.none[key], (0.75 - muscleMass) / 0.75] : [muscle.full[key], (muscleMass - 0.75) / 0.25]]
    const add = (start, k) => parts.reduce((s, [d, amount]) => s + (k === undefined ? d : d[k]) * amount, start)
    return Array.isArray(base[key]) ? base[key].map(add) : add(base[key])
  }
  return Object.fromEntries(Object.keys(base).map((key) => [key, sum(key)]))
}

/** Skelett einer Figur mit dem eingestellten Körperbau */
export function bodySkeleton(figure, sex, look) {
  const list = shapes(figure, sex, look.body[sex])
  const sk = skeleton(figure, sex, list)
  sk.sex = sex
  sk.facts = factsOf(sex, list, look.muscleMass)
  sk.sole = sk.facts.sole
  sk.toe = 0.2
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const [x, y, z] = sk.facts.toe
    sk.H('toe.' + side).copy(new Vector3(x * sign, y, z))
  }
  return sk
}

let last = { key: '' }
/** Skelette beider Figuren; gemerkt, solange sich der Körperbau nicht ändert */
export function skeletons(figure, look) {
  const key = JSON.stringify([look.body, look.muscleMass])
  if (key !== last.key) last = { key, value: Object.fromEntries(['m', 'f'].map((sex) => [sex, bodySkeleton(figure, sex, look)])) }
  return last.value
}
