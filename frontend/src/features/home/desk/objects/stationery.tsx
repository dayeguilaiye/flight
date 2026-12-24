/** Flat things on the desk: the cutting mat and the sheet of spare stickers. */
import { useEffect, useMemo } from 'react'
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, SRGBColorSpace } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MAT_THICKNESS } from '../../domain/layout'
import { palette } from '../palette'
import { STICKER_SIZE, useStickerTexture } from '../sticker/Sticker3D'
import { createCuttingMatTexture } from '../textures'
import { DeskMaterial } from '../materials/DeskMaterial'

function useDisposable<T extends { dispose: () => void }>(create: () => T): T {
  const value = useMemo(create, [create])
  useEffect(() => () => value.dispose(), [value])
  return value
}

const makeMatTexture = () => createCuttingMatTexture(920, 620)

export function CuttingMat() {
  const texture = useDisposable(makeMatTexture)
  return (
    <mesh position={[0, MAT_THICKNESS / 2, 0]} receiveShadow>
      <boxGeometry args={[0.92, MAT_THICKNESS, 0.62]} />
      <DeskMaterial surface="rubber" attach="material-0" color={palette.matEdge} roughness={0.9} />
      <DeskMaterial surface="rubber" attach="material-1" color={palette.matEdge} roughness={0.9} />
      <DeskMaterial surface="rubber" attach="material-2" map={texture} roughness={0.86} />
      <DeskMaterial surface="rubber" attach="material-3" color={palette.matEdge} roughness={0.9} />
      <DeskMaterial surface="rubber" attach="material-4" color={palette.matEdge} roughness={0.9} />
      <DeskMaterial surface="rubber" attach="material-5" color={palette.matEdge} roughness={0.9} />
    </mesh>
  )
}

/** The sticker sheet, in meters: x to the right, z toward the viewer. */
const SHEET = { width: 0.1, depth: 0.14, corner: 0.005, thickness: 0.0003 } as const
/** The printed strip across the top, with the hole the sheet hung from. */
const HEADER = { depth: 0.0145, hole: 0.003 } as const
/** The places of the three stickers, top to bottom; the first one is already used. */
const STICKER_ROWS = [-0.0335, 0.0065, 0.0465] as const
const [USED_ROW, ...SPARE_ROWS] = STICKER_ROWS
/** The sticker's art fills this much of its square texture. */
const STICKER_RADIUS = (STICKER_SIZE / 2) * 0.97
const VINYL = 0.0003
const SHEET_FONT = '-apple-system, "Helvetica Neue", Arial, sans-serif'

/** The corner nearest the viewer's left has been thumbed: past this distance from the middle, toward it, the sheet curls up. */
const CURL = { from: 0.036, amount: 6.2 } as const

/** How high the sheet lies above the desk at a point. */
function curlHeight(x: number, z: number) {
  const past = Math.max(0, (z - x) * Math.SQRT1_2 - CURL.from)
  return CURL.amount * past * past
}

