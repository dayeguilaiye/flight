import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html, RoundedBox } from '@react-three/drei'
import { BackSide, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, FrontSide, Matrix4, Mesh, Ray, SRGBColorSpace, type Group, type Object3D } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { notebookText, type NotebookText } from '../../../content/notebookPages'
import { workOnObject } from '../../../content/works'
import { constrainGrab, deformSheet, turnProgress, type Sheet } from '../../../domain/pageCurl'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { Sticker3D } from '../../sticker/Sticker3D'
import { createPageEdgeTexture } from '../../textures'
import { A11yProxy } from '../interaction'
import { notebookAssets } from './notebookAssets'
import { COVER, createRibbonGeometry, createSheetGrid, createStackGeometry, leftTop, NOTEBOOK_STICKER, PAGE_HEIGHT, PAGE_WIDTH, rightTop } from './notebookGeometry'
import { CONTENTS_LINK, drawPage, type PageId } from './pageArt'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { DiveTarget } from '../../departure/diveTarget'

/**
 * Spread k shows page 2k on the left (the inside cover for k = 0) and 2k + 1 on
 * the right. Sheet s carries page 2s + 1 on its front and 2s + 2 on its back.
 */
const PAGES: ReadonlyArray<PageId> = ['insideCover', 'contents', 'gormPaths', 'gormExperiments']
const pageId = (page: number): PageId => PAGES[page] ?? 'blank'
const LAST_SPREAD = 2
/** The GORM spread. The notebook lies open at its latest notes. */
const LATEST_SPREAD = 1
const STICKER_PAGE = 3

/** The moving sheet floats this far above the stack beneath it, so the two never z-fight. */
const SHEET_LIFT = 0.00015
const curl: Sheet = {
  width: PAGE_WIDTH,
  height: PAGE_HEIGHT,
  right: (u) => rightTop(u) + SHEET_LIFT,
  left: (u) => leftTop(u) + SHEET_LIFT,
  maxRadius: 0.045,
}

type Vec2 = [number, number]
const mirror = ([u, v]: Readonly<Vec2>): Vec2 => [-u, v]

/** The corner a scripted turn takes hold of, and how a hovered page lifts it. */
const CORNER: Vec2 = [PAGE_WIDTH - 0.004, PAGE_HEIGHT / 2 - 0.012]
const HOVER_FROM: Vec2 = [PAGE_WIDTH - 0.001, PAGE_HEIGHT / 2 - 0.001]
const HOVER_TO: Vec2 = [PAGE_WIDTH - 0.018, PAGE_HEIGHT / 2 - 0.014]

const SPRING = 13
const TAP_PIXELS = 8
const TAP_MS = 350
/** Meters per second toward the far side that finish a turn regardless of how far it got. */
const FLING = 0.3

type Motion = {
  sheet: number
  /** The sheet point held, in (u, v). */
  from: Vec2
  /** Where that point is now, in notebook (x, z). */
  to: Vec2
  velocity: Vec2
  /** Where `to` springs toward; null while a pointer holds the sheet. */
  goal: Vec2 | null
  hover: boolean
  /** Whether reaching the goal ends the motion (a lifted corner rests there instead). */
  ends: boolean
}

type Drag = {
  pointerId: number
  side: 'left' | 'right'
  point: Vec2
  x: number
  y: number
  time: number
  samples: Array<[number, number, number]>
  stopListening: () => void
}

/** The sheet meshes stay mounted while hidden; they must not catch taps meant for the pages. */
const noRaycast = () => {}

/** A critically damped spring, stepped implicitly so it is stable at any frame rate. */
function spring(motion: Motion, goal: Vec2, delta: number) {
  const dt = Math.min(delta, 1 / 30)
  const f = 1 + 2 * dt * SPRING
  const k = dt * SPRING * SPRING
  for (const axis of [0, 1] as const) {
    const x = motion.to[axis]
    const v = motion.velocity[axis]
    const det = f + dt * k
    motion.to[axis] = (f * x + dt * v + dt * k * goal[axis]) / det
    motion.velocity[axis] = (v + k * (goal[axis] - x)) / det
  }
}

