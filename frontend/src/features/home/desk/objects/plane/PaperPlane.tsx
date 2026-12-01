import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import { BufferAttribute, BufferGeometry, DoubleSide, Plane, Raycaster, Vector2, Vector3, type Group } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { workOnObject } from '../../../content/works'
import type { DeskLayout } from '../../../domain/layout'
import type { FocusableId } from '../../../domain/look'
import { planFlight, type Flight, type PlaneSpot } from '../../../domain/paperPlane'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { useDeskSound } from '../../sound'
import { useDeskStage } from '../../stage'
import { A11yProxy, deskObjectName, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'

/** A folded dart, nose along +x, resting on its keel and wing tips. */
function createPlaneGeometry() {
  const nose = [0.079, 0.007, 0]
  const tail = [-0.079, 0.01, 0]
  const left = [-0.079, 0.017, -0.044]
  const right = [-0.079, 0.017, 0.044]
  const leftFold = [-0.079, 0.011, -0.016]
  const rightFold = [-0.079, 0.011, 0.016]
  const keel = [-0.07, 0, 0]
  const triangles = [
    // Each wing in two panels, creased where the paper was folded.
    [nose, leftFold, tail],
    [nose, left, leftFold],
    [nose, tail, rightFold],
    [nose, rightFold, right],
    // The body below the spine.
    [nose, keel, tail],
  ]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(triangles.flat(2)), 3))
  geometry.computeVertexNormals()
  return geometry
}

const deskPlane = new Plane(new Vector3(0, 1, 0), 0)

type Rest = { spot: PlaneSpot<FocusableId>; layout: DeskLayout }
/** Where the plane last came to rest, kept for the visit. */
let remembered: Rest | null = null

