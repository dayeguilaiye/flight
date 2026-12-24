import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { DoubleSide, MathUtils, Matrix4, MeshBasicMaterial, Quaternion, Vector3, type DirectionalLight, type Group } from 'three'
import { layouts, type LayoutId } from '../../../domain/layout'
import { useDesk, useDeskLayout } from '../../DeskContext'
import { useDeskStage } from '../../stage'
import { SUN_NAME } from '../Lighting'
import { WALL_Z } from '../roomLayout'
import { createSprayGeometry } from './sprayGeometry'

/**
 * Only the sun's shadow camera sees this layer. The leaves are never drawn in the
 * picture, in the room probe, in the lamp's shadows or in the depth the effects
 * read, and pointer events pass them by.
 */
const SUN_ONLY_LAYER = 2

type Branch = {
  /** Where the light that the branch's base blocks crosses the wall, in world x: the same part of the window at any time of day. */
  through: number
  /** Where its shadow falls: how high (the desk or the sill), and how far from the wall, in world y and z. */
  shadow: readonly [y: number, z: number]
  /** How far toward the sun the branch hangs from there: more is softer. Always outside the window. */
  distance: number
  /** Which way its shadow points, seen from above: 0 is right, positive turns away from the viewer (degrees). */
  heading: number
  sprays: ReadonlyArray<{ along: number; turn: number; scale: number; shape: 0 | 1 }>
}

const BRANCHES: Record<LayoutId, ReadonlyArray<Branch>> = {
  landscape: [
    // Over the lamp's base and along the back of the mat, behind the notebook.
    {
      through: -0.99,
      shadow: [0, -0.27],
      distance: 0.82,
      heading: 0,
      sprays: [
        { along: 0, turn: 12, scale: 0.95, shape: 0 },
        { along: 0.1, turn: -24, scale: 0.95, shape: 1 },
        { along: 0.34, turn: 12, scale: 1, shape: 0 },
        { along: 0.36, turn: -12, scale: 0.8, shape: 1 },
      ],
    },
    // The bare wood in front of the lamp and the mat's left edge.
    {
      through: -1.12,
      shadow: [0, -0.06],
      distance: 1.02,
      heading: -2,
      sprays: [
        { along: 0, turn: 18, scale: 1, shape: 1 },
        { along: 0.08, turn: -16, scale: 0.9, shape: 0 },
      ],
    },
    // Along the sill.
    {
      through: -0.95,
      shadow: [0.1, -0.46],
      distance: 0.62,
      heading: -2,
      sprays: [
        { along: 0.05, turn: 6, scale: 0.9, shape: 1 },
        { along: 0.36, turn: -4, scale: 0.95, shape: 0 },
      ],
    },
    // A few stray leaves in the open part of the mat.
    { through: -0.11, shadow: [0, -0.27], distance: 0.9, heading: -8, sprays: [{ along: 0, turn: 0, scale: 0.75, shape: 1 }] },
  ],
  portrait: [
    // Along the sill, the bright band at the top of a phone's screen.
    {
      through: -0.34,
      shadow: [0.1, -0.46],
      distance: 0.62,
      heading: -2,
      sprays: [
        { along: 0, turn: 6, scale: 0.85, shape: 1 },
        { along: 0.26, turn: -4, scale: 0.85, shape: 0 },
      ],
    },
    // Below the notebook, over the mug and the open mat.
    {
      through: -0.68,
      shadow: [0, 0.03],
      distance: 1.05,
      heading: -4,
      sprays: [
        { along: 0, turn: -2, scale: 0.9, shape: 0 },
        { along: 0.1, turn: -20, scale: 0.9, shape: 1 },
      ],
    },
    // A few leaves between the crate and the console.
    { through: -0.06, shadow: [0, -0.27], distance: 0.85, heading: -4, sprays: [{ along: 0, turn: 0, scale: 0.75, shape: 1 }] },
  ],
}

/** The sine of the day sun's elevation, for which the branches are laid out. */
const FULL_HEIGHT_SUN = 0.64

/** Seconds per sway of the branches; the twigs move a little faster. */
const SWAY = { branch: 6.4, spray: 4.3 }

/** 0 in still air, rising to 1 when a gust passes, a few times a minute and never quite on a beat. */
function gustAt(time: number) {
  const swell = Math.sin(time * 0.31) * 0.5 + Math.sin(time * 0.173 + 1.7) * 0.5
  return MathUtils.smoothstep(swell, 0.45, 0.95)
}