function usePageTextures(text: NotebookText, width: number, sticker: HTMLImageElement) {
  const anisotropy = useThree((state) => state.gl.capabilities.getMaxAnisotropy())
  const cache = useMemo(() => new Map<string, CanvasTexture>(), [text, width])
  useEffect(() => () => cache.forEach((texture) => texture.dispose()), [cache])
  return useCallback(
    (page: number, withSticker: boolean) => {
      const key = `${page}:${withSticker}`
      let texture = cache.get(key)
      if (!texture) {
        const canvas = document.createElement('canvas')
        drawPage(canvas, { id: pageId(page), number: page }, text, width, withSticker ? sticker : null)
        texture = new CanvasTexture(canvas)
        texture.colorSpace = SRGBColorSpace
        texture.anisotropy = anisotropy
        cache.set(key, texture)
      }
      return texture
    },
    [anisotropy, cache, sticker, text, width],
  )
}

function useSheetMesh() {
  return useMemo(() => {
    const grid = createSheetGrid()
    const position = new BufferAttribute(new Float32Array(grid.count * 3), 3)
    const front = new BufferGeometry()
    const back = new BufferGeometry()
    front.setAttribute('position', position)
    back.setAttribute('position', position)
    front.setAttribute('uv', new BufferAttribute(grid.front, 2))
    back.setAttribute('uv', new BufferAttribute(grid.back, 2))
    front.setIndex(grid.index)
    back.setIndex(grid.index)
    deformSheet(curl, null, grid.points, position.array as Float32Array)
    front.computeVertexNormals()
    front.computeBoundingSphere()
    back.setAttribute('normal', front.getAttribute('normal'))
    back.boundingSphere = front.boundingSphere
    return { grid, position, front, back }
  }, [])
}

function spreadDescription(spread: number, text: NotebookText, t: ReturnType<typeof useI18n>['t']): string {
  const pages = t('home.desk.notebook.pages', { first: Math.max(1, spread * 2), last: spread * 2 + 1 })
  if (spread === 0) {
    const { cover, contents } = text
    return [
      pages,
      `${t('home.desk.notebook.insideCover')}: ${cover.belongsTo} ${cover.owner}. ${cover.subtitle}. ${cover.returnNote}`,
      `${contents.title}: ${contents.entries.map((entry) => `${entry.title}, ${entry.page}`).join('; ')}`,
    ].join('\n')
  }
  if (spread === 1) {
    const { gorm, experiments } = text
    return [
      pages,
      `${gorm.title}. ${gorm.subtitle} ${gorm.question}`,
      `GORM: ${gorm.gormSteps.join(' → ')} → ${gorm.database}. sqlc: ${gorm.sqlcSteps.join(' → ')} → ${gorm.database}.`,
      `${gorm.homeworkTitle}: ${gorm.homework}`,
      `${experiments.title}: ${experiments.items.map((item) => `${item.name}: ${item.note}`).join('; ')}. ${experiments.conclusion}`,
    ].join('\n')
  }
  return `${pages}\n${t('home.desk.notebook.blank')}`
}

