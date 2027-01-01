import { store } from './server/plugin.js'

export default {
  plugins: [store()],
  build: { target: 'esnext' },
  // Nur auf diesem Rechner erreichbar
  server: { host: 'localhost', port: 5180, watch: { ignored: ['**/ausgabe/**'] } },
}
