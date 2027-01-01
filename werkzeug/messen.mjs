// Schreibt src/figur/daten/masse.js neu: nur nötig, wenn sich die Figur selbst oder ihre Formen ändern.
// Die Grundwerte (``base``) sind von Hand abgestimmt und bleiben; gemessen wird, was jede Form daran ändert.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { openEditor } from '../scripts/browser.mjs'
import masse from '../src/figur/daten/masse.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const exercises = {}
for (const f of await readdir(root + 'uebungen')) if (f.endsWith('.json')) exercises[f.slice(0, -5)] = JSON.parse(await readFile(`${root}uebungen/${f}`))
const KEYS = ['sole', 'toe', 'back', 'seat', 'palm', 'forearm', 'rack']
/** Regler und wie weit er zum Messen verschoben wird; ``full`` rechnet auf die ganze Form um */
const SHAPES = {
  slim: [{ build: -1 }, 1], heavy: [{ build: 1 }, 1], narrowShoulders: [{ shoulders: -1 }, 1], wideShoulders: [{ shoulders: 1 }, 1],
  narrowHips: [{ hips: -1 }, 1], wideHips: [{ hips: 1 }, 1], small: [{ cm: -18.32 }, 2], tall: [{ cm: 36.125 }, 2],
}
const round = (v) => (Array.isArray(v) ? v.map(round) : +v.toFixed(4) + 0)
const minus = (a, b, f = 1) => (Array.isArray(a) ? a.map((x, i) => (x - b[i]) * f) : (a - b) * f)

const server = await createServer({ root, cacheDir: 'node_modules/.vite-messen', server: { port: 5183, ws: { port: 5184 } }, logLevel: 'error' })
await server.listen()
let browser
try {
  const open = await openEditor('http://localhost:5183')
  browser = open.browser
  const run = (sex, args) => open.page.evaluate(async ([s, e, a]) => {
    const { measure } = await import('/werkzeug/messen-seite.js')
    const { default: f } = await import('/src/figur/daten/figure.json')
    if (a.shape?.cm) a.shape = { ...a.shape, height: f.figures[s].height * 10 + a.shape.cm }
    return measure(s, e, a)
  }, [sex, exercises, args])
  const out = {}
  for (const sex of ['m', 'f']) {
    const { base } = masse[sex], still = await run(sex, { base })
    console.log(sex, 'Vorlage', JSON.stringify(still))
    const diff = async (args, f) => { const r = await run(sex, { base, still, ...args }); return Object.fromEntries(KEYS.map((k) => [k, round(minus(r[k], still[k], f))])) }
    out[sex] = { base, morphs: {}, muscle: { none: await diff({ muscleMass: 0 }, 1), full: await diff({ muscleMass: 1 }, 1) } }
    for (const [name, [shape, f]] of Object.entries(SHAPES)) out[sex].morphs[name] = await diff({ shape }, f)
    // Gegenprobe: mehrere Regler zugleich, gerechnet gegen gemessen
    for (const [shape, muscleMass] of [[{ build: 1, hips: 1, shoulders: -1, cm: 25 }, 0.3], [{ build: -1, hips: -1, shoulders: 1, cm: -10 }, 1]]) {
      const real = await run(sex, { base, still, shape, muscleMass })
      const parts = [[out[sex].morphs[shape.build > 0 ? 'heavy' : 'slim'], 1], [out[sex].morphs[shape.hips > 0 ? 'wideHips' : 'narrowHips'], 1], [out[sex].morphs[shape.shoulders > 0 ? 'wideShoulders' : 'narrowShoulders'], 1],
        [out[sex].morphs[shape.cm > 0 ? 'tall' : 'small'], shape.cm > 0 ? shape.cm / 72.25 : -shape.cm / 36.64], muscleMass < 0.75 ? [out[sex].muscle.none, (0.75 - muscleMass) / 0.75] : [out[sex].muscle.full, 1]]
      console.log(sex, 'Abweichung der Näherung', KEYS.map((k) => [k, round(minus(real[k], [].concat(still[k]).length > 1 ? still[k].map((v, i) => parts.reduce((s, [d, a]) => s + d[k][i] * a, v)) : parts.reduce((s, [d, a]) => s + d[k] * a, still[k])))].join(' ')).join(', '))
    }
  }
  await writeFile(root + 'src/figur/daten/masse.js', `// Erzeugt von werkzeug/messen.mjs: Maße am Netz in Einheiten der Figur (eine entspricht 10 cm)\nexport default ${JSON.stringify(out, null, 1)}\n`)
} finally { await browser?.close(); await server.close() }
