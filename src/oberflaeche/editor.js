import { createStage } from '../bild/buehne.js'
import figure from '../figur/daten/figure.json'
import { skeletons } from '../figur/form.js'
import { footPoint, own, posed } from '../figur/pose.js'
import { apply, EXERCISE_COMMANDS, LOOK_COMMANDS } from '../kern/befehle.js'
import { armAngles, barOf, duration, fileNames, GEAR, JOINTS, MUSCLES, phaseAt, SUPPORTS, timeline } from '../kern/uebung.js'

const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}
const MUSCLE_LABELS = {
  schultern: 'Schultern', brust: 'Brust', bizeps: 'Bizeps', trizeps: 'Trizeps', bauch: 'Bauch',
  oberer_ruecken: 'Oberer Rücken', unterer_ruecken: 'Unterer Rücken', gesaess: 'Gesäß',
  quadrizeps: 'Quadrizeps', beinbeuger: 'Beinbeuger', waden: 'Waden',
}
const GEAR_LABELS = {
  kurzhantel: 'Kurzhanteln', langhantel: 'Langhantel', matte: 'Matte', bank: 'Bank', box: 'Box',
  klimmzugstange: 'Klimmzugstange', latzug: 'Latzug',
}
/** Welche Regler für den Körper es je nach Auflage gibt */
const BODY_JOINTS = {
  stand: ['hips', 'hipsForward', 'lean', 'spine', 'neck'], plank: ['lift', 'spine', 'neck'], forearms: ['spine', 'neck'],
}
const COLOR_LABELS = { primary: 'Hauptmuskeln', secondary: 'Sekundäre', cloth: 'Kleidung', gearLight: 'Gerät hell', gearDark: 'Gerät dunkel' }

const reports = new Map() // Stand laut Server
let id, pose = 'start', side = 'both'
let at = 0, playing = false, busy = false
let draft = null // Vorschau beim Ziehen eines Reglers, noch nicht gespeichert

const exercise = () => draft?.exercise ?? reports.get(id).state
/** Zwei Ansichten: „pose“ zum Ziehen mit eigenem Blick auf die ganze Figur, „picture“ wie in der Ausgabe */
let mode = 'pose'
const work = { turn: 35, lift: 6, zoom: 1, crop: 'full' }
const shown = () => (mode === 'pose' ? { ...exercise(), camera: { ...work } } : exercise())
const look = () => draft?.look ?? reports.get('aussehen').state
const bodies = () => skeletons(figure, look())
const status = (text) => { $('status').textContent = text }

async function call(path, data = {}, type = 'application/json') {
  const response = await fetch('/api/' + path, { method: 'POST', headers: { 'content-type': type }, body: type === 'application/json' ? JSON.stringify(data) : data })
  const answer = await response.json()
  if (!response.ok) throw new Error(answer.error)
  return answer
}
/** Jede Änderung: Befehl an den Server, der speichert und meldet den neuen Stand */
async function run(target, command, args = {}) {
  try { receive(await call('befehl/' + target, { command, ...args })) } catch (e) { status('Nicht übernommen: ' + e.message); draft = null; panel(); refresh() }
}
const change = (command, args) => run(id, command, args)

function receive(report) {
  const same = JSON.stringify(reports.get(report.id)) === JSON.stringify(report)
  reports.set(report.id, report)
  if (report.id === id || report.id === 'aussehen') draft = null
  if (same) return
  if (!playing) status('')
  list(); panel(); refresh()
}

// --- Bild ---------------------------------------------------------------------------------------

const stage = await createStage($('canvas'))
let wanted = null, drawing = false
/** Zeichnen: beim Ziehen grob und sofort, danach fein. Es zählt immer nur der letzte Wunsch. */
async function refresh(fine = true) {
  wanted = { fine }
  if (drawing || busy) return
  drawing = true
  try {
    while (wanted) {
      const { fine } = wanted
      wanted = null
      await stage.setUp(shown(), look())
      stage.draw(at, { fine })
      placeGrips(fine)
      if (!fine) await new Promise(requestAnimationFrame)
    }
  } catch (e) { status('Bild nicht gezeichnet: ' + e.message) } finally { drawing = false }
}