/** Lays a flat geometry (built around y = 0) on the curling sheet. */
function drape(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position')
  for (let index = 0; index < position.count; index += 1) {
    position.setY(index, position.getY(index) + curlHeight(position.getX(index), position.getZ(index)))
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Joins rows of points, each as long as the next, into a surface. */
function surfaceOf(rows: ReadonlyArray<ReadonlyArray<readonly [x: number, y: number, z: number, u: number, v: number]>>) {
  const points = rows.flat()
  const stride = rows[0].length
  const index: number[] = []
  for (let row = 0; row < rows.length - 1; row += 1) {
    for (let step = 0; step < stride - 1; step += 1) {
      const a = row * stride + step
      index.push(a, a + stride, a + 1, a + 1, a + stride, a + stride + 1)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points.flatMap(([x, y, z]) => [x, y, z]), 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(points.flatMap(([, , , u, v]) => [u, v]), 2))
  geometry.setIndex(index)
  return geometry
}

function mergeAndDispose(parts: BufferGeometry[]) {
  const merged = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return merged
}

/** The release liner: a rounded sheet, its cut edge, and the curl. */
function createLinerGeometry() {
  const { width, depth, corner, thickness } = SHEET
  const uv = (x: number, z: number) => [x / width + 0.5, 0.5 - z / depth] as const
  /** Half the sheet's width at this depth: narrower across the rounded corners. */
  const halfWidth = (z: number) => {
    const into = Math.max(0, Math.abs(z) - (depth / 2 - corner))
    return width / 2 - corner + Math.sqrt(Math.max(0, corner * corner - into * into))
  }
  const lines: number[] = []
  // Rows close together across the corners, where the outline turns.
  for (let step = 0; step <= 8; step += 1) lines.push(-depth / 2 + corner * (1 - Math.cos((step / 8) * (Math.PI / 2))))
  for (let step = 1; step < 36; step += 1) lines.push(-depth / 2 + corner + ((depth - 2 * corner) * step) / 36)
  for (let step = 0; step <= 8; step += 1) lines.push(depth / 2 - corner * (1 - Math.sin((step / 8) * (Math.PI / 2))))
  const top = surfaceOf(
    lines.map((z) =>
      Array.from({ length: 33 }, (_, column) => {
        const x = halfWidth(z) * (column / 16 - 1)
        return [x, thickness, z, ...uv(x, z)] as const
      }),
    ),
  )
  // Around the sheet: down the right, along the front, up the left and along the back. The straight
  // front and back need points of their own, to follow the curl.
  const front = Array.from({ length: 31 }, (_, step) => 1 - (step + 1) / 16)
  const outline = [
    ...lines.map((z) => [halfWidth(z), z] as const),
    ...front.map((share) => [halfWidth(depth / 2) * share, depth / 2] as const),
    ...[...lines].reverse().map((z) => [-halfWidth(z), z] as const),
    ...front.map((share) => [-halfWidth(depth / 2) * share, -depth / 2] as const),
  ]
  outline.push(outline[0])
  const edge = surfaceOf([outline.map(([x, z]) => [x, 0, z, ...uv(x * 0.98, z * 0.98)] as const), outline.map(([x, z]) => [x, thickness, z, ...uv(x * 0.98, z * 0.98)] as const)])
  return mergeAndDispose([drape(top), drape(edge)])
}

/** The two spare stickers: discs of vinyl with a cut edge, following the sheet's curl. */
function createSpareGeometry() {
  const segments = 64
  const parts = SPARE_ROWS.flatMap((z, row) => {
    const spin = (row + 1) * 0.6
    const ring = (radius: number, y: number) =>
      Array.from({ length: segments + 1 }, (_, step) => {
        const angle = (step / segments) * Math.PI * 2
        const [across, down] = [Math.cos(angle) * radius, Math.sin(angle) * radius]
        // The art turned within its cut: u to the right and v up, seen from above.
        const u = (across * Math.cos(spin) - down * Math.sin(spin)) / STICKER_SIZE + 0.5
        const v = 0.5 - (across * Math.sin(spin) + down * Math.cos(spin)) / STICKER_SIZE
        return [across, y, z + down, u, v] as const
      })
    const y = SHEET.thickness + VINYL
    // The very edge rolls over a little, so it catches the light.
    const face = surfaceOf([0.985, 0.75, 0.5, 0.25, 0].map((share) => ring(STICKER_RADIUS * share, y)))
    const edge = surfaceOf([ring(STICKER_RADIUS, SHEET.thickness), ring(STICKER_RADIUS, y - VINYL * 0.35), ring(STICKER_RADIUS * 0.985, y)])
    return [drape(face), drape(edge)]
  })
  return mergeAndDispose(parts)
}

/** What is printed on and cut into the liner; the hang hole is see-through. */
function createLinerTexture() {
  const scale = 10 // pixels per millimeter
  const width = SHEET.width * 1000 * scale
  const height = SHEET.depth * 1000 * scale
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const px = (x: number) => (x + SHEET.width / 2) * 1000 * scale
  const pz = (z: number) => (z + SHEET.depth / 2) * 1000 * scale
  const circle = (x: number, z: number, radius: number) => {
    context.beginPath()
    context.arc(px(x), pz(z), radius * 1000 * scale, 0, Math.PI * 2)
  }

  context.fillStyle = palette.backing
  context.fillRect(0, 0, width, height)

  const header = HEADER.depth * 1000 * scale
  context.fillStyle = palette.terracotta
  context.fillRect(0, 0, width, header)
  context.fillStyle = palette.backing
  context.textBaseline = 'middle'
  context.font = `700 ${4.2 * scale}px ${SHEET_FONT}`
  context.letterSpacing = `${0.5 * scale}px`
  context.textAlign = 'left'
  context.fillText('flight', 7 * scale, header * 0.53)
  context.font = `600 ${2.3 * scale}px ${SHEET_FONT}`
  context.letterSpacing = `${0.35 * scale}px`
  context.textAlign = 'right'
  context.fillText('STICKERS × 3', width - 7 * scale, header * 0.54)

  for (const z of STICKER_ROWS) {
    // The kiss cut: the blade scores the liner around each sticker, with a raised lip outside it.
    circle(0, z, STICKER_RADIUS + 0.00045)
    context.lineWidth = 0.5 * scale
    context.strokeStyle = 'rgba(255, 255, 255, 0.9)'
    context.stroke()
    circle(0, z, STICKER_RADIUS + 0.0001)
    context.lineWidth = 0.28 * scale
    context.strokeStyle = 'rgba(112, 98, 80, 0.75)'
    context.stroke()
  }
  // Where the used one was, the bare silicone is a little darker, and a shade lies along the cut's far side.
  context.save()
  circle(0, USED_ROW, STICKER_RADIUS)
  context.clip()
  context.fillStyle = 'rgba(178, 156, 122, 0.22)'
  context.fill()
  context.translate(0, 0.35 * scale)
  circle(0, USED_ROW, STICKER_RADIUS + 0.0003)
  context.lineWidth = 0.9 * scale
  context.strokeStyle = 'rgba(96, 80, 60, 0.28)'
  context.stroke()
  context.restore()

  context.globalCompositeOperation = 'destination-out'
  circle(0, -SHEET.depth / 2 + HEADER.depth / 2, HEADER.hole)
  context.fill()

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 16
  return texture
}

/** A kiss-cut sheet: two spare stickers on glossy release liner, and the outline of one already used. */
export function StickerSheet() {
  const art = useStickerTexture()
  const liner = useDisposable(createLinerGeometry)
  const spares = useDisposable(createSpareGeometry)
  const print = useDisposable(createLinerTexture)
  return (
    <group>
      {/* Thinner than the depth buffer can tell from the desk across the room, so both are offset toward the camera, further than the desk's scan. */}
      <mesh castShadow geometry={liner} receiveShadow>
        <DeskMaterial surface="gloss" alphaTest={0.5} map={print} polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} roughness={0.2} side={DoubleSide} />
      </mesh>
      <mesh castShadow geometry={spares} receiveShadow>
        <DeskMaterial surface="gloss" map={art} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} roughness={0.44} />
      </mesh>
    </group>
  )
}
