// MCP-Schnittstelle: Claude bedient den Editor mit denselben Befehlen wie die Oberfläche. Läuft der
// Editor (npm start), arbeitet Claude darin mit, und jede Änderung erscheint dort sofort. Sonst startet
// diese Datei ihn selbst. Ausgaben nur über das Protokoll: stdout gehört der Verbindung.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { z } from 'zod'
import { EXERCISE_COMMANDS, LOOK_COMMANDS } from '../src/kern/befehle.js'
import { armAngles, barOf, JOINTS, SUPPORTS } from '../src/kern/uebung.js'
import { openEditor } from './browser.mjs'

const url = 'http://localhost:5180'
let own, hidden
const running = () => fetch(url + '/api/alles').then((r) => r.ok && r.headers.get('content-type') === 'application/json', () => false)
async function ready() {
  if (await running()) return
  await own?.close()
  own = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { port: 5180, strictPort: true }, logLevel: 'silent' })
  await own.listen()
}
async function post(path, data = {}) {
  await ready()
  const response = await fetch(`${url}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })
  const answer = await response.json()
  if (!response.ok) throw new Error(answer.error)
  return answer
}
async function everything() { await ready(); return (await fetch(url + '/api/alles')).json() }
/** Seite zum Zeichnen; neu laden, falls der Editor inzwischen neu gestartet wurde */
async function page() {
  await ready()
  if (hidden && (await hidden.page.evaluate(() => fetch('/api/alles').then((r) => r.ok), null).catch(() => false))) return hidden.page
  await hidden?.browser.close().catch(() => {})
  hidden = await openEditor(url)
  return hidden.page
}

const text = (value) => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 1) })
/** Fehler als Antwort zurückgeben, damit Claude sie lesen und nachbessern kann */
const tool = (work) => async (args) => {
  try { return { content: await work(args) } } catch (e) { return { content: [text(e.message)], isError: true } }
}
const exerciseId = z.string().describe('Kennung aus uebungen_auflisten, z. B. bizeps-curls')
const view = z.enum(['output', 'front', 'side', 'back', 'top']).default('output')
  .describe('output: wie ausgegeben; sonst ganze Figur von vorne, von ihrer linken Seite, von hinten oder oben')
const draw = async (id, at, v) => ({ type: 'image', mimeType: 'image/jpeg', data: await (await page()).evaluate((a) => window.editor.snapshot(...a), [id, at, v]) })
const about = (commands) => Object.entries(commands).map(([name, c]) => `- ${name}: ${c.about}`).join('\n')
/** Übung mit lesbaren Winkeln statt nur Richtungen */
const readable = (e) => ({
  ...e, auflage: SUPPORTS[e.support],
  ...(!barOf(e) && { armwinkel: Object.fromEntries(Object.entries(e.poses).map(([p, v]) => [p, { L: armAngles(v.armL), R: armAngles(v.armR) }])) }),
})

const server = new McpServer({ name: 'uebungsbild-editor', version: '1.0.0' }, {
  instructions: `Editor für Übungsbilder einer 3D-Figur. Ablauf: Übung anlegen (Kopie der ähnlichsten) oder lesen, mit "befehl" ändern, mit "bild" in Start (0), Mitte (0.5) und Ende (1) ansehen und nachbessern. Koordinaten in cm: [nach außen, hoch, nach vorne], Boden unter der Körpermitte ist 0. Jede Änderung ist gleich gespeichert und im offenen Editor sichtbar; undo nimmt den letzten Schritt zurück, egal wer ihn gemacht hat.`,
})
const register = (name, title, description, inputSchema, hints, work) =>
  server.registerTool(name, { title, description, inputSchema, annotations: { openWorldHint: false, ...hints } }, tool(work))

register('uebungen_auflisten', 'Übungen auflisten', 'Alle Übungen mit Kennung, Figur, Auflage, Geräten und Muskeln sowie das Aussehen der Figur.', {}, { readOnlyHint: true }, async () => {
  const { exercises, look } = await everything()
  return [text({ uebungen: exercises.map(({ id, state: s }) => ({ id, name: s.name, figur: s.figure, auflage: SUPPORTS[s.support], geraete: s.equipment.map((g) => g.type), muskeln: s.muscles, halteuebung: !!s.isometric })), aussehen: look.state })]
})
register('uebung_lesen', 'Übung lesen', 'Gespeicherte Übung mit Haltungen, Armwinkeln, Tempo und Kamera.', { uebung: exerciseId }, { readOnlyHint: true }, async ({ uebung }) => {
  const found = (await everything()).exercises.find((r) => r.id === uebung)
  if (!found) throw new Error(`Übung „${uebung}“ gibt es nicht`)
  return [text(readable(found.state))]
})
register('uebung_anlegen', 'Übung anlegen', 'Neue Übung als Kopie einer vorhandenen. Die Auflage (Stand, Rückenlage, Sitz, Stütz, Hang) kommt von dort und lässt sich später nicht ändern, also eine passende wählen.',
  { name: z.string(), von: exerciseId }, { destructiveHint: false }, async ({ name, von }) => {
    const made = await post('neu', { name, from: von })
    return [text(`Angelegt: ${made.id}`)]
  })
register('befehl', 'Übung ändern',
  `Eine Übung ändern. pose ist start, end oder both, side ist L, R oder both (Seite der Figur). Befehle:\n${about(EXERCISE_COMMANDS)}\n- undo, redo: letzten Schritt zurücknehmen oder wiederholen\nGelenke für setJoint: ${Object.entries(JOINTS).map(([k, j]) => `${k} (${j.label}, ${j.min} bis ${j.max})`).join(', ')}`,
  { uebung: exerciseId, schritte: z.array(z.object({ command: z.enum([...Object.keys(EXERCISE_COMMANDS), 'undo', 'redo']) }).passthrough()).min(1).max(40).describe('Nacheinander ausgeführte Befehle mit ihren Angaben, z. B. [{"command":"setJoint","joint":"elbow","value":90,"pose":"end"}]'), ansehen: z.number().min(0).max(1).optional().describe('Danach ein Bild dieser Stelle mitliefern (0 = Start, 1 = Ende)') },
  { destructiveHint: false }, async ({ uebung, schritte, ansehen }) => {
    for (const [i, step] of schritte.entries())
      await post('befehl/' + uebung, step).catch((e) => { throw new Error(`Schritt ${i + 1} (${step.command}): ${e.message.replace(/\.$/, "")}. ${i ? `Die ${i} davor sind gespeichert.` : 'Nichts geändert.'}`) })
    return [text(`${schritte.length} Schritte gespeichert`), ...(ansehen === undefined ? [] : [await draw(uebung, ansehen, 'output')])]
  })
register('aussehen', 'Aussehen ändern', `Aussehen der Figur ändern; gilt für alle Übungen, danach neu ausgeben. Befehle:\n${about(LOOK_COMMANDS)}\n- undo, redo`,
  { schritt: z.object({ command: z.enum([...Object.keys(LOOK_COMMANDS), 'undo', 'redo']) }).passthrough() }, { destructiveHint: false }, async ({ schritt }) => [text((await post('befehl/aussehen', schritt)).state)])
register('bild', 'Bild ansehen', 'Zeichnet eine Stelle der Bewegung (0 = Start, 1 = Ende), ohne Dateien zu ändern.', { uebung: exerciseId, stelle: z.number().min(0).max(1).default(1), ansicht: view }, { readOnlyHint: true },
  async ({ uebung, stelle, ansicht }) => [await draw(uebung, stelle, ansicht)])
register('ausgeben', 'Bilder ausgeben', 'Standbild und Animation neu rechnen, für alle oder die genannten Übungen (etwa 10 bis 30 Sekunden je Übung). Ohne uebernehmen liegen sie in ausgabe/neu, und die Person vergleicht sie im Editor mit den alten. Mit uebernehmen ersetzen sie die alten sofort; nur, wenn die Person das will.',
  { uebungen: z.array(exerciseId).optional(), uebernehmen: z.boolean().default(false) }, { destructiveHint: true }, async ({ uebungen, uebernehmen }) => {
    const written = await (await page()).evaluate(async (ids) => { await window.editor.reload(); return window.editor.exportAll(ids) }, uebungen)
    if (uebernehmen) await post('uebernehmen')
    return [text(`${written.map((w) => `${w.name}: ${Math.round(w.bytes / 1024)} KB`).join('\n')}\n${uebernehmen ? 'Liegt in ausgabe/' : 'Liegt in ausgabe/neu, im Editor unter „Neue Bilder prüfen“ übernehmen'}`)]
  })

const close = async () => { await hidden?.browser.close().catch(() => {}); await own?.close(); process.exit(0) }
process.stdin.on('end', close)
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, close)
await server.connect(new StdioServerTransport())