const go = (t) => { at = t; $('time').value = t }
async function play() {
  playing = !playing
  $('play').textContent = playing ? 'Anhalten' : 'Abspielen'
  if (!playing) { status(''); return refresh() }
  $('grips').replaceChildren()
  // Erst alle Einzelbilder rechnen, dann flüssig abspielen; nach einer Änderung von vorne
  let known = ''
  let begin = 0
  while (playing) {
    const e = shown()
    const now = JSON.stringify([e, look()])
    if (now !== known) {
      known = now
      await stage.setUp(e, look())
      const steps = timeline(e.timing, look().output.fps)
      for (const [i, { t }] of steps.entries()) {
        if (!playing) return
        if (stage.isReady(t)) continue
        stage.frameAt(t)
        status(`Bewegung wird gerechnet: ${Math.round((100 * i) / steps.length)} %`)
        await new Promise(requestAnimationFrame)
      }
      status(`Schleife: ${duration(e.timing).toFixed(2).replace('.', ',')} Sekunden`)
      begin = performance.now()
      if (JSON.stringify([shown(), look()]) !== known) continue
    }
    const s = ((performance.now() - begin) / 1000) % duration(e.timing)
    // Nächstes der gerechneten Bilder zeigen, genau wie in der ausgegebenen Datei
    let left = s * 1000, frame = 0
    const steps = timeline(e.timing, look().output.fps)
    while (frame < steps.length - 1 && left > steps[frame].ms) left -= steps[frame++].ms
    if (!busy) { go(phaseAt(e.timing, s)); stage.draw(steps[frame].t) }
    await new Promise(requestAnimationFrame)
  }
}
$('play').onclick = play
const stop = () => { if (playing) play() }
$('time').oninput = (e) => { stop(); at = +e.target.value; refresh(false) }
$('time').onchange = () => refresh()
$('dark').onclick = () => {
  const on = $('paper').classList.toggle('dark')
  $('dark').setAttribute('aria-pressed', on)
  $('dark').textContent = on ? 'Hell' : 'Dunkel'
}

// Blick mit der Maus drehen, mit dem Rad zoomen: beim Posieren nur die Arbeitsansicht, sonst die Ausgabe
const setWork = (camera) => { Object.assign(work, camera); if (!playing) refresh(false) }
let grab = null
$('canvas').onpointerdown = (e) => { grab = { x: e.clientX, y: e.clientY, camera: { ...shown().camera } }; $('canvas').setPointerCapture(e.pointerId) }
$('canvas').onpointermove = (e) => {
  if (!grab) return
  const turn = Math.round((((grab.camera.turn - (e.clientX - grab.x) * 0.5) % 360) + 360) % 360)
  const lift = Math.round(Math.min(80, Math.max(-10, grab.camera.lift + (e.clientY - grab.y) * 0.3)))
  if (mode === 'pose') setWork({ turn, lift })
  else preview('setCamera', { turn, lift })
}
$('canvas').onpointerup = $('canvas').onpointercancel = () => {
  const c = draft?.exercise?.camera
  if (grab && mode === 'pose') refresh()
  else if (grab && c) change('setCamera', { turn: c.turn, lift: c.lift })
  grab = null
}
let wheel
$('canvas').addEventListener('wheel', (e) => {
  e.preventDefault()
  const zoom = +Math.min(3, Math.max(0.5, shown().camera.zoom * Math.exp(-e.deltaY * 0.001))).toFixed(2)
  if (mode === 'pose') setWork({ zoom })
  else preview('setCamera', { zoom })
  clearTimeout(wheel)
  wheel = setTimeout(() => (mode === 'pose' ? refresh() : change('setCamera', { zoom })), 250)
}, { passive: false })

// --- Ziehen an der Figur ------------------------------------------------------------------------

