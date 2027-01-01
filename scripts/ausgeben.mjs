// Gibt alle Übungen ohne offenes Fenster neu aus: npm run ausgeben [-- uebung-1 uebung-2]
// Mit --pruefen bleiben die neuen Bilder in ausgabe/neu, bis sie im Editor übernommen werden.
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { openEditor } from './browser.mjs'

const args = process.argv.slice(2)
const only = args.filter((a) => !a.startsWith('--'))
const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), cacheDir: 'node_modules/.vite-ausgabe', server: { port: 5181, ws: { port: 5182 } }, logLevel: 'error' })
await server.listen()
let browser
try {
  const open = await openEditor(`http://localhost:${server.config.server.port}`)
  browser = open.browser
  const written = await open.page.evaluate((ids) => window.editor.exportAll(ids.length ? ids : undefined), only)
  if (!args.includes('--pruefen')) await open.page.evaluate(() => fetch('/api/uebernehmen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))
  for (const { name, bytes } of written) console.log(`${name}: ${Math.round(bytes / 1024)} KB`)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
} finally { await browser?.close(); await server.close() }
