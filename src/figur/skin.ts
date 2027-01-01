// Haut der 3D-Figur (docs/avatar.md): Farbe und Wölbung als fertige Bilder, je Trainingsstand neu
// gerechnet. Eigener Grafikcode (GLSL) wäre schneller, lässt aber auf manchen iPhones die ganze
// 3D-Grafik abstürzen; so zeichnet nur, was three.js mitbringt.
import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RedFormat,
  RGBAFormat,
} from 'three'

import { mix, smoothstep } from './clothes'

/** Kantenlänge der gerechneten Bilder */
const SIZE = 1024
/** Größte Wölbung, in Einheiten der Figur; im Bild steht sie als 255 */
const MAX_HEIGHT = 0.105

/** Werte von 0 bis 255 vorab gerechnet: Es sind gut eine Million Bildpunkte. */
const table = (f: (value: number) => number) =>
  Float32Array.from({ length: 256 }, (_, i) => f(i / 255))

// Trainierter Muskel: dunkel mit hellen Fasern, zwischen hellen Sehnen, am Rand abgesetzt
const DEPTH = table((bulge) => smoothstep(0.3, 0.9, bulge))
const FIBRE = table((fibre) => mix(0.66, 1.22, fibre))
const MUSCLE = table((share) => smoothstep(0.1, 0.8, share))
const RIM = table(
  (share) => 1 - 0.45 * smoothstep(0.02, 0.25, share) * (1 - smoothstep(0.25, 0.7, share)),
)
/** Je Farbkanal (linear, 0 bis 255): flacher und gewölbter Muskel, Sehne, untrainierte Haut */
const TONES = [
  [0.36, 0.25, 0.66, 0.6],
  [0.362, 0.252, 0.66, 0.6],
  [0.37, 0.26, 0.665, 0.605],
].map((tones) => tones.map((v) => v * 255))

/** Bildpunkte einer Grafik, unterste Zeile zuerst wie bei Texturen üblich */
function pixels(image: HTMLImageElement, smooth: boolean): Uint8ClampedArray {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) throw new Error('Kein Platz für die Haut der Figur')
  pen.imageSmoothingEnabled = smooth
  pen.imageSmoothingQuality = 'high'
  pen.translate(0, SIZE)
  pen.scale(1, -1)
  pen.drawImage(image, 0, 0, SIZE, SIZE)
  return pen.getImageData(0, 0, SIZE, SIZE).data
}

/** Zieht die Nummern der Muskeln ein paar Bildpunkte über ihren Rand hinaus. Sonst mischt sich an
 * den Nähten der Textur die Farbe von daneben ein, als helle Striche. */
function spread(group: Uint8Array) {
  for (let pass = 0; pass < 4; pass++) {
    const before = group.slice()
    for (let i = SIZE; i < group.length - SIZE; i++)
      if (!before[i])
        group[i] = before[i - 1] || before[i + 1] || before[i - SIZE] || before[i + SIZE]
  }
}

/**
 * ``relief`` enthält je Punkt Wölbung, Faser und Anteil eines Muskels, ``muscles`` seine Nummer mal
 * 20 (0: kein Muskel, dort zählt der Mittelwert).
 */
export function buildSkin(relief: HTMLImageElement, muscles: HTMLImageElement) {
  const from = pixels(relief, true)
  const numbers = pixels(muscles, false)
  const count = SIZE * SIZE
  const group = new Uint8Array(count)
  const plain = new Uint8Array(count * 4)
  const trained = new Uint8Array(count * 4)
  for (let i = 0, at = 0; i < count; i++, at += 4) {
    group[i] = Math.round(numbers[at] / 20)
    const depth = DEPTH[from[at]]
    const fibre = FIBRE[from[at + 1]]
    const share = from[at + 2]
    for (let k = 0; k < 3; k++) {
      const [flat, deep, tendon, smooth] = TONES[k]
      const muscle = mix(flat, deep, depth) * fibre
      trained[at + k] = mix(tendon, muscle, MUSCLE[share]) * RIM[share] + 0.5
      plain[at + k] = smooth * (1 - (0.03 * share) / 255) + 0.5
    }
  }

  spread(group)

  const colors = new Uint8Array(count * 4).fill(255)
  const heights = new Uint8Array(count)
  const map = new DataTexture(colors, SIZE, SIZE, RGBAFormat)
  const bumpMap = new DataTexture(heights, SIZE, SIZE, RedFormat)
  map.anisotropy = 8
  for (const texture of [map, bumpMap]) {
    texture.magFilter = LinearFilter
    texture.minFilter = LinearMipmapLinearFilter
    texture.generateMipmaps = true
  }
  const material = new MeshStandardMaterial({ roughness: 0.46, map, bumpMap })

  let painted: number[] = []
  return {
    material,
    /** Neue Muskelfarben: beim nächsten ``paint`` alles neu rechnen */
    forget() {
      painted = []
    },
    /** Stand je Muskel (0 bis 1), dahinter der Mittelwert; ``tints``: Farbe (linear) je Nummer eines Muskels */
    paint(levels: Float32Array, tints: Record<number, number[]> = {}) {
      const mean = levels[levels.length - 1]
      const next = [0.75 * mean, ...levels.subarray(0, -1)].map((v) => smoothstep(0.05, 1, v))
      // Weniger als eine Farbstufe Unterschied sieht man nicht
      if (painted.length && next.every((v, i) => Math.abs(v - painted[i]) < 1 / 255)) return
      painted = next
      const bulge = next.map((v) => mix(0.0025, 0.085, v) / MAX_HEIGHT)
      const fibre = next.map((v) => (0.04 * v) / MAX_HEIGHT / 255)
      for (let i = 0, at = 0; i < count; i++, at += 4) {
        const muscle = group[i]
        const t = next[muscle]
        colors[at] = plain[at] + (trained[at] - plain[at]) * t + 0.5
        colors[at + 1] = plain[at + 1] + (trained[at + 1] - plain[at + 1]) * t + 0.5
        colors[at + 2] = plain[at + 2] + (trained[at + 2] - plain[at + 2]) * t + 0.5
        // Muskel einfärben, seine Fasern bleiben sichtbar
        const tint = tints[muscle]
        if (tint) {
          const grey = colors[at] / 92
          for (let k = 0; k < 3; k++)
            colors[at + k] = Math.min(255, mix(colors[at + k], tint[k] * 255 * grey, MUSCLE[from[at + 2]]))
        }
        heights[i] = from[at + 2] * (bulge[muscle] + fibre[muscle] * (from[at + 1] - 127.5)) + 0.5
      }
      map.needsUpdate = bumpMap.needsUpdate = true
    },
    /** three.js misst die Wölbung je Bildpunkt; ``pixel`` ist dessen Größe an der Figur. Etwas
     * flacher, weil es schräg gesehene Flächen übertreibt. */
    scale(pixel: number) {
      material.bumpScale = (0.7 * MAX_HEIGHT) / pixel
    },
    dispose() {
      map.dispose()
      bumpMap.dispose()
      material.dispose()
    },
  }
}
