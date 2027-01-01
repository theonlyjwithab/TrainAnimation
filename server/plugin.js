// Kleine Schnittstelle für den Editor, läuft im Entwicklungsserver von Vite und nur auf diesem Rechner.
import { basename, dirname, join } from 'node:path'
import { openStore } from './speicher.js'

const body = (request, limit) => new Promise((resolve, reject) => {
  const parts = []
  let size = 0
  request.on('data', (d) => {
    size += d.length
    if (size > limit) { reject(new Error('Zu groß')); request.destroy() } else parts.push(d)
  })
  request.on('end', () => resolve(Buffer.concat(parts)))
  request.on('error', reject)
})

export const store = () => ({
  name: 'uebungsbild-editor',
  configureServer(server) {
    const db = openStore(server.config.root)
    const tell = (report) => server.ws.send({ type: 'custom', event: 'editor:state', data: report })
    const tellList = () => server.ws.send({ type: 'custom', event: 'editor:list', data: {} })
    const tellPictures = () => server.ws.send({ type: 'custom', event: 'editor:pictures', data: {} })
    for (const event of ['add', 'unlink']) server.watcher.on(event, (file) => { if (dirname(file) === join(server.config.root, 'uebungen') && file.endsWith('.json')) tellList() })
    // Auch von Hand oder von Claude geänderte Dateien sofort im Editor zeigen
    server.watcher.on('change', async (file) => {
      if (!file.endsWith('.json')) return
      const id = dirname(file) === join(server.config.root, 'uebungen') ? basename(file, '.json')
        : file === join(server.config.root, 'figur/aussehen.json') ? 'aussehen' : null
      if (id) db.get(id).then(tell, (e) => server.config.logger.error(`${file}: ${e.message}`))
    })
    server.middlewares.use('/api', async (request, response) => {
      const send = (status, data, type = 'application/json') => {
        response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
        response.end(type === 'application/json' ? JSON.stringify(data) : data)
      }
      try {
        const [, what, a, b] = decodeURI(request.url.split('?')[0]).split('/')
        if (request.method === 'GET') {
          if (what === 'alles') return send(200, await db.all())
          if (what === 'bilder' && a) return send(200, await db.picture(a, b), 'image/webp')
          if (what === 'bilder') return send(200, await db.pictures())
          return send(404, { error: 'Unbekannt' })
        }
        // Fremde Webseiten im selben Browser können diese Typen nicht ohne Rückfrage senden
        const type = request.headers['content-type']
        if (request.method !== 'POST' || !['application/json', 'image/webp'].includes(type)) return send(415, { error: 'Nicht erlaubt' })
        if (what === 'bilder' && type === 'image/webp') { await db.savePicture(a, await body(request, 2e7)); tellPictures(); return send(200, {}) }
        const data = JSON.parse((await body(request, 1e6)).toString() || '{}')
        if (what === 'befehl') { const r = await db.run(a, data); tell(r); return send(200, r) }
        if (what === 'neu') return send(200, await db.create(data))
        if (what === 'loeschen') { await db.remove(a); return send(200, {}) }
        if (what === 'uebernehmen') { const names = await db.accept(); tellPictures(); return send(200, names) }
        if (what === 'verwerfen') { await db.discard(); tellPictures(); return send(200, {}) }
        send(404, { error: 'Unbekannt' })
      } catch (e) { send(e.code === 'ENOENT' ? 404 : 400, { error: e.message }) }
    })
  },
})
