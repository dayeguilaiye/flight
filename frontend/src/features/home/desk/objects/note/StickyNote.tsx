import { use, useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { CanvasTexture, InstancedMesh, MathUtils, Object3D, PlaneGeometry, Points, Quaternion, Raycaster, SRGBColorSpace, Vector2, Vector3, type Group } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, DESK_OBJECT, useHoverCursor } from '../interaction'
import { NOTEBOOK_FONT } from '../notebook/handwriting'
import { notebookAssets } from '../notebook/notebookAssets'
import { createPaperMaterial } from '../paperBend'
import { DeskMaterial } from '../../materials/DeskMaterial'

const SIZE = 0.076
const PAD = 0.005
/** How high the note floats under the pointer while carried. */
const CARRY = 0.016
const UP = new Vector3(0, 1, 0)
const turn = new Quaternion()

/** Lying on a surface with this normal, turned by `yaw` about it. */
function orient(pose: { normal: Vector3; yaw: number }, out: Quaternion) {
  return out.setFromUnitVectors(UP, pose.normal).multiply(turn.setFromAxisAngle(UP, pose.yaw))
}

function isInScene(object: Object3D, scene: Object3D) {
  let root = object
  while (root.parent) root = root.parent
  return root === scene
}

/** The desk object holding what was hit: the nearest named group (the console's is the one that is picked up). */
function holderOf(object: Object3D): Object3D | null {
  for (let current: Object3D | null = object; current; current = current.parent) if (current.name.startsWith(DESK_OBJECT)) return current
  return null
}

function drawNote(text: string): CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) throw new Error('2D canvas is unavailable')
  const paper = context.createLinearGradient(0, 0, 0, size)
  paper.addColorStop(0, '#f5e39a')
  paper.addColorStop(0.14, palette.note)
  paper.addColorStop(1, '#ecd681')
  context.fillStyle = paper
  context.fillRect(0, 0, size, size)
  // Written in a hurry with a blue ballpoint, a little crooked.
  context.translate(size / 2, size / 2)
  context.rotate(-0.06)
  context.fillStyle = '#2c3a63'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const lines = text.split('\n')
  const lineHeight = 112
  lines.forEach((line, index) => {
    context.font = `500 ${line.length > 10 ? 74 : 86}px ${NOTEBOOK_FONT}`
    context.fillText(line, (index - 1) * 10, (index - (lines.length - 1) / 2) * lineHeight)
  })
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

type Pose = { position: Vector3; normal: Vector3; yaw: number }
/**
 * Stuck to something: the note's pose in that object's own space, so it rides
 * along when the object moves (a hovered notebook lifts, the console is picked
 * up). The object is kept by name: the desk is rebuilt after visiting a work.
 */
type Stuck = { holder: string; position: Vector3; quaternion: Quaternion; yaw: number }
/** Where the note was stuck, for the rest of the visit. */
let remembered: Stuck | null = null

