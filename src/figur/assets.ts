// Daten der 3D-Figur laden (docs/avatar.md): Netz, Muskelanteile und Skelett. Die Dateien sind mit
// gzip gepackt, weil der Webserver .bin nicht selbst packt. Entpackt werden sie mit fflate, das three.js
// mitbringt: ``DecompressionStream`` fehlt vor iOS 16.4, und erste Fassungen in Safari scheitern an
// großen Dateien (bugs.webkit.org/show_bug.cgi?id=254021).
import { gunzipSync } from 'three/addons/libs/fflate.module.js'

import bodyUrl from './daten/body.bin?url'
import femaleShapesUrl from './daten/female-formen.bin?url'
import femaleUrl from './daten/female.bin?url'
import figure from './daten/figure.json'
import maleShapesUrl from './daten/male-formen.bin?url'
import maleUrl from './daten/male.bin?url'
type NormSex = 'm' | 'f'

type Section<T> = new (buffer: ArrayBuffer, offset: number, length: number) => T

async function unpack(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Figur nicht geladen (${response.status})`)
  return gunzipSync(new Uint8Array(await response.arrayBuffer())).buffer
}

function section<T>(
  buffer: ArrayBuffer,
  [offset, bytes]: number[],
  type: Section<T> & { BYTES_PER_ELEMENT: number },
): T {
  return new type(buffer, offset, bytes / type.BYTES_PER_ELEMENT)
}

const loaded = new Map<NormSex, ReturnType<typeof load>>()
/** Jede Figur nur einmal laden: Die Regler bauen den Körper sonst bei jedem Schritt neu aus den Dateien. */
export function loadMesh(sex: NormSex) {
  if (!loaded.has(sex)) loaded.set(sex, load(sex))
  return loaded.get(sex)!
}

async function load(sex: NormSex) {
  const [body, shape, morphs] = await Promise.all([
    unpack(bodyUrl),
    unpack(sex === 'f' ? femaleUrl : maleUrl),
    unpack(sex === 'f' ? femaleShapesUrl : maleShapesUrl),
  ])
  const at = figure.sections
  return {
    /** Dreiecke */
    index: section(body, at.body.index, Uint32Array),
    /** Nummer des Punkts ohne Nähte der Textur: gleiche Nummer, gleiche Normale */
    welded: section(body, at.body.welded, Uint32Array),
    uv: section(body, at.body.uv, Uint16Array),
    /** Anteil je Muskel an jedem Punkt, dahinter der Anteil am ganzen Körper */
    muscles: section(body, at.body.muscles, Uint8Array),
    boneIndex: section(body, at.body.boneIndex, Uint8Array),
    boneWeight: section(body, at.body.boneWeight, Uint8Array),
    /** Lage am Grundkörper, danach richtet sich die Kleidung */
    rest: section(body, at.body.rest, Int16Array),
    eyeIndex: section(body, at.body.eyeIndex, Uint32Array),
    /** Untrainierte Form und der Weg zur voll trainierten, in 1/3200 */
    untrained: section(shape, at.shape.untrained, Int16Array),
    trained: section(shape, at.shape.trained, Int16Array),
    /** Weg zu einer anderen Form des Körpers, siehe form.js */
    morph: (name: string) => section(morphs, (at.morphs as Record<string, number[]>)[name], Int16Array),
    eyes: section(shape, at.shape.eyes, Int16Array),
  }
}

export type Mesh = Awaited<ReturnType<typeof loadMesh>>
/** Längeneinheit der Ganzzahlen im Netz */
export const UNIT = 1 / 3200
