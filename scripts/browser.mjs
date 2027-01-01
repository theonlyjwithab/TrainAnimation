// Unsichtbarer Browser, der den Editor lädt: zum Zeichnen ohne offenes Fenster.
import { chromium } from 'playwright-core'

/** Benutzt den installierten Chrome oder Edge, lädt nichts herunter; CHROME_PATH für einen eigenen Pfad */
export async function openEditor(url) {
  const options = { args: ['--use-angle=default', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }
  const tries = process.env.CHROME_PATH ? [{ executablePath: process.env.CHROME_PATH }] : [{ channel: 'chrome' }, { channel: 'msedge' }]
  let browser
  for (const t of tries) browser ??= await chromium.launch({ ...options, ...t }).catch(() => undefined)
  if (!browser) throw new Error('Chrome oder Edge nicht gefunden. Pfad mit CHROME_PATH angeben.')
  const page = await browser.newPage()
  page.on('pageerror', (e) => console.error('Fehler im Editor:', e.message))
  await page.goto(url)
  await page.waitForFunction('window.editor', null, { timeout: 60000 })
  return { browser, page }
}