const GRIPS = {
  hand: ['moveHand', 'Hand'], elbow: ['moveElbow', 'Ellbogen'], foot: ['moveFoot', 'Fuß'],
  knee: ['moveKnee', 'Knie'], hips: ['moveHips', 'Hüfte'], bar: ['moveBar', 'Stange'],
}
const SIDE_LABELS = { L: 'links', R: 'rechts' }
let pull = null
/** Griffe liegen als Knöpfe über dem Bild; es gibt sie nur in Start- und Endposition. */
function placeGrips(fine) {
  const box = $('grips')
  if (mode !== 'pose' || playing || (at !== 0 && at !== 1)) return box.replaceChildren()
  const all = stage.grips(at, fine)
  if (box.children.length !== all.length)
    box.replaceChildren(...all.map(({ kind, side: s }) => {
      const b = el('button', { type: 'button', tabIndex: -1 })
      b.dataset.part = s ? `${kind}.${s}` : kind
      b.ariaLabel = b.title = `${GRIPS[kind][1]}${s ? ' ' + SIDE_LABELS[s] : ''} ziehen`
      b.onpointerdown = (e) => startPull(e, b, kind, s)
      b.onpointermove = movePull
      b.onpointerup = b.onpointercancel = endPull
      return b
    }))
  all.forEach((g, i) => {
    const b = box.children[i]
    b.style.left = g.x * 100 + '%'
    b.style.top = g.y * 100 + '%'
    b.className = `grip${['elbow', 'knee'].includes(g.kind) ? ' small' : ''}${exercise().hold.includes(b.dataset.part) ? ' held' : ''}${pull?.button === b ? ' active' : ''}`
  })
}
const spot = (e) => { const r = $('canvas').getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] }
function startPull(e, button, kind, s) {
  e.preventDefault()
  button.setPointerCapture(e.pointerId)
  const grip = stage.grips(at, false).find((g) => g.kind === kind && g.side === s)
  // Hände an der Stange bewegen sich nur gemeinsam mit ihr
  if (kind === 'hand' && barOf(exercise())) { kind = 'bar'; s = undefined }
  // Gezogen wird ab der heutigen Lage; beim Fuß zählt das Gelenk bei flachem Fuß
  const begin = kind === 'foot' ? own(footPoint(bodies()[exercise().figure], posed(exercise(), pose), s), s)
    : kind === 'bar' ? stage.frameAt(at, false).barAt.clone() : grip.at.clone()
  pull = { button, kind, side: s, begin, through: grip.at, from: stage.pick(...spot(e), grip.at, kind === 'bar'), args: null }
  stage.freeze(true)
}
function movePull(e) {
  if (!pull) return
  const to = stage.pick(...spot(e), pull.through, pull.kind === 'bar').sub(pull.from).add(pull.begin)
  const { side: s, kind } = pull
  const cm = (v) => +(v * 10).toFixed(1)
  // „Beide Seiten“: die andere Seite macht es gespiegelt mit
  const out = s ? own(to, s) : to
  pull.args = [GRIPS[kind][0], { pose, to: [cm(out.x), cm(out.y), cm(out.z)].map((v) => Math.max(-400, Math.min(400, v))), ...(s && { side: side === 'both' ? 'both' : s }) }]
  preview(...pull.args)
}
async function endPull() {
  if (!pull) return
  const { args } = pull
  pull = null
  stage.freeze(false)
  if (args) await change(...args)
  refresh()
}

function modes() {
  const aimAt = (turn) => () => { work.turn = turn; work.lift = 6; refresh() }
  $('modes').replaceChildren(
    choice([['pose', 'Haltung ziehen'], ['picture', 'Bild wie ausgegeben']], mode, (m) => { mode = m; if (m === 'pose' && !playing) go(pose === 'start' ? 0 : 1); modes(); refresh() }),
    ...(mode === 'pose' ? [['Vorne', 0], ['Seite', 90], ['Hinten', 180]].map(([label, turn]) => el('button', { className: 'button small', textContent: label, onclick: aimAt(turn) })) : []))
}

// --- Einstellungen -------------------------------------------------------------------------------