/**
 * A tree outside the window, of which only the shadow is seen: sunlight reaches the
 * desk through leaves that sway. The branches ride with the sun, on the lines from
 * the desk toward it, so their shadows stay in the patch of sun while the time of day changes.
 */
export function Foliage() {
  const { reducedMotion } = useDesk()
  const layout = useDeskLayout()
  const stage = useDeskStage()
  const scene = useThree((state) => state.scene)
  const branches = BRANCHES[layout === layouts.portrait ? 'portrait' : 'landscape']
  const geometries = useMemo(
    () => [
      createSprayGeometry({ seed: 11, length: 0.44, leaves: 11, leafLength: [0.085, 0.12] }),
      createSprayGeometry({ seed: 47, length: 0.34, leaves: 8, leafLength: [0.08, 0.11] }),
    ],
    [],
  )
  // The shadow pass draws with its own depth material and takes only the sides from this one.
  const material = useMemo(() => new MeshBasicMaterial({ side: DoubleSide }), [])
  useEffect(
    () => () => {
      for (const geometry of geometries) geometry.dispose()
      material.dispose()
    },
    [geometries, material],
  )

  const sun = useRef<DirectionalLight | null>(null)
  const groups = useRef<Array<Group | null>>([])
  const frame = useMemo(() => ({ right: new Vector3(), back: new Vector3(), basis: new Matrix4(), facing: new Quaternion() }), [])

  useFrame(({ clock }) => {
    // The light is remounted when the shadow map changes size.
    if (!sun.current?.parent) sun.current = (scene.getObjectByName(SUN_NAME) as DirectionalLight | undefined) ?? null
    sun.current?.shadow.camera.layers.enable(SUN_ONLY_LAYER)

    // Facing the sun: local x moves a shadow to the right on the desk, local y away from the viewer.
    const { direction } = stage.sun
    frame.right.set(-direction.z, 0, direction.x).normalize()
    frame.back.crossVectors(direction, frame.right)
    frame.facing.setFromRotationMatrix(frame.basis.makeBasis(frame.right, frame.back, direction))

    // A low sun stretches shadows along the desk; hanging flatter, the leaves still read as leaves.
    const squash = Math.min(1, Math.sqrt(direction.y / FULL_HEIGHT_SUN))

    const time = reducedMotion ? 0 : clock.elapsedTime
    for (let index = 0; index < branches.length; index += 1) {
      const group = groups.current[index]
      if (!group) continue
      const { through, shadow, distance, heading } = branches[index]
      const [y, z] = shadow
      group.position.set(through + (direction.x / direction.z) * (z - WALL_Z), y, z).addScaledVector(direction, distance)
      group.quaternion.copy(frame.facing)
      group.scale.y = squash
      // A gust reaches one branch after another, pushes it over and shakes it.
      const gust = gustAt(time - index * 0.5)
      const phase = (time * Math.PI * 2) / SWAY.branch + index * 2.1
      const sway = 0.026 * Math.sin(phase) + 0.012 * Math.sin(phase * 1.73 + 1) + gust * (0.05 + 0.02 * Math.sin(time * 2.6 + index))
      group.children[0].rotation.set(0, 0, MathUtils.degToRad(heading) + sway)
      const sprays = group.children[0].children
      for (let twig = 0; twig < sprays.length; twig += 1) {
        const flutter = (time * Math.PI * 2) / (SWAY.spray + 0.7 * twig) + index * 1.3 + twig * 2.4
        const turn = MathUtils.degToRad(branches[index].sprays[twig].turn)
        // Around its own stem too: the leaves open and close to the sun.
        sprays[twig].rotation.set((0.14 + 0.16 * gust) * Math.sin(flutter * 0.83), 0.08 * Math.sin(flutter * 0.61 + 2), turn + (0.03 + 0.03 * gust) * Math.sin(flutter))
      }
    }
  })

  return branches.map((branch, index) => (
    <group
      key={branch.through}
      ref={(group) => {
        groups.current[index] = group
      }}
    >
      <group>
        {branch.sprays.map((spray) => (
          <mesh
            castShadow
            geometry={geometries[spray.shape]}
            key={spray.along}
            layers={SUN_ONLY_LAYER}
            material={material}
            position={[spray.along, 0, 0]}
            scale={spray.scale}
          />
        ))}
      </group>
    </group>
  ))
}