/** An A5 notebook lying open at its latest notes. In close-up, its pages turn like paper. */
export function Notebook() {
  const sticker = use(notebookAssets())
  const { locale, t } = useI18n()
  const { look, leaving, quality, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const text = notebookText[locale]
  const focused = look === 'notebook'

  const root = useRef<Group>(null)
  const leftStackMesh = useRef<Mesh>(null)
  const rightStackMesh = useRef<Mesh>(null)
  const sheetMeshes = useRef<Object3D[]>([])
  const [spread, setSpread] = useState(LATEST_SPREAD)
  const spreadNow = useRef(LATEST_SPREAD)
  const [moving, setMoving] = useState<{ sheet: number; hover: boolean } | null>(null)
  const motion = useRef<Motion | null>(null)
  const drag = useRef<Drag | null>(null)
  const [hovered, setHovered] = useState(false)

  const pageTexture = usePageTextures(text, quality === 'high' ? 1536 : 1024, sticker)
  const sheet = useSheetMesh()
  const leftStack = useMemo(() => createStackGeometry(leftTop, -1), [])
  const rightStack = useMemo(() => createStackGeometry(rightTop, 1), [])
  const ribbon = useMemo(createRibbonGeometry, [])
  const edges = useMemo(createPageEdgeTexture, [])
  useEffect(
    () => () => {
      for (const disposable of [sheet.front, sheet.back, leftStack, rightStack, ribbon, edges]) disposable.dispose()
    },
    [edges, leftStack, ribbon, rightStack, sheet],
  )

  const settle = useCallback((next: number) => {
    spreadNow.current = next
    setSpread(next)
  }, [])

  const begin = useCallback((next: Motion) => {
    motion.current = next
    setMoving({ sheet: next.sheet, hover: next.hover })
  }, [])

  const stop = useCallback(() => {
    motion.current = null
    setMoving(null)
  }, [])

  /** Turns one page forward (+1) or back (−1), as if a hand flicked the corner. */
  const turn = useCallback(
    (direction: 1 | -1) => {
      if (motion.current && !motion.current.hover) return
      const current = spreadNow.current
      const target = current + direction
      if (target < 0 || target > LAST_SPREAD) return
      if (reducedMotion) {
        stop()
        settle(target)
        return
      }
      const forward = direction === 1
      begin({
        sheet: forward ? current : current - 1,
        from: [...CORNER],
        to: forward ? [...CORNER] : mirror(CORNER),
        // The corner leads, rising toward the head, so the fold runs diagonally.
        velocity: [forward ? -0.55 : 0.55, -0.32],
        goal: forward ? mirror(CORNER) : [...CORNER],
        hover: false,
        ends: true,
      })
      sound.play((synth) => synth.pageTurn(0.5, 0.55))
    },
    [begin, reducedMotion, settle, sound, stop],
  )

  // The notebook goes back to its latest notes when the visitor looks away.
  useEffect(() => {
    if (focused || spread === LATEST_SPREAD || moving?.hover === false) return
    turn(spread < LATEST_SPREAD ? 1 : -1)
  }, [focused, moving, spread, turn])

  useEffect(() => {
    if (!focused) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') turn(1)
      else if (event.key === 'ArrowLeft') turn(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focused, turn])

  // A hovered notebook lifts the corner of its right page: an invitation to turn it.
  useEffect(() => {
    const current = motion.current
    if (hovered && !current && !reducedMotion && leaving === null && spread < LAST_SPREAD) {
      begin({ sheet: spread, from: [...HOVER_FROM], to: [...HOVER_FROM], velocity: [0, 0], goal: [...HOVER_TO], hover: true, ends: false })
    } else if (!hovered && current?.hover) {
      current.goal = [...current.from]
      current.ends = true
    }
  }, [begin, hovered, leaving, reducedMotion, spread])

  const inverse = useMemo(() => new Matrix4(), [])
  const ray = useMemo(() => new Ray(), [])
  /** Where the pointer's ray meets the plane of the right page's outer edge, in notebook (x, z). */
  const pointOnPage = (event: ThreeEvent<PointerEvent>): Vec2 | null => {
    const group = root.current
    if (!group) return null
    inverse.copy(group.matrixWorld).invert()
    ray.copy(event.ray).applyMatrix4(inverse)
    const distance = (rightTop(PAGE_WIDTH) - ray.origin.y) / ray.direction.y
    if (!(distance > 0)) return null
    return [ray.origin.x + ray.direction.x * distance, ray.origin.z + ray.direction.z * distance]
  }

  const tap = (side: 'left' | 'right', [x, z]: Vec2) => {
    const u = Math.abs(x)
    const millimeters = { x: u * 1000, y: (z + PAGE_HEIGHT / 2) * 1000 }
    const link = CONTENTS_LINK
    const onLink = millimeters.x >= link.x && millimeters.x <= link.x + link.width && millimeters.y >= link.y && millimeters.y <= link.y + link.height
    if (side === 'right' && spreadNow.current === 0 && onLink) turn(1)
    else if (u > PAGE_WIDTH * 0.62) turn(side === 'right' ? 1 : -1)
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (!focused || drag.current || (motion.current && !motion.current.hover)) return
    const object = event.object
    const side = object === leftStackMesh.current ? 'left' : object === rightStackMesh.current || sheetMeshes.current.includes(object) ? 'right' : null
    if (!side) return
    event.stopPropagation()
    const local = root.current?.worldToLocal(event.point.clone())
    if (!local) return
    const point: Vec2 = [local.x, local.z]
    ;(event.target as Element).setPointerCapture(event.pointerId)
    // React Three Fiber never passes pointercancel to handlers; a cancelled touch must still let go.
    const pointerId = event.pointerId
    const cancel = (native: PointerEvent) => {
      if (native.pointerId === pointerId) endDrag(null)
    }
    window.addEventListener('pointercancel', cancel)
    drag.current = {
      pointerId,
      side,
      point,
      x: event.nativeEvent.clientX,
      y: event.nativeEvent.clientY,
      time: performance.now(),
      samples: [],
      stopListening: () => window.removeEventListener('pointercancel', cancel),
    }
    const sheetIndex = side === 'right' ? spreadNow.current : spreadNow.current - 1
    if (sheetIndex < 0 || sheetIndex >= LAST_SPREAD) {
      if (motion.current?.hover) stop()
      return
    }
    const held: Vec2 = side === 'right' ? [point[0], point[1]] : mirror(point)
    begin({ sheet: sheetIndex, from: held, to: [...point], velocity: [0, 0], goal: null, hover: false, ends: true })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    const current = drag.current
    const held = motion.current
    if (!current || event.pointerId !== current.pointerId || !held || held.goal) return
    // Every mesh under the pointer bubbles here; one update per move is enough.
    event.stopPropagation()
    const point = pointOnPage(event)
    if (!point) return
    held.to = point
    const now = performance.now()
    current.samples.push([now, point[0], point[1]])
    while (current.samples.length > 2 && now - current.samples[0][0] > 90) current.samples.shift()
  }

  /** Lets go of the page: a tap turns it, a drag finishes or falls back. `client` is null for a cancelled pointer. */
  function endDrag(client: { x: number; y: number } | null) {
    const current = drag.current
    if (!current) return
    drag.current = null
    current.stopListening()
    const held = motion.current
    const moved = client ? Math.hypot(client.x - current.x, client.y - current.y) : Infinity
    if (moved < TAP_PIXELS && performance.now() - current.time < TAP_MS) {
      if (held && !held.goal) stop()
      tap(current.side, current.point)
      return
    }
    if (!held || held.goal) return

    const [first, last] = [current.samples[0], current.samples[current.samples.length - 1]]
    const seconds = client && first && last ? (last[0] - first[0]) / 1000 : 0
    const velocity: Vec2 = seconds > 0.01 ? [(last[1] - first[1]) / seconds, (last[2] - first[2]) / seconds] : [0, 0]
    const progress = turnProgress(curl, constrainGrab(curl, { from: held.from, to: held.to }))
    const forward = current.side === 'right'
    const finishes = forward ? progress > 0.5 || velocity[0] < -FLING : progress < 0.5 || velocity[0] > FLING
    const endsTurned = forward === finishes
    held.goal = endsTurned ? mirror(held.from) : [...held.from]
    held.velocity = velocity
    if (reducedMotion) held.to = [...held.goal]
    if (finishes) sound.play((synth) => synth.pageTurn(0.42, Math.min(1, 0.35 + Math.abs(velocity[0]) / 1.4)))
  }

  useEffect(() => () => drag.current?.stopListening(), [])

  const onPointerUp = (event: ThreeEvent<PointerEvent>) => {
    if (event.pointerId !== drag.current?.pointerId) return
    event.stopPropagation()
    ;(event.target as Element).releasePointerCapture(event.pointerId)
    endDrag({ x: event.nativeEvent.clientX, y: event.nativeEvent.clientY })
  }

  useFrame((_, delta) => {
    const current = motion.current
    if (!current) return
    if (current.goal) spring(current, current.goal, delta)
    deformSheet(curl, constrainGrab(curl, { from: current.from, to: current.to }), sheet.grid.points, sheet.position.array as Float32Array)
    sheet.position.needsUpdate = true
    sheet.front.computeVertexNormals()
    sheet.front.computeBoundingSphere()

    const goal = current.goal
    if (!goal || !current.ends) return
    const resting = Math.hypot(current.to[0] - goal[0], current.to[1] - goal[1]) < 0.0004 && Math.hypot(...current.velocity) < 0.005
    if (!resting) return
    stop()
    if (!current.hover) settle(goal[0] < 0 ? current.sheet + 1 : current.sheet)
  })

  // While a page is turning or partly covered, the GORM page wears a painted copy of its sticker.
  const stickerOnDesk = spread === LATEST_SPREAD && (moving === null || moving.hover)
  const page = (number: number) => pageTexture(number, number === STICKER_PAGE && !stickerOnDesk)
  const leftPage = moving ? moving.sheet * 2 : spread * 2
  const rightPage = moving ? moving.sheet * 2 + 3 : spread * 2 + 1
  const turning = moving ?? { sheet: spread }
  const canTurn = (direction: 1 | -1) => focused && moving === null && spread + direction >= 0 && spread + direction <= LAST_SPREAD

  return (
    <group
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => setHovered(event.pointerType === 'mouse')}
      onPointerUp={onPointerUp}
      ref={root}
    >
      <RoundedBox args={[COVER.width * 2, COVER.thickness, COVER.height]} castShadow position={[0, COVER.thickness / 2, 0]} radius={0.001} receiveShadow smoothness={2}>
        <DeskMaterial surface="leather" color={palette.cover} roughness={0.62} />
      </RoundedBox>
      {(
        [
          [leftStack, leftStackMesh, leftPage],
          [rightStack, rightStackMesh, rightPage],
        ] as const
      ).map(([geometry, ref, number]) => (
        <mesh castShadow geometry={geometry} key={geometry.uuid} receiveShadow ref={ref}>
          <DeskMaterial surface="paper" attach="material-0" map={page(number)} roughness={0.92} />
          <DeskMaterial surface="paper" attach="material-1" color="#f2ead9" map={edges} roughness={0.95} />
        </mesh>
      ))}
      {(
        [
          [sheet.front, FrontSide, turning.sheet * 2 + 1],
          [sheet.back, BackSide, turning.sheet * 2 + 2],
        ] as const
      ).map(([geometry, side, number], index) => (
        <mesh
          castShadow
          frustumCulled={false}
          geometry={geometry}
          key={side}
          receiveShadow
          ref={(mesh) => {
            if (mesh) sheetMeshes.current[index] = mesh
          }}
          raycast={moving ? Mesh.prototype.raycast : noRaycast}
          visible={moving !== null}
        >
          <DeskMaterial surface="paper" map={page(number)} roughness={0.92} side={side} />
        </mesh>
      ))}
      <mesh castShadow geometry={ribbon} receiveShadow>
        <DeskMaterial surface="metal" color={palette.ribbon} roughness={0.48} side={DoubleSide} />
      </mesh>
      {/* The open spread, centered on the gutter. */}
      <DiveTarget position={[0, rightTop(PAGE_WIDTH / 2), 0]} size={[2 * PAGE_WIDTH, PAGE_HEIGHT]} work={workOnObject('notebook').id} />
      <Sticker3D
        hidden={!stickerOnDesk}
        position={[NOTEBOOK_STICKER.u, rightTop(NOTEBOOK_STICKER.u) + 0.0004, NOTEBOOK_STICKER.v]}
        spin={NOTEBOOK_STICKER.spin}
        work={workOnObject('notebook')}
      />
      {/* Always mounted (each is a drei Html root); only usable in the close-up. */}
      <A11yProxy label={t('home.desk.notebook.previous')} onActivate={() => turn(-1)} position={[-0.11, 0.012, 0.02]} tabbable={canTurn(-1)} />
      <A11yProxy label={t('home.desk.notebook.next')} onActivate={() => turn(1)} position={[0.11, 0.012, 0.02]} tabbable={canTurn(1)} />
      <Html position={[0, 0, 0]} style={{ pointerEvents: 'none' }} wrapperClass="desk-proxy-anchor">
        <p aria-live="polite" className="sr-only">
          {focused ? spreadDescription(spread, text, t) : null}
        </p>
      </Html>
    </group>
  )
}