/** Befehl nur zeigen, nicht speichern: derselbe Befehl wie beim Loslassen */
function preview(command, args, target = 'exercise') {
  try {
    const next = target === 'exercise' ? { exercise: apply(EXERCISE_COMMANDS, reports.get(id).state, { command, ...args }, bodies()) }
      : { look: apply(LOOK_COMMANDS, reports.get('aussehen').state, { command, ...args }) }
    draft = next
    if (!playing) refresh(false)
  } catch (e) { status(e.message) }
}
function slider(label, value, { min, max, step = 1, unit = '' }, args, target = 'exercise') {
  const range = el('input', { type: 'range', min, max, step, value, ariaLabel: label })
  const field = el('input', { className: 'input', type: 'number', min, max, step, value, ariaLabel: `${label}${unit && ' in ' + unit}` })
  const save = (v) => run(target === 'exercise' ? id : 'aussehen', ...args(v))
  range.oninput = () => { field.value = range.value; preview(...args(+range.value), target) }
  range.onchange = () => save(+range.value)
  field.onchange = () => save(+field.value)
  return el('div', { className: 'slider' }, el('span', { textContent: label }), range, field)
}
function choice(options, value, pick) {
  return el('div', { className: 'segmented' }, ...options.map(([v, label]) =>
    el('button', { textContent: label, className: v === value ? 'active' : '', ariaPressed: v === value, onclick: () => pick(v) })))
}
const card = (title, ...children) => el('section', { className: 'card' }, el('h2', { textContent: title }), ...children)

