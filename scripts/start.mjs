// Startet den Editor. Läuft er schon (etwa von Claude gestartet), wird nur das Fenster geöffnet.
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const there = await fetch('http://localhost:5180/api/alles').then((r) => r.ok && r.headers.get('content-type') === 'application/json', () => false)
const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: there ? { port: 5190 } : { port: 5180, strictPort: true, open: !process.env.KEIN_FENSTER },
})
if (there) {
  console.log('Der Editor läuft schon: http://localhost:5180')
  await server.close()
} else {
  await server.listen()
  server.printUrls()
}
