// Zeichnet eine Übung mit three.js. Nur fertige Materialien, keine eigenen Shader (START.md, Abschnitt 7).
import {
  BufferAttribute, BufferGeometry, Color, DirectionalLight, Group, ImageLoader, Mesh,
  MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Scene, ShadowMaterial, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import musclesUrl from '../figur/daten/muscles.png'
import reliefUrl from '../figur/daten/relief.webp'
import { fitExercise } from '../figur/haltung.js'
import { handles } from '../figur/pose.js'
import { buildBody, deform, MUSCLE_NAMES } from '../figur/koerper.js'
import { buildSkin } from '../figur/skin.ts'
import { timeline } from '../kern/uebung.js'
import { buildGear } from './geraete.js'
import { animate, changed } from './webp.js'

const RAD = Math.PI / 180
const linear = (hex) => new Color(hex).toArray()

export async function createStage(canvas) {
  const loader = new ImageLoader()
  const [relief, muscleImage] = await Promise.all([loader.loadAsync(reliefUrl), loader.loadAsync(musclesUrl)])
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.toneMapping = NeutralToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  const scene = new Scene()
  scene.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
  const camera = new PerspectiveCamera(20, 1, 1, 400)
  const lights = new Group()
  const target = new Object3D()
  const key = new DirectionalLight('#ffffff', 2.7)
  key.position.set(-9.5, 27, 12)
  key.castShadow = true
  key.shadow.mapSize.set(4096, 4096)
  Object.assign(key.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 })
  key.shadow.bias = -0.0006
  key.shadow.normalBias = 0.05
  key.shadow.radius = 5
  const rim = new DirectionalLight('#eef3ff', 1.5)
  rim.position.set(12, 7, -8)
  key.target = rim.target = target
  lights.add(key, rim, target)
  const floor = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.2 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const actors = new Group()
  scene.add(lights, floor, actors)

  const skin = buildSkin(relief, muscleImage)
  const fabric = new MeshStandardMaterial({ roughness: 0.85 })
  const eyeMaterial = new MeshStandardMaterial({ color: '#c3c3c5', roughness: 0.4 })
  const gearLight = new MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 })
  const gearDark = new MeshStandardMaterial({ roughness: 0.7 })
  const materials = { light: gearLight, dark: gearDark, mat: new MeshStandardMaterial({ color: '#8f97a3', roughness: 0.9 }) }

  let me, meKey, look, exercise, solveAt, meshes, painted
  let view = null // Ausschnitt für die ganze Bewegung
  let frozen = false // beim Ziehen bleibt der Ausschnitt stehen, sonst wandert das Bild unter dem Zeiger
  let built = '' // welche Geräte gerade aufgebaut sind
  const cache = new Map()

  const drawable = (index, uv, vertices, material) => {
    const g = new BufferGeometry()
    g.setIndex(new BufferAttribute(index, 1))
    g.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(vertices * 3), 3))
    if (uv) g.setAttribute('uv', new BufferAttribute(uv, 2))
    const m = new Mesh(g, material)
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    actors.add(m)
    return m
  }

  async function setUp(nextExercise, nextLook) {
    const key2 = JSON.stringify([nextExercise.figure, nextLook.muscleMass, nextLook.body[nextExercise.figure], nextLook.clothing])
    if (key2 !== meKey) {
      me = await buildBody(nextExercise.figure, nextLook)
      meKey = key2
      actors.traverse((o) => o.geometry?.dispose())
      actors.clear()
      const uv = Float32Array.from(me.mesh.uv, (v) => v / 65535)
      const eye = drawable(me.mesh.eyeIndex, null, me.eyes.length / 3, eyeMaterial)
      eye.geometry.attributes.position.array.set(me.eyes)
      eye.geometry.computeVertexNormals()
      meshes = {
        parts: [drawable(me.skinIndex, uv, me.welded.length, skin.material),
          ...me.garments.map((c) => drawable(c.index, c.uv, c.a.length, fabric))],
        eye, gear: [],
      }
      built = ''
      cache.clear(); view = null; exercise = null
    }
    const moved = (e) => e && JSON.stringify([e.support, e.equipment, e.poses])
    if (moved(exercise) !== moved(nextExercise)) {
      solveAt = fitExercise(me, nextExercise)
      cache.clear()
      if (!frozen) view = null
    }
    if (JSON.stringify(exercise?.camera) !== JSON.stringify(nextExercise.camera)) view = null
    exercise = nextExercise
    look = nextLook
    const paint = JSON.stringify([exercise.muscles, look.colors, look.muscleMass])
    if (paint !== painted) {
      painted = paint
      const tints = {}
      for (const [name, role] of Object.entries(exercise.muscles))
        tints[MUSCLE_NAMES.indexOf(name) + 1] = linear(look.colors[role])
      const levels = new Float32Array(MUSCLE_NAMES.length + 1).fill(look.muscleMass)
      // Übrige Muskeln gleich stark zeichnen, sonst entstehen an den Grenzen gepunktete Kanten
      levels[levels.length - 1] = look.muscleMass / 0.75
      skin.forget()
      skin.paint(levels, tints)
      fabric.color.set(look.colors.cloth)
      gearLight.color.set(look.colors.gearLight)
      gearDark.color.set(look.colors.gearDark)
    }
    key.intensity = look.light.key
    rim.intensity = look.light.rim
    scene.environmentIntensity = look.light.ambient
  }

  /** Punkte für die Stelle ``t``; feine Fassungen werden gemerkt */
  function frameAt(t, fine = true) {
    const id = t.toFixed(4)
    if (cache.has(id)) return cache.get(id)
    const { solved, flex, gear, barAt } = solveAt(t)
    const frame = { ...deform(me, solved, flex, fine), gear, barAt, solved }
    if (fine) cache.set(id, frame)
    return frame
  }

  function place(frame) {
    frame.parts.forEach(({ p, n }, i) => {
      const { position, normal } = meshes.parts[i].geometry.attributes
      position.array.set(p); normal.array.set(n)
      position.needsUpdate = normal.needsUpdate = true
    })
    meshes.eye.position.copy(frame.eye.at)
    meshes.eye.quaternion.copy(frame.eye.turn)
    setGear(frame.gear)
  }
  function setGear(gear) {
    const wanted = JSON.stringify(gear.map((g) => [g.type, g.size]))
    if (wanted !== built) {
      built = wanted
      for (const { group } of meshes.gear) { group.traverse((o) => o.geometry?.dispose()); actors.remove(group) }
      meshes.gear = gear.map((g) => buildGear(g.type, g.size, materials))
      actors.add(...meshes.gear.map((g) => g.group))
      // Die Matte liegt auf dem Boden, die Figur auf der Matte
      floor.position.y = gear.some((g) => g.type === 'matte') ? -0.16 : 0
    }
    meshes.gear.forEach((m, i) => m.place(gear[i]))
  }

  /** Ausschnitt, in den die ganze Bewegung passt: für Standbild und Animation gleich */
  function aim() {
    if (!view) {
      const { turn, lift, zoom, crop } = exercise.camera
      const points = []
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        const f = frameAt(t, false)
        const hip = f.solved.P[me.sk.at['upperleg01.L']].y
        // „Oberkörper“ gibt es nur aufrecht; im Liegen und im Stütz ist immer alles zu sehen
        const bottom = crop === 'full' || ['back', 'plank', 'forearms'].includes(exercise.support) ? -Infinity : hip - me.sk.size.thigh * 0.35
        for (let k = 0; k < f.points.length; k += 21)
          if (f.points[k + 1] > bottom) points.push(new Vector3().fromArray(f.points, k))
        setGear(f.gear)
        for (const { group } of meshes.gear) {
          group.updateMatrixWorld(true)
          group.traverse((o) => {
            const a = o.geometry?.attributes.position
            if (a) for (let i = 0; i < a.count; i += 5) {
              const p = new Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld)
              if (p.y > bottom) points.push(p)
            }
          })
        }
      }
      const centre = new Vector3()
      for (const p of points) centre.addScaledVector(p, 1 / points.length)
      const dir = new Vector3(Math.sin(turn * RAD) * Math.cos(lift * RAD), Math.sin(lift * RAD), Math.cos(turn * RAD) * Math.cos(lift * RAD))
      const at = centre.clone(), v = new Vector3()
      let distance = 60
      const put = () => { camera.position.copy(at).addScaledVector(dir, distance); camera.lookAt(at); camera.updateMatrixWorld(true) }
      for (let i = 0; i < 8; i++) {
        put()
        let l = 9, r = -9, b = 9, t = -9
        for (const p of points) { v.copy(p).project(camera); l = Math.min(l, v.x); r = Math.max(r, v.x); b = Math.min(b, v.y); t = Math.max(t, v.y) }
        const half = Math.tan((camera.fov * RAD) / 2) * distance
        at.addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), ((l + r) / 2) * half)
        at.addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 1), ((b + t) / 2) * half)
        distance *= (Math.max(r - l, t - b) / 2) * 1.06
      }
      distance /= zoom
      view = { at, dir, distance, centre }
    }
    camera.position.copy(view.at).addScaledVector(view.dir, view.distance)
    camera.lookAt(view.at)
    lights.position.copy(view.centre)
    lights.rotation.y = exercise.camera.turn * RAD
    scene.updateMatrixWorld(true)
  }

  /** Eine Stelle der Bewegung zeichnen; ``close`` nur zum Prüfen: { bone, distance } */
  function draw(t, { size = 960, fine = true, close } = {}) {
    if (canvas.width !== size) renderer.setSize(size, size, false)
    const frame = frameAt(t, fine)
    aim()
    place(frame)
    scene.updateMatrixWorld(true)
    let distance = view.distance
    if (close) {
      const p = frame.solved.P[me.sk.at[close.bone]]
      distance = close.distance
      camera.position.copy(p).addScaledVector(close.dir ? new Vector3(...close.dir).normalize() : view.dir, distance)
      camera.lookAt(p)
      camera.updateMatrixWorld(true)
    }
    skin.scale((2 * distance * Math.tan((camera.fov * RAD) / 2)) / size)
    renderer.render(scene, camera)
  }

  /** Fertiges Bild in Ausgabegröße. Doppelt so groß gezeichnet und verkleinert: glattere Kanten. */
  function picture(t, size) {
    draw(t, { size: size * 2 })
    const out = new OffscreenCanvas(size, size)
    const pen = out.getContext('2d', { willReadFrequently: true })
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(canvas, 0, 0, size, size)
    // Schatten zum Rand hin ausblenden, damit er nicht hart abgeschnitten wird
    const image = pen.getImageData(0, 0, size, size)
    const margin = size * 0.115
    for (let y = 0, i = 3; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y)
      if (edge < margin && image.data[i] < 90) image.data[i] *= edge / margin
    }
    pen.putImageData(image, 0, 0)
    return { canvas: out, data: image.data }
  }
  const webp = async (c, quality) => new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality })).arrayBuffer())

  /** Standbild und Animation als WebP */
  async function exportFiles(nextExercise, nextLook, progress = () => {}) {
    await setUp(nextExercise, nextLook)
    const { size, fps, quality } = look.output
    const still = await webp(picture(exercise.still, size).canvas, quality)
    if (exercise.isometric) return { still, animation: null }
    const frames = []
    const steps = timeline(exercise.timing, fps)
    const cut = new OffscreenCanvas(size, size)
    let shown = null
    for (const [i, { t, ms }] of steps.entries()) {
      progress(i / steps.length)
      const { canvas: c, data } = picture(t, size)
      const box = shown ? changed(shown, data, size, size) : { x: 0, y: 0, width: size, height: size }
      if (!box) { frames.at(-1).ms += ms; continue }
      cut.width = box.width; cut.height = box.height
      cut.getContext('2d').drawImage(c, -box.x, -box.y)
      frames.push({ ...box, ms, file: await webp(cut, quality) })
      shown ??= new Uint8ClampedArray(data.length)
      for (let y = box.y; y < box.y + box.height; y++) {
        const a = (y * size + box.x) * 4
        shown.set(data.subarray(a, a + box.width * 4), a)
      }
      await new Promise((r) => setTimeout(r)) // Oberfläche nicht einfrieren
    }
    progress(1)
    return { still, animation: animate(frames, size, size) }
  }

  /** Griffpunkte zum Ziehen; ``x`` und ``y`` von 0 bis 1 im Bild, links oben beginnend */
  function grips(t, fine) {
    return handles(frameAt(t, fine).solved, me.sk, exercise).map((h) => {
      const p = h.at.clone().project(camera)
      return { ...h, x: (p.x + 1) / 2, y: (1 - p.y) / 2 }
    })
  }
  /** Punkt im Raum unter einer Bildstelle, in der Ebene durch ``through`` quer zum Blick. Die Stange
   * bewegt sich nur nach oben und vorne: mit ``along`` zählt die Ebene, in der sie das tut, sofern man sie schräg genug sieht. */
  function pick(x, y, through, along) {
    const ray = new Vector3(x * 2 - 1, 1 - y * 2, 0.5).unproject(camera).sub(camera.position).normalize()
    const ahead = camera.getWorldDirection(new Vector3())
    if (along && Math.abs(ahead.x) > 0.35) return camera.position.clone().addScaledVector(ray, (through.x - camera.position.x) / ray.x)
    return camera.position.clone().addScaledVector(ray, through.clone().sub(camera.position).dot(ahead) / ray.dot(ahead))
  }
  const freeze = (on) => { frozen = on; if (!on) view = null }

  return { setUp, grips, pick, freeze, draw, frameAt, picture, exportFiles, isReady: (t) => cache.has(t.toFixed(4)), get body() { return me } }
}