function panel() {
  const e = exercise(), l = look()
  $('undo').disabled = !reports.get(id).canUndo
  $('redo').disabled = !reports.get(id).canRedo
  const angles = armAngles(e.poses[pose][side === 'R' ? 'armR' : 'armL'])
  const foot = e.poses[pose][side === 'R' ? 'footR' : 'footL']
  const joint = (name) => {
    const j = JOINTS[name]
    return slider(j.label, j.arm ? angles[name] : j.leg ? foot[name] : e.poses[pose][name], j,
      (value) => ['setJoint', { joint: name, value, pose, ...((j.arm || j.leg) && { side }) }])
  }
  const heldHand = (side === 'both' ? ['L', 'R'] : [side]).some((s) => e.hold.includes('hand.' + s))
  const keep = (part, label) => el('label', {}, el('input', { type: 'checkbox', checked: e.hold.includes(part), onchange: (x) => change('hold', { part, on: x.target.checked, pose }) }), label)
  const action = (label, command, args) => el('button', { className: 'button small', textContent: label, onclick: () => change(command, args) })
  const names = Object.keys(JOINTS)
  const bar = barOf(e), toes = ['plank', 'forearms'].includes(e.support)
  const setBar = (label, key, options) => [el('span', { className: 'muted small', textContent: label }), choice(options, bar[key], (v) => change('setBar', { [key]: v }))]
  $('play').disabled = !!e.isometric
  const time = (key, label, min) => slider(label, e.timing[key], { min, max: 5, step: 0.05, unit: 's' }, (v) => ['setTiming', { [key]: v }])
  $('panel').replaceChildren(
    card('Haltung',
      el('span', { className: 'tag', style: 'align-self:flex-start', textContent: SUPPORTS[e.support] }),
      e.isometric ? '' : choice([['start', 'Startposition'], ['end', 'Endposition']], pose, (p) => { stop(); pose = p; go(p === 'start' ? 0 : 1); panel(); refresh() }),
      choice([['both', 'Beide Seiten'], ['L', 'Links'], ['R', 'Rechts']], side, (s) => { side = s; panel() }),
      ...(bar ? [
        slider('Griffweite', bar.width, { min: 0.4, max: 2.6, step: 0.05 }, (width) => ['setBar', { width }]),
        ...setBar('Griff', 'grip', [['over', 'Obergriff'], ['under', 'Untergriff']]),
        ...(bar.type === 'langhantel' ? setBar('Langhantel', 'carried', [['hands', 'In den Händen'], ['back', 'Auf dem Rücken']]) : []),
        el('p', { className: 'muted small', textContent: e.support === 'hang' ? 'Zum Hochziehen im Bild an der Hüfte ziehen.' : bar.carried === 'back' ? 'Die Stange folgt dem Rücken.' : 'Zum Bewegen im Bild an einer Hand ziehen.' })]
        : heldHand ? [el('p', { className: 'muted small', textContent: 'Hand ist festgehalten. Zum Beugen oder Drehen erst lösen; der Ellbogen lässt sich im Bild schwenken.' })]
        : names.filter((n) => JOINTS[n].arm).map(joint)),
      el('h3', { textContent: 'Körper' }), ...(BODY_JOINTS[e.support] ?? ['lean', 'spine', 'neck']).map(joint),
      ...(toes ? [] : [el('h3', { textContent: 'Füße' }), slider('Fußabstand', foot.at[0], { min: 0.3, max: 4, step: 0.05 }, (width) => ['setStance', { width }]),
      ...names.filter((n) => JOINTS[n].leg).map(joint)])),
    toes || e.isometric ? '' : card('Festhalten', el('span', { className: 'muted small', textContent: 'Festgehaltenes bleibt während der ganzen Bewegung an dieser Stelle.' }),
      el('div', { className: 'holds' }, ...(bar ? [] : [keep('hand.L', 'Linke Hand'), keep('hand.R', 'Rechte Hand')]), keep('foot.L', 'Linker Fuß'), keep('foot.R', 'Rechter Fuß'))),
    card('Spiegeln und übernehmen', el('div', { className: 'form-actions' },
      action('Links auf rechts', 'mirror', { from: 'L' }), action('Rechts auf links', 'mirror', { from: 'R' }), action('Seiten tauschen', 'mirror', { from: 'swap' }),
      pose === 'end' ? action('Startposition hierher übernehmen', 'copyPose', { from: 'start' }) : action('Endposition hierher übernehmen', 'copyPose', { from: 'end' }))),
    card('Figur und Gerät',
      choice([['m', 'Mann'], ['f', 'Frau']], e.figure, (figure) => change('setFigure', { figure })),
      el('div', { className: 'chips' }, ...GEAR.map((type) => {
        const on = e.equipment.some((g) => g.type === type)
        return el('button', { className: `chip${on ? ' selected' : ''}`, ariaPressed: on, textContent: GEAR_LABELS[type],
          onclick: () => change('setEquipment', { types: on ? e.equipment.map((g) => g.type).filter((t) => t !== type) : [...e.equipment.map((g) => g.type), type] }) })
      })),
      ...e.equipment.filter((g) => g.type === 'box').flatMap((g) => [
        slider('Höhe der Box', g.height, { min: 10, max: 110, unit: 'cm' }, (height) => ['setBox', { height }]),
        slider('Box nach vorne', g.forward, { min: -150, max: 150, unit: 'cm' }, (forward) => ['setBox', { forward }])])),
    card('Muskeln', el('span', { className: 'muted small', textContent: 'Antippen wechselt: Hauptmuskel, sekundär, ohne Farbe' }),
      el('div', { className: 'chips' }, ...MUSCLES.map((m) => {
        const role = e.muscles[m]
        return el('button', { className: 'chip ' + (role ?? ''), textContent: MUSCLE_LABELS[m], title: { primary: 'Hauptmuskel', secondary: 'Sekundär' }[role] ?? 'Ohne Farbe',
          onclick: () => change('setMuscle', { muscle: m, role: { undefined: 'primary', primary: 'secondary', secondary: null }[role] }) })
      }))),
    e.isometric ? '' : card('Tempo', time('forward', 'Hinweg', 0.3), time('holdEnd', 'Pause am Ende', 0), time('back', 'Rückweg', 0.3), time('holdStart', 'Pause am Start', 0)),
    card('Ausschnitt',
      choice([['full', 'Ganze Figur'], ['upper', 'Oberkörper']], e.camera.crop, (crop) => change('setCamera', { crop })),
      slider('Drehung', e.camera.turn, { min: 0, max: 359, unit: 'Grad' }, (turn) => ['setCamera', { turn }]),
      slider('Höhe', e.camera.lift, { min: -10, max: 80, unit: 'Grad' }, (lift) => ['setCamera', { lift }]),
      slider('Zoom', e.camera.zoom, { min: 0.5, max: 3, step: 0.01 }, (zoom) => ['setCamera', { zoom }]),
      el('label', { className: 'switch-row' }, 'Halteübung, nur Standbild', el('input', { type: 'checkbox', className: 'switch', checked: !!e.isometric, onchange: (x) => { stop(); pose = 'start'; go(0); change('setIsometric', { on: x.target.checked }) } })),
      e.isometric ? '' : slider('Standbild zeigt', e.still, { min: 0, max: 1, step: 0.05 }, (v) => ['setStill', { at: v }])),
    el('button', { className: 'button danger small', textContent: 'Übung löschen', style: 'align-self:flex-start', onclick: () => { $('removeText').textContent = `„${e.name}“ kommt in den Ordner uebungen/papierkorb. Fertige Bilder bleiben.`; $('removeDialog').showModal() } }),
    card('Aussehen (gilt für alle Übungen)',
      el('div', { className: 'colors' }, ...Object.entries(l.colors).map(([part, color]) =>
        el('label', {}, el('input', { type: 'color', value: color, onchange: (x) => run('aussehen', 'setColor', { part, color: x.target.value }) }), COLOR_LABELS[part]))),
      el('h3', { textContent: `Körperbau ${e.figure === 'm' ? 'Mann' : 'Frau'}` }),
      ...[['build', 'Schlank bis kräftig'], ['shoulders', 'Schultern'], ['hips', 'Hüfte']].map(([k, label]) =>
        slider(label, l.body[e.figure][k], { min: -1, max: 1, step: 0.1 }, (v) => ['setBody', { figure: e.figure, [k]: v }], 'look')),
      slider('Größe', l.body[e.figure].height, { min: 150, max: 200, unit: 'cm' }, (height) => ['setBody', { figure: e.figure, height }], 'look'),
      el('button', { className: 'button small', textContent: 'Körperbau zurücksetzen', onclick: () => run('aussehen', 'resetBody', { figure: e.figure }) }),
      el('h3', { textContent: 'Kleidung' }),
      slider('Hosenlänge', l.clothing.shorts, { min: 0, max: 1, step: 0.05 }, (shorts) => ['setClothing', { shorts }], 'look'),
      e.figure === 'f' ? slider('Oberteil', l.clothing.top, { min: 0, max: 1, step: 0.05 }, (top) => ['setClothing', { top }], 'look') : '',
      el('h3', { textContent: 'Muskeln und Licht' }),
      slider('Muskelmasse', l.muscleMass, { min: 0, max: 1, step: 0.05 }, (value) => ['setMuscleMass', { value }], 'look'),
      slider('Hauptlicht', l.light.key, { min: 0, max: 6, step: 0.1 }, (key) => ['setLight', { key }], 'look'),
      slider('Umgebungslicht', l.light.ambient, { min: 0, max: 2, step: 0.02 }, (ambient) => ['setLight', { ambient }], 'look'),
      el('button', { className: 'button small', textContent: 'Aussehen rückgängig', disabled: !reports.get('aussehen').canUndo, onclick: () => run('aussehen', 'undo') })),
  )
  $('panel').style.setProperty('--c1', l.colors.primary)
  $('panel').style.setProperty('--c2', l.colors.secondary)
}
function list() {
  const all = [...reports.values()].filter((r) => r.id !== 'aussehen')
  $('exercise').replaceChildren(...all.map((r) => el('option', { value: r.id, textContent: r.state.name, selected: r.id === id })))
}
function open(next) { stop(); id = next; draft = null; go(0); pose = 'start'; list(); panel(); refresh() }
$('exercise').onchange = (e) => open(e.target.value)
/** Übungen neu laden, wenn eine dazukommt oder verschwindet (auch durch Claude) */
async function reload() {
  const all = await (await fetch('/api/alles')).json()
  for (const k of reports.keys()) if (k !== 'aussehen' && !all.exercises.some((r) => r.id === k)) reports.delete(k)
  for (const r of [...all.exercises, all.look]) reports.set(r.id, r)
  if (reports.has(id)) list()
  else open(all.exercises[0].id)
}
$('create').onclick = () => {
  $('newFrom').replaceChildren(...[...reports.values()].filter((r) => r.id !== 'aussehen').map((r) =>
    el('option', { value: r.id, textContent: `${r.state.name} (${SUPPORTS[r.state.support]})`, selected: r.id === id })))
  $('newName').value = $('newError').textContent = ''
  $('createDialog').showModal()
}
$('createCancel').onclick = () => $('createDialog').close()
$('createForm').onsubmit = async (e) => {
  e.preventDefault()
  try {
    const made = await call('neu', { name: $('newName').value, from: $('newFrom').value })
    reports.set(made.id, made)
    $('createDialog').close()
    open(made.id)
  } catch (error) { $('newError').textContent = error.message }
}
$('removeNo').onclick = () => $('removeDialog').close()
$('removeYes').onclick = async () => {
  $('removeDialog').close()
  try { await call('loeschen/' + id); await reload() } catch (e) { status(e.message) }
}
$('undo').onclick = () => change('undo')
$('redo').onclick = () => change('redo')
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
  e.preventDefault()
  change(e.shiftKey ? 'redo' : 'undo')
})

