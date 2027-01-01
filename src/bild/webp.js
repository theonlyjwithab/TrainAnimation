// Setzt einzelne WebP-Bilder zu einem animierten WebP zusammen. Der Browser kann nur Einzelbilder
// speichern. Jedes Folgebild enthält nur den Ausschnitt, der sich geändert hat.
const text = (s) => [...s].map((c) => c.charCodeAt(0))
const le = (v, n) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255)
const chunk = (name, data) => {
  const out = new Uint8Array(8 + data.length + (data.length & 1))
  out.set([...text(name), ...le(data.length, 4)])
  out.set(data, 8)
  return out
}
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

/** Bilddaten (ALPH, VP8 oder VP8L) aus einer WebP-Datei */
function payload(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.length)
  const kept = []
  for (let at = 12; at + 8 <= file.length;) {
    const name = String.fromCharCode(...file.subarray(at, at + 4))
    const size = view.getUint32(at + 4, true)
    if (['ALPH', 'VP8 ', 'VP8L'].includes(name)) kept.push(chunk(name, file.subarray(at + 8, at + 8 + size)))
    at += 8 + size + (size & 1)
  }
  if (!kept.length) throw new Error('Kein WebP-Bild. Bitte Chrome oder Edge benutzen.')
  return join(kept)
}

/** ``frames``: [{ file, x, y, width, height, ms }], x und y gerade */
export function animate(frames, width, height) {
  const body = [
    chunk('VP8X', Uint8Array.from([0x12, 0, 0, 0, ...le(width - 1, 3), ...le(height - 1, 3)])),
    chunk('ANIM', Uint8Array.from([0, 0, 0, 0, 0, 0])), // Hintergrund durchsichtig, Endlosschleife
  ]
  for (const f of frames)
    body.push(chunk('ANMF', join([
      // letzte Zahl: Ausschnitt ersetzt den alten, statt sich darüber zu legen
      Uint8Array.from([...le(f.x / 2, 3), ...le(f.y / 2, 3), ...le(f.width - 1, 3), ...le(f.height - 1, 3), ...le(f.ms, 3), 2]),
      payload(f.file),
    ])))
  const data = join([Uint8Array.from(text('WEBP')), ...body])
  return join([Uint8Array.from([...text('RIFF'), ...le(data.length, 4)]), data])
}

/** Rechteck, in dem sich ``now`` von ``shown`` sichtbar unterscheidet (gerade Kanten), sonst null */
export function changed(shown, now, width, height, tolerance = 3) {
  let l = width, r = -1, t = height, b = -1
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4)
    if (Math.abs(shown[i] - now[i]) > tolerance || Math.abs(shown[i + 1] - now[i + 1]) > tolerance ||
      Math.abs(shown[i + 2] - now[i + 2]) > tolerance || Math.abs(shown[i + 3] - now[i + 3]) > tolerance) {
      if (x < l) l = x
      if (x > r) r = x
      if (y < t) t = y
      if (y > b) b = y
    }
  if (r < 0) return null
  l -= l & 1; t -= t & 1
  return { x: l, y: t, width: r - l + 1, height: b - t + 1 }
}
