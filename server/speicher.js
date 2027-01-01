// Liest und schreibt Übungen, Aussehen und fertige Bilder als Dateien im Projekt. Jede Änderung geht
// durch ``run`` (Befehle aus src/kern/befehle.js). Deshalb gilt Rückgängig für alle: Editor und Claude.
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { skeletons } from '../src/figur/form.js'
import { apply, EXERCISE_COMMANDS, LOOK_COMMANDS, upgradeLook } from '../src/kern/befehle.js'
import { slug, upgrade } from '../src/kern/uebung.js'

/** Gehört zum Programm, nicht zu den Daten: deshalb immer neben diesem Code */
const figure = JSON.parse(await readFile(new URL('../src/figur/daten/figure.json', import.meta.url), 'utf8'))

const STEPS = 200
const ID = /^[a-z0-9][a-z0-9-]*$/
const FILE = /^[a-z0-9][a-z0-9-]*\.webp$/
const check = (value, pattern) => {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Error('Ungültiger Name')
  return value
}

export function openStore(root) {
  const history = new Map() // Kennung → { undo: [], redo: [] }
  const past = (id) => history.get(id) ?? history.set(id, { undo: [], redo: [] }).get(id)
  const path = (id) => (id === 'aussehen' ? join(root, 'figur/aussehen.json') : join(root, 'uebungen', check(id, ID) + '.json'))
  const read = async (id) => {
    const state = JSON.parse(await readFile(path(id), 'utf8'))
    return id === 'aussehen' ? upgradeLook(state) : upgrade(state)
  }
  // Erst daneben schreiben, dann umbenennen: So bleibt nie eine halbe Datei zurück.
  const write = async (id, state) => {
    await writeFile(path(id) + '.neu', JSON.stringify(state, null, 2) + '\n')
    await rename(path(id) + '.neu', path(id))
  }
  // Befehle nacheinander ausführen, sonst überschreiben sich zwei gleichzeitige
  let queue = Promise.resolve()
  const inTurn = (work) => {
    const result = queue.then(work)
    queue = result.catch(() => {})
    return result
  }
  const report = (id, state) => ({ id, state, canUndo: past(id).undo.length > 0, canRedo: past(id).redo.length > 0 })
  const list = async (folder, pattern) => (await readdir(join(root, folder)).catch(() => [])).filter((f) => pattern.test(f)).sort()

  return {
    async all() {
      const ids = (await list('uebungen', /^[a-z0-9-]+\.json$/)).map((f) => f.slice(0, -5))
      return { exercises: await Promise.all(ids.map(async (id) => report(id, await read(id)))), look: report('aussehen', await read('aussehen')) }
    },
    get: async (id) => report(id, await read(id)),
    run: (id, action) => inTurn(async () => {
      const now = await read(id)
      const { undo, redo } = past(id)
      let next
      if (action.command === 'undo' || action.command === 'redo') {
        const [from, to] = action.command === 'undo' ? [undo, redo] : [redo, undo]
        if (!from.length) return report(id, now)
        next = from.pop()
        to.push(now)
      } else {
        next = apply(id === 'aussehen' ? LOOK_COMMANDS : EXERCISE_COMMANDS, now, action, skeletons(figure, await read('aussehen')))
        if (JSON.stringify(next) === JSON.stringify(now)) return report(id, now)
        undo.push(now)
        if (undo.length > STEPS) undo.shift()
        redo.length = 0
      }
      await write(id, next)
      return report(id, next)
    }),
    /** Neue Übung als Kopie einer vorhandenen: Haltung, Geräte und Kamera kommen von dort */
    create: ({ name, from }) => inTurn(async () => {
      if (typeof name !== 'string' || !slug(name)) throw new Error('Name fehlt')
      const id = check(slug(name), ID)
      if (id === 'aussehen' || (await access(path(id)).then(() => true, () => false))) throw new Error(`„${name.trim()}“ gibt es schon`)
      await write(id, { ...(await read(check(from, ID))), name: name.trim(), trainwiseId: null })
      return report(id, await read(id))
    }),
    /** Übung in uebungen/papierkorb verschieben; von dort lässt sie sich zurücklegen */
    remove: (id) => inTurn(async () => {
      if (id === 'aussehen') throw new Error('Das Aussehen lässt sich nicht löschen')
      if ((await list('uebungen', /^[a-z0-9-]+\.json$/)).length < 2) throw new Error('Die letzte Übung bleibt')
      await mkdir(join(root, 'uebungen/papierkorb'), { recursive: true })
      await rename(path(id), join(root, 'uebungen/papierkorb', `${id}-${Date.now()}.json`))
      history.delete(id)
    }),
    /** Neue Bilder liegen zuerst in ausgabe/neu und ersetzen die alten erst nach dem Vergleich. */
    async savePicture(name, data) {
      check(name, FILE)
      await mkdir(join(root, 'ausgabe/neu'), { recursive: true })
      await writeFile(join(root, 'ausgabe/neu', name), data)
    },
    async pictures() { return { current: await list('ausgabe', FILE), fresh: await list('ausgabe/neu', FILE) } },
    picture: (folder, name) => readFile(join(root, folder === 'neu' ? 'ausgabe/neu' : 'ausgabe', check(name, FILE))),
    async accept() {
      const names = await list('ausgabe/neu', FILE)
      for (const n of names) await rename(join(root, 'ausgabe/neu', n), join(root, 'ausgabe', n))
      return names
    },
    discard: () => rm(join(root, 'ausgabe/neu'), { recursive: true, force: true }),
  }
}