// --- Ausgabe ------------------------------------------------------------------------------------

/** Standbild und Animation der Übungen nach ausgabe/neu schreiben */
async function exportAll(ids = [...reports.keys()].filter((k) => k !== 'aussehen')) {
  stop()
  busy = true
  for (const b of [$('export'), $('exportAll')]) b.disabled = true
  const written = []
  try {
    await call('verwerfen')
    for (const [i, key] of ids.entries()) {
      const e = reports.get(key).state, names = fileNames(e)
      const files = await stage.exportFiles(e, reports.get('aussehen').state, (p) =>
        status(`${e.name} (${i + 1} von ${ids.length}): ${Math.round(p * 100)} %`))
      for (const [kind, data] of Object.entries(files)) if (data) {
        await call('bilder/' + names[kind], data, 'image/webp')
        written.push({ name: names[kind], bytes: data.length })
      }
    }
    status(`${written.length} Bilder ausgegeben`)
  } finally {
    busy = false
    for (const b of [$('export'), $('exportAll')]) b.disabled = false
    refresh()
  }
  return written
}
/** Knopf zeigen, solange ungeprüfte Bilder bereitliegen, auch wenn Claude sie ausgegeben hat */
async function pending() {
  $('review').hidden = !(await (await fetch('/api/bilder')).json()).fresh.length
}
$('review').onclick = () => compare()
async function compare() {
  const { current, fresh } = await (await fetch('/api/bilder')).json()
  const image = (folder, name, label) => el('figure', {}, el('img', { src: `/api/bilder/${folder}/${name}?${Date.now()}`, alt: `${label}: ${name}` }), el('figcaption', { textContent: `${label}: ${name}` }))
  $('pairs').replaceChildren(...fresh.map((n) => el('div', { className: 'pair' },
    current.includes(n) ? image('aktuell', n, 'Bisher') : el('div', { className: 'none', textContent: 'Noch kein Bild' }), image('neu', n, 'Neu'))))
  $('compare').showModal()
}
const exportAndCompare = async (ids) => { try { await exportAll(ids); await compare() } catch (e) { status('Ausgabe abgebrochen: ' + e.message) } }
$('export').onclick = () => exportAndCompare([id])
$('exportAll').onclick = () => exportAndCompare()
$('accept').onclick = async () => { const n = await call('uebernehmen'); $('compare').close(); status(`${n.length} Bilder liegen im Ordner „ausgabe“`) }
$('discard').onclick = async () => { await call('verwerfen'); $('compare').close(); status('Neue Bilder verworfen') }