/** Flick it across the desk: it loops the room and lands beside a work, whose sticker shimmers. */
export function PaperPlane() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion, onExit } = useDesk()
  const layout = useDeskLayout()
  const sound = useDeskSound()
  const stage = useDeskStage()
  const { camera, gl, clock } = useThree()
  const geometry = useMemo(createPlaneGeometry, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const group = useRef<Group>(null)

  const [rest, setRest] = useState<Rest>(() => remembered ?? { spot: layout.planeSpots[0], layout })
  // Turning a phone moves everything: rest beside the same work in the new arrangement.
  const resting = rest.layout === layout ? rest.spot : (layout.planeSpots.find((spot) => spot.id === rest.spot.id) ?? layout.planeSpots[0])
  // The flight keeps the layout it was planned in: turning a phone mid-flight lands it in that layout's spot.
  const flight = useRef<{ plan: Flight<FocusableId>; start: number; layout: DeskLayout; touchedDown: boolean } | null>(null)
  const [flying, setFlying] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [hovered, setHovered] = useState(false)
  const [holding, setHolding] = useState(false)
  useHoverCursor(hovered && look === null && !flying)
  useEffect(() => {
    if (!holding && !(hovered && look === null && !flying)) return
    const cursor = holding ? 'desk-grabbing' : 'desk-grab'
    document.body.classList.add(cursor)
    return () => document.body.classList.remove(cursor)
  }, [flying, holding, hovered, look])

  const land = (spot: PlaneSpot<FocusableId>, plannedIn: DeskLayout) => {
    const next = { spot, layout: plannedIn }
    remembered = next
    setRest(next)
    setFlying(false)
    const work = workOnObject(spot.id)
    stage.shimmer[work.id] = clock.elapsedTime
    setAnnouncement(t('home.desk.plane.landed', { name: t(work.titleKey) }))
  }

  const throwToward = (heading: number) => {
    if (flight.current) return
    const plan = planFlight(resting, heading, layout.planeSpots, layout.planeLoop)
    if (reducedMotion) {
      land(plan.rest, layout)
      return
    }
    flight.current = { plan, start: clock.elapsedTime, layout, touchedDown: false }
    setFlying(true)
    sound.play((synth) => synth.foley('whoosh'))
  }

  const scratch = useMemo(() => ({ raycaster: new Raycaster(), pointer: new Vector2(), from: new Vector3(), to: new Vector3() }), [])
  const onDesk = (clientX: number, clientY: number, out: Vector3) => {
    const rect = gl.domElement.getBoundingClientRect()
    scratch.pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    scratch.raycaster.setFromCamera(scratch.pointer, camera)
    deskPlane.constant = -resting.position[1]
    return scratch.raycaster.ray.intersectPlane(deskPlane, out)
  }

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    // In a close-up a tap goes back to the desk, on click like every other toy, so the
    // camera doesn't move away between the finger going down and coming up.
    if (look || flying) return
    event.stopPropagation()
    const pointerId = event.pointerId
    const start = { x: event.clientX, y: event.clientY }
    setHolding(true)
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      setHolding(false)
      if (next.type === 'pointercancel') return
      // A flick throws it along its direction across the desk. A tap is left to the click
      // handler: on touch screens the click can arrive after the plane has already moved.
      const moved = Math.hypot(next.clientX - start.x, next.clientY - start.y) > 12
      if (moved && onDesk(start.x, start.y, scratch.from) && onDesk(next.clientX, next.clientY, scratch.to)) {
        throwToward(Math.atan2(-(scratch.to.z - scratch.from.z), scratch.to.x - scratch.from.x))
      }
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  /** From the keyboard: each throw heads for the next work in turn. */
  const throwToNext = () => {
    const spots = layout.planeSpots
    const next = spots[(spots.findIndex((spot) => spot.id === resting.id) + 1) % spots.length]
    throwToward(Math.atan2(-(next.position[2] - resting.position[2]), next.position[0] - resting.position[0]))
  }

  useFrame(({ clock: { elapsedTime } }) => {
    const plane = group.current
    if (!plane) return
    const current = flight.current
    if (current) {
      const time = elapsedTime - current.start
      const pose = current.plan.at(Math.min(time, current.plan.duration))
      plane.position.set(...pose.position)
      plane.rotation.set(pose.bank, pose.yaw, pose.pitch, 'YZX')
      if (!current.touchedDown && time >= current.plan.touchdown) {
        current.touchedDown = true
        sound.play((synth) => synth.foley('land'))
      }
      if (time >= current.plan.duration) {
        flight.current = null
        land(current.plan.rest, current.layout)
      }
      return
    }
    plane.position.set(resting.position[0], resting.position[1] + (holding ? 0.012 : 0), resting.position[2])
    plane.rotation.set(holding ? 0.06 : 0, resting.yaw, holding ? 0.05 : 0, 'YZX')
  })

  return (
    <group name={deskObjectName('plane')} ref={group}>
      <mesh
        castShadow
        geometry={geometry}
        onClick={(event) => {
          event.stopPropagation()
          // The end of a flick (or of a drag elsewhere) is not a tap.
          if (event.delta > 12) return
          if (look) onExit()
          // A tap throws it the way its nose points.
          else if (!flying) throwToward(resting.yaw)
        }}
        onPointerDown={onPointerDown}
        onPointerOut={() => setHovered(false)}
        onPointerOver={(event) => {
          event.stopPropagation()
          setHovered(true)
        }}
        receiveShadow
      >
        <DeskMaterial surface="paper" color="#fbf9f4" flatShading roughness={0.82} side={DoubleSide} />
      </mesh>
      {/* Stays enabled in flight (a disabled button would drop the focus); a throw then waits for the landing. */}
      <A11yProxy label={t('home.desk.plane.throw')} onActivate={throwToNext} position={[0, 0.02, 0]} tabbable={look === null && leaving === null} />
      <Html style={{ pointerEvents: 'none' }} wrapperClass="desk-proxy-anchor">
        <span aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </Html>
    </group>
  )
}
