// Alle Änderungen an einer Übung oder am Aussehen laufen über diese Befehle. Der Editor benutzt sie,
// und die MCP-Schnittstelle für Claude wird dieselben benutzen. Reine Funktionen: Sie ändern nichts
// am übergebenen Stand, sondern liefern einen neuen. Fehlerhafte Angaben werfen einen Fehler.
// ``bodies`` sind die Skelette beider Figuren; gebraucht werden sie für alles, was zu einem Punkt zieht.
import { Vector3 } from 'three'
import { fixHand, freeHand, moveBar, moveElbow, moveFoot, moveHand, moveHips, moveKnee, posed } from '../figur/pose.js'
import { armAngles, armFrom, barOf, GEAR, gearDefaults, HOLDS, JOINTS, MUSCLES, POSES, SIDES, slug } from './uebung.js'

const oneOf = (value, list, what) => {
  if (!list.includes(value)) throw new Error(`${what}: „${value}“ gibt es nicht. Möglich: ${list.join(', ')}`)
  return value
}
const number = (value, min, max, what) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${what}: Zahl erwartet`)
  if (value < min || value > max) throw new Error(`${what}: ${value} liegt außerhalb von ${min} bis ${max}`)
  return value
}
const several = (value, all, what) => (value === 'both' || value === undefined ? all : [oneOf(value, all, what)])

const point = (to, what) => {
  if (!Array.isArray(to) || to.length !== 3) throw new Error(`${what}: to als [außen, hoch, vorne] in cm erwartet`)
  return new Vector3(...to.map((v) => number(v, -400, 400, what) / 10))
}
/** Positionen, für die eine Änderung gilt: bei festgehaltenen Händen und Füßen immer beide */
const posesFor = (e, part, pose) => (e.hold.includes(part) ? POSES : several(pose, POSES, 'Position'))
/** Ziehen an Hand, Ellbogen, Fuß oder Knie. ``part``: Steht er fest, gilt die Änderung für beide Positionen. */
const drag = (limb, part, move, what) => (e, { pose, side, to }, bodies) => {
  const goal = point(to, what)
  for (const s of several(side, SIDES, 'Seite')) {
    const [first, ...others] = posesFor(e, `${part}.${s}`, pose)
    const moved = move(bodies[e.figure], posed(e, pose === 'end' ? 'end' : first), s, goal)
    const fixed = e.hold.includes(`${part}.${s}`)
    for (const p of [first, ...others])
      e.poses[p][limb + s] = fixed ? structuredClone(moved) : move(bodies[e.figure], posed(e, p), s, goal)
  }
}

export const EXERCISE_COMMANDS = {
  moveHand: {
    about: 'Handgelenk an einen Punkt ziehen, der Arm folgt (to: [außen, hoch, vorne] in cm ab Boden unter der Körpermitte; pose; side). Nicht, wenn die Hände eine Stange fassen: dann moveBar.',
    run(e, args, bodies) {
      if (barOf(e)) throw new Error('Die Hände fassen die Stange. Bitte moveBar oder setBar (width) benutzen.')
      drag('arm', 'hand', moveHand, 'Hand')(e, args, bodies)
    },
  },
  moveBar: {
    about: 'Stange in den Händen verschieben (to: [0, hoch, vorne] der Stangenmitte in cm, pose). An der Klimmzugstange bewegt sich stattdessen der Körper.',
    run(e, { pose, to }, bodies) {
      const bar = barOf(e)
      if (!bar || bar.carried === 'back') throw new Error('In den Händen ist keine Stange')
      const goal = point(to, 'Stange')
      for (const p of several(pose, POSES, 'Position')) e.poses[p].bar = moveBar(bodies[e.figure], posed(e, p), goal)
    },
  },
  setBar: {
    about: 'Stange: width (Griffweite, 1 = schulterbreit), grip (over, under), carried (hands, back; nur Langhantel)',
    run(e, { width, grip, carried }) {
      const bar = barOf(e)
      if (!bar) throw new Error('Diese Übung hat keine Stange')
      if (width !== undefined) bar.width = number(width, 0.4, 2.6, 'Griffweite')
      if (grip !== undefined) bar.grip = oneOf(grip, ['over', 'under'], 'Griff')
      if (carried !== undefined) {
        if (bar.type !== 'langhantel') throw new Error('Nur die Langhantel kann auf dem Rücken liegen')
        bar.carried = oneOf(carried, ['hands', 'back'], 'Lage der Stange')
      }
    },
  },
  setBox: {
    about: 'Box: height und forward (Abstand nach vorne) in cm',
    run(e, { height, forward }) {
      const box = e.equipment.find((g) => g.type === 'box')
      if (!box) throw new Error('Diese Übung hat keine Box')
      if (height !== undefined) box.height = number(height, 10, 110, 'Höhe der Box')
      if (forward !== undefined) box.forward = number(forward, -150, 150, 'Abstand der Box')
    },
  },
  moveElbow: { about: 'Ellbogen zu einem Punkt schwenken, die Hand bleibt (to, pose, side)', run: drag('arm', 'hand', moveElbow, 'Ellbogen') },
  moveFoot: {
    about: 'Fuß versetzen, das Bein folgt (to: Sprunggelenk in cm, pose, side). Festgehalten: in beiden Positionen.',
    run: drag('foot', 'foot', moveFoot, 'Fuß'),
  },
  moveKnee: { about: 'Knie zu einem Punkt drehen, der Fuß bleibt (to, pose, side)', run: drag('foot', 'foot', moveKnee, 'Knie') },
  moveHips: {
    about: 'Hüfte heben, senken, vor und zurück, die Füße bleiben (to: [0, hoch, vorne] in cm, pose)',
    run(e, { pose, to }, bodies) {
      const goal = point(to, 'Hüfte')
      for (const p of several(pose, POSES, 'Position')) Object.assign(e.poses[p], moveHips(bodies[e.figure], posed(e, p), goal))
    },
  },
  hold: {
    about: 'Hand oder Fuß festhalten oder lösen (part: hand.L, hand.R, foot.L, foot.R; on; pose: diese Stelle gilt für beide Positionen)',
    run(e, { part, on, pose = 'start' }, bodies) {
      oneOf(part, HOLDS, 'Teil')
      oneOf(pose, POSES, 'Position')
      if (typeof on !== 'boolean') throw new Error('on: true oder false erwartet')
      if (e.hold.includes(part) === on) return
      if (!on && ['plank', 'forearms'].includes(e.support)) throw new Error('Im Stütz tragen Hände und Füße, sie bleiben fest')
      const [kind, s] = part.split('.'), sk = bodies[e.figure]
      if (kind === 'foot') {
        if (on) for (const p of POSES) e.poses[p]['foot' + s] = structuredClone(e.poses[pose]['foot' + s])
      } else if (on) {
        if (barOf(e)) throw new Error('Die Hände fassen die Stange')
        const { hand } = fixHand(sk, posed(e, pose), s)
        for (const p of POSES) e.poses[p]['arm' + s].hand = structuredClone(hand)
      } else for (const p of POSES) e.poses[p]['arm' + s] = freeHand(sk, posed(e, p), s)
      e.hold = on ? [...e.hold, part].sort() : e.hold.filter((h) => h !== part)
    },
  },
  mirror: {
    about: 'Spiegeln, in Start- und Endposition: from L oder R überträgt diese Seite auf die andere, swap tauscht beide',
    run(e, { from }) {
      oneOf(from, [...SIDES, 'swap'], 'Seite')
      const source = from === 'swap' ? { L: 'R', R: 'L' } : { L: from, R: from }
      for (const p of POSES) for (const limb of ['arm', 'foot']) {
        const old = { L: e.poses[p][limb + 'L'], R: e.poses[p][limb + 'R'] }
        for (const s of SIDES) e.poses[p][limb + s] = structuredClone(old[source[s]])
      }
      e.hold = HOLDS.filter((h) => { const [kind, s] = h.split('.'); return e.hold.includes(`${kind}.${source[s]}`) })
    },
  },
  copyPose: {
    about: 'Ganze Haltung in die andere Position übernehmen (from: start oder end)',
    run(e, { from }) {
      oneOf(from, POSES, 'Position')
      e.poses[from === 'start' ? 'end' : 'start'] = structuredClone(e.poses[from])
    },
  },
  rename: {
    about: 'Name der Übung ändern (name)',
    run(e, { name }) {
      if (typeof name !== 'string' || !slug(name)) throw new Error('Name fehlt')
      e.name = name.trim()
    },
  },
  setTrainwiseId: {
    about: 'Übungs-ID aus TrainWise für die Dateinamen (id, null entfernt sie)',
    run(e, { id }) { e.trainwiseId = id === null ? null : number(id, 1, 1e9, 'Übungs-ID') },
  },
  setFigure: { about: 'Mann (m) oder Frau (f)', run(e, { figure }) { e.figure = oneOf(figure, ['m', 'f'], 'Figur') } },
  setMuscle: {
    about: 'Muskel als primary oder secondary einfärben, null nimmt die Farbe weg',
    run(e, { muscle, role }) {
      oneOf(muscle, MUSCLES, 'Muskel')
      if (role === null) delete e.muscles[muscle]
      else e.muscles[muscle] = oneOf(role, ['primary', 'secondary'], 'Rolle')
    },
  },
  setJoint: {
    about: 'Gelenk einstellen (joint, value in Grad; pose: start, end, both; side: L, R, both)',
    run(e, { joint, value, pose, side }) {
      const j = JOINTS[oneOf(joint, Object.keys(JOINTS), 'Gelenk')]
      number(value, j.min, j.max, j.label)
      if (!j.arm && !j.leg) {
        for (const p of several(pose, POSES, 'Position')) e.poses[p][joint] = value
        return
      }
      for (const s of several(side, SIDES, 'Seite')) {
        if (j.leg) for (const p of posesFor(e, 'foot.' + s, pose)) e.poses[p]['foot' + s][joint] = value
        else if (barOf(e)) throw new Error('Die Hände fassen die Stange, die Arme folgen ihr. Bitte moveBar oder moveElbow benutzen.')
        else if (e.hold.includes('hand.' + s)) throw new Error('Diese Hand ist festgehalten. Erst lösen, dann beugen oder drehen.')
        else for (const p of several(pose, POSES, 'Position'))
          e.poses[p]['arm' + s] = armFrom({ ...armAngles(e.poses[p]['arm' + s]), [joint]: value })
      }
    },
  },
  setStance: {
    about: 'Beide Füße gleich weit zur Seite stellen (width, 1 = hüftbreit), in beiden Positionen',
    run(e, { width }) {
      number(width, 0.3, 4, 'Fußabstand')
      for (const p of POSES) for (const s of SIDES) e.poses[p]['foot' + s].at[0] = width
    },
  },
  setEquipment: {
    about: 'Geräte der Übung (types: Liste aus kurzhantel, langhantel, matte, bank, box, klimmzugstange, latzug). Angaben vorhandener Geräte bleiben.',
    run(e, { types }) {
      if (!Array.isArray(types)) throw new Error('Geräte: Liste erwartet')
      const next = [...new Set(types)].map((type) =>
        e.equipment.find((g) => g.type === oneOf(type, GEAR, 'Gerät')) ?? { type, ...gearDefaults(type) })
      const inHands = next.filter((g) => ['kurzhantel', 'langhantel', 'klimmzugstange', 'latzug'].includes(g.type))
      if (inHands.length > 1) throw new Error('Nur ein Gerät passt in die Hände')
      if ((e.support === 'hang') !== next.some((g) => g.type === 'klimmzugstange')) throw new Error('Hang und Klimmzugstange gehören zusammen. Dafür eine neue Übung aus „Klimmzüge“ anlegen.')
      if (e.support !== 'seat' && next.some((g) => g.type === 'latzug')) throw new Error('Der Latzug braucht den Sitz. Dafür eine neue Übung aus „Latzug“ anlegen.')
      if (['plank', 'forearms'].includes(e.support) && inHands.length) throw new Error('Im Stütz sind die Hände am Boden')
      if (barOf({ equipment: next }) && e.hold.some((h) => h.startsWith('hand'))) throw new Error('Erst die festgehaltenen Hände lösen')
      e.equipment = next
    },
  },
  setIsometric: {
    about: 'Halteübung ohne Bewegung (on): nur ein Standbild, es gilt die Startposition',
    run(e, { on }) { if (typeof on !== 'boolean') throw new Error('on: true oder false erwartet'); e.isometric = on; if (on) e.still = 0 },
  },
  setTiming: {
    about: 'Sekunden für forward, holdEnd, back und holdStart',
    run(e, args) {
      for (const [k, v] of Object.entries(args))
        e.timing[oneOf(k, ['forward', 'holdEnd', 'back', 'holdStart'], 'Tempo')] =
          number(v, k.startsWith('hold') ? 0 : 0.3, 5, 'Tempo')
    },
  },
  setCamera: {
    about: 'Blick: turn (Grad, 0 = von vorne), lift (Grad), zoom, crop (full oder upper)',
    run(e, args) {
      if (args.turn !== undefined) e.camera.turn = ((number(args.turn, -1e4, 1e4, 'Drehung') % 360) + 360) % 360
      if (args.lift !== undefined) e.camera.lift = number(args.lift, -10, 80, 'Höhe')
      if (args.zoom !== undefined) e.camera.zoom = number(args.zoom, 0.5, 3, 'Zoom')
      if (args.crop !== undefined) e.camera.crop = oneOf(args.crop, ['full', 'upper'], 'Ausschnitt')
    },
  },
  setStill: {
    about: 'Welche Stelle der Bewegung das Standbild zeigt (at: 0 = Start, 1 = Ende)',
    run(e, { at }) { e.still = number(at, 0, 1, 'Standbild') },
  },
}

/** Körperbau der Vorlage: So groß sind die beiden Figuren von sich aus */
const BODY = { m: { build: 0, shoulders: 0, hips: 0, height: 173 }, f: { build: 0, shoulders: 0, hips: 0, height: 160 } }
/** Aussehen aus älteren Dateien um die Regler für Körperbau und Kleidung ergänzen */
export const upgradeLook = (l) => ({
  ...l,
  body: Object.fromEntries(Object.entries(BODY).map(([sex, d]) => [sex, { ...d, ...l.body?.[sex] }])),
  clothing: { shorts: 0, top: 0, ...l.clothing },
})

export const LOOK_COMMANDS = {
  setColor: {
    about: 'Farbe ändern (part: primary, secondary, cloth, gearLight, gearDark; color: #rrggbb)',
    run(l, { part, color }) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Farbe bitte als #rrggbb')
      l.colors[oneOf(part, Object.keys(l.colors), 'Farbe')] = color.toLowerCase()
    },
  },
  setBody: {
    about: 'Körperbau einer Figur (figure: m oder f): build (-1 schlank bis 1 kräftig), shoulders und hips (-1 schmal bis 1 breit), height in cm (150 bis 200)',
    run(l, { figure, ...args }) {
      const body = l.body[oneOf(figure, ['m', 'f'], 'Figur')]
      for (const [k, v] of Object.entries(args))
        body[oneOf(k, ['build', 'shoulders', 'hips', 'height'], 'Körperbau')] = k === 'height' ? number(v, 150, 200, 'Größe') : number(v, -1, 1, 'Körperbau')
    },
  },
  resetBody: { about: 'Körperbau einer Figur (figure: m oder f) zurück auf die Vorlage', run(l, { figure }) { l.body[oneOf(figure, ['m', 'f'], 'Figur')] = { ...BODY[figure] } } },
  setClothing: {
    about: 'Kleidung: shorts (Hosenlänge, 0 kurz bis 1 knapp übers Knie), top (Oberteil der Frau, 0 kurz bis 1 bis zum Bund)',
    run(l, args) { for (const [k, v] of Object.entries(args)) l.clothing[oneOf(k, ['shorts', 'top'], 'Kleidung')] = number(v, 0, 1, 'Länge') },
  },
  setMuscleMass: { about: 'Muskelmasse von 0 bis 1', run(l, { value }) { l.muscleMass = number(value, 0, 1, 'Muskelmasse') } },
  setLight: {
    about: 'Helligkeit: key (Hauptlicht), rim (Licht von hinten), ambient (Umgebung)',
    run(l, args) {
      for (const [k, v] of Object.entries(args)) l.light[oneOf(k, ['key', 'rim', 'ambient'], 'Licht')] = number(v, 0, 6, 'Licht')
    },
  },
}

export function apply(commands, state, { command, ...args }, bodies) {
  if (!Object.hasOwn(commands, command)) throw new Error(`Befehl „${command}“ gibt es nicht`)
  const next = structuredClone(state)
  commands[command].run(next, args, bodies)
  return next
}