// --- Start --------------------------------------------------------------------------------------

const all = await (await fetch('/api/alles')).json()
for (const r of [...all.exercises, all.look]) reports.set(r.id, r)
id = all.exercises[0].id
import.meta.hot?.on('editor:state', receive)
import.meta.hot?.on('editor:list', reload)
import.meta.hot?.on('editor:pictures', pending)
pending()
list(); panel(); modes(); go(0)
await refresh()
/** Für scripts/ausgeben.mjs */
const VIEWS = { front: { turn: 0, lift: 6 }, side: { turn: 90, lift: 6 }, back: { turn: 180, lift: 6 }, top: { turn: 0, lift: 75 } }
/** Bild einer Stelle für Claude: view ``output`` wie ausgegeben, sonst ganze Figur aus dieser Richtung */
async function snapshot(key, t, view, size = 640) {
  const latest = await (await fetch('/api/alles')).json()
  const e = latest.exercises.find((r) => r.id === key)?.state
  if (!e) throw new Error(`Übung „${key}“ gibt es nicht`)
  await stage.setUp(view === 'output' ? e : { ...e, camera: { ...VIEWS[view], zoom: 1, crop: 'full' } }, latest.look.state)
  const out = new OffscreenCanvas(size, size), pen = out.getContext('2d')
  pen.fillStyle = '#fff'
  pen.fillRect(0, 0, size, size)
  pen.drawImage(stage.picture(t, size).canvas, 0, 0)
  const bytes = new Uint8Array(await (await out.convertToBlob({ type: 'image/jpeg', quality: 0.88 })).arrayBuffer())
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
}
window.editor = { exportAll, snapshot, reload }