/** The first-visit hint on a sticky pad. Peel the note off and stick it anywhere; tap it and it flutters. */
export function StickyNote() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const layout = useDeskLayout()
  const sound = useDeskSound()
  const { camera, gl, scene } = useThree()
  use(notebookAssets())
  const text = t('home.desk.note')
  const texture = useMemo(() => drawNote(text), [text])
  useEffect(() => () => texture.dispose(), [texture])
  const geometry = useMemo(() => new PlaneGeometry(SIZE, SIZE, 1, 12), [])
  const paper = useMemo(() => createPaperMaterial({ roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      paper.material.dispose()
    },
    [geometry, paper],
  )
  paper.material.map = texture

  const placement = layout.placements.note
  const onPad = useMemo<Pose>(() => {
    const [x, y, z] = placement.position
    return { position: new Vector3(x, y + PAD + 0.0004, z), normal: UP, yaw: MathUtils.degToRad(placement.yaw) }
  }, [placement])
  const [stuck, setStuck] = useState(remembered)
  const holder = useRef<Object3D | null>(null)
  /** What it is stuck to, found again by name if the desk was rebuilt; without it, the note is back on its pad. */
  const findHolder = () => {
    if (!stuck) return null
    if (holder.current?.name !== stuck.holder || !isInScene(holder.current, scene)) holder.current = scene.getObjectByName(stuck.holder) ?? null
    return holder.current
  }

  const sheet = useRef<Group>(null)
  const placed = useRef(false)
  const carried = useRef<Pose | null>(null)
  const flutter = useRef({ value: 0, velocity: 0 })
  const [hovered, setHovered] = useState(false)
  const [holding, setHolding] = useState(false)
  useHoverCursor(hovered && look === null)
  useEffect(() => {
    if (!holding && !(hovered && look === null)) return
    const cursor = holding ? 'desk-grabbing' : 'desk-grab'
    document.body.classList.add(cursor)
    return () => document.body.classList.remove(cursor)
  }, [holding, hovered, look])

  const tap = () => {
    if (!reducedMotion) flutter.current.velocity += 24
  }

  const scratch = useMemo(() => ({ raycaster: new Raycaster(), pointer: new Vector2(), normal: new Vector3(), position: new Vector3(), goal: new Quaternion() }), [])
  /** The upward-facing surface under the pointer, skipping the note itself and the plant's leaves and the dust. */
  const surfaceUnder = (clientX: number, clientY: number, yaw: number): (Pose & { object: Object3D }) | null => {
    const rect = gl.domElement.getBoundingClientRect()
    scratch.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    scratch.raycaster.setFromCamera(scratch.pointer, camera)
    for (const hit of scratch.raycaster.intersectObjects(scene.children, true)) {
      if (!hit.face || hit.object instanceof Points || hit.object instanceof InstancedMesh) continue
      let own = false
      hit.object.traverseAncestors((ancestor) => {
        if (ancestor === sheet.current) own = true
      })
      if (own) continue
      const normal = scratch.normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld)
      if (normal.y < 0.6) continue
      return { position: hit.point.clone(), normal: normal.clone(), yaw, object: hit.object }
    }
    return null
  }
  const lifted = (pose: Pose, height: number): Pose => ({ ...pose, position: pose.position.clone().addScaledVector(pose.normal, height) })

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // In a close-up the note is just paper on whatever it is stuck to: taps go through to it.
    if (look) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const start = { x: event.clientX, y: event.clientY }
    const yaw = stuck && findHolder() ? stuck.yaw : onPad.yaw
    let moved = false
    let target: (Pose & { object: Object3D }) | null = null
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      if (!moved && Math.hypot(next.clientX - start.x, next.clientY - start.y) < 6) return
      if (!moved) {
        moved = true
        setHolding(true)
        sound.play((synth) => synth.foley('peel'))
      }
      const surface = surfaceUnder(next.clientX, next.clientY, yaw)
      if (surface) {
        target = surface
        carried.current = lifted(surface, CARRY)
      }
    }
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setHolding(false)
      carried.current = null
      if (!moved) tap()
      if (!target) return
      const pose = lifted(target, 0.0006)
      const object = holderOf(target.object)
      object?.updateWorldMatrix(true, false)
      // Dropped back on its own pad, it is simply on the pad again.
      const stuckHere: Stuck | null = object && {
        holder: object.name,
        position: object.worldToLocal(pose.position.clone()),
        quaternion: object.getWorldQuaternion(new Quaternion()).invert().multiply(orient(pose, new Quaternion())),
        yaw,
      }
      remembered = stuckHere
      setStuck(stuckHere)
      sound.play((synth) => synth.foley('stick'))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  useFrame((_, delta) => {
    const note = sheet.current
    if (!note) return
    const goal = scratch.position
    const on = carried.current ? null : findHolder()
    if (carried.current) {
      goal.copy(carried.current.position)
      orient(carried.current, scratch.goal)
    } else if (stuck && on) {
      on.updateWorldMatrix(true, false)
      goal.copy(stuck.position).applyMatrix4(on.matrixWorld)
      on.getWorldQuaternion(scratch.goal).multiply(stuck.quaternion)
    } else {
      goal.copy(onPad.position)
      orient(onPad, scratch.goal)
    }
    // It starts where it belongs; carried or resting it eases, and once stuck it holds on tight.
    const follow = !placed.current ? 1 : on && !holding ? 1 - Math.exp(-40 * delta) : 1 - Math.exp(-(carried.current ? 22 : 16) * delta)
    placed.current = true
    note.position.lerp(goal, follow)
    note.quaternion.slerp(scratch.goal, follow)
    // Carried, the note sags into a curve; tapped, it flutters.
    const spring = flutter.current
    const step = Math.min(delta, 1 / 30)
    spring.velocity += (-260 * spring.value - 9 * spring.velocity) * step
    spring.value += spring.velocity * step
    paper.uniforms.bend.value = MathUtils.damp(paper.uniforms.bend.value, (holding ? 2.4 : 0) + spring.value * 0.12, 18, delta)
  })

  const [px, py, pz] = placement.position
  return (
    <>
      {/* The pad of notes underneath. */}
      <mesh castShadow position={[px, py + PAD / 2, pz]} receiveShadow rotation={[0, MathUtils.degToRad(placement.yaw), 0]}>
        <boxGeometry args={[SIZE, PAD, SIZE]} />
        <DeskMaterial surface="paper" color={palette.note} roughness={0.9} />
      </mesh>
      <group
        // Peeling and tapping happen on pointer events; the click must not also reach the mat below.
        // In a close-up it does: whatever the note is on takes the tap.
        onClick={(event) => {
          if (!look) event.stopPropagation()
        }}
        onPointerDown={onPointerDown}
        onPointerOut={() => setHovered(false)}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        ref={sheet}
      >
        <mesh castShadow geometry={geometry} material={paper.material} receiveShadow rotation={[-Math.PI / 2, 0, 0]} />
        <A11yProxy label={t('home.desk.noteLabel')} onActivate={tap} position={[0, 0.004, 0]} tabbable={look === null && leaving === null} />
      </group>
    </>
  )
}
