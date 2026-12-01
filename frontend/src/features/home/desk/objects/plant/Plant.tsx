import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { BufferAttribute, Color, InstancedMesh, LatheGeometry, MathUtils, Object3D, SphereGeometry, Vector2 } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { countVisit, leavesForVisits, MAX_LEAVES } from './growth'
import { DeskMaterial } from '../../materials/DeskMaterial'

const POT_TOP = 0.078
const SOIL = POT_TOP - 0.006
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

function createPotGeometry() {
  // A flared pot with a rolled rim, open at the top down to the soil.
  const profile = [
    [0, 0.002],
    [0.04, 0],
    [0.043, 0.004],
    [0.05, POT_TOP - 0.016],
    [0.0505, POT_TOP - 0.016],
    [0.057, POT_TOP - 0.014],
    [0.058, POT_TOP],
    [0.0525, POT_TOP],
    [0.051, SOIL],
  ].map(([x, y]) => new Vector2(x, y))
  return new LatheGeometry(profile, 56)
}

/** One fleshy echeveria leaf along +y from its base: plump, spooned, with a pointed, blushing tip. */
function createLeafGeometry() {
  const geometry = new SphereGeometry(1, 18, 14)
  const position = geometry.getAttribute('position')
  const colors = new Float32Array(position.count * 3)
  const base = new Color('#9db69a')
  const middle = new Color('#88a586')
  const tip = new Color('#c98572')
  const color = new Color()
  for (let index = 0; index < position.count; index += 1) {
    const x = position.getX(index)
    let y = position.getY(index)
    const z = position.getZ(index)
    // Map the sphere to 0…1 along the leaf, narrower at the base and drawn to a point at the tip.
    const along = (y + 1) / 2
    const width = Math.sin(Math.PI * Math.pow(along, 0.75)) * (along > 0.82 ? 1 - (along - 0.82) * 2.8 : 1)
    y = along
    // Thick at the base, thin toward the tip; the upper face is cupped.
    const thickness = 0.34 * (1 - along * 0.55)
    const cup = 0.12 * x * x * width
    position.setXYZ(index, x * 0.5 * width, y, z * thickness * width - cup)
    color.copy(base).lerp(middle, Math.min(1, along * 1.4))
    if (along > 0.72) color.lerp(tip, (along - 0.72) / 0.28)
    colors.set([color.r, color.g, color.b], index * 3)
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

type Leaf = { angle: number; tilt: number; length: number; width: number; lift: number }

/** Outer leaves are the oldest: long and nearly flat. The newest stand up small in the middle. */
function rosette(count: number): Leaf[] {
  return Array.from({ length: count }, (_, index) => {
    const age = count === 1 ? 1 : index / (count - 1)
    return {
      angle: index * GOLDEN_ANGLE,
      tilt: MathUtils.lerp(1.25, 0.2, age),
      length: MathUtils.lerp(0.072, 0.022, Math.pow(age, 0.8)),
      width: MathUtils.lerp(0.038, 0.016, age),
      lift: MathUtils.lerp(0.003, 0.016, age),
    }
  })
}

/** A succulent that grows one leaf per visit; tap it and it shakes. */
export function Plant() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const pot = useMemo(createPotGeometry, [])
  const leafGeometry = useMemo(createLeafGeometry, [])
  useEffect(
    () => () => {
      pot.dispose()
      leafGeometry.dispose()
    },
    [leafGeometry, pot],
  )
  const [visit] = useState(countVisit)
  const leaves = useMemo(() => rosette(leavesForVisits(visit.visits)), [visit.visits])
  const mesh = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  const shake = useRef({ value: 0, velocity: 0 })
  const grown = useRef(visit.isNew && !reducedMotion ? 0 : 1)
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)

  const wiggle = () => {
    shake.current.velocity += 9
    sound.play((synth) => synth.foley('rustle'))
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (look) return
    event.stopPropagation()
    if (isTap(event)) wiggle()
  }

  useFrame(({ clock }, delta) => {
    const instanced = mesh.current
    if (!instanced) return
    // An underdamped spring: the rosette sways and settles.
    const spring = shake.current
    const step = Math.min(delta, 1 / 30)
    spring.velocity += (-90 * spring.value - 5 * spring.velocity) * step
    spring.value += spring.velocity * step
    // This visit's leaf unfurls once the desk is up.
    if (clock.elapsedTime > 1.5) grown.current = Math.min(1, grown.current + delta / 2.5)
    const growth = MathUtils.smoothstep(grown.current, 0, 1)

    leaves.forEach((leaf, index) => {
      const isNewest = index === leaves.length - 1
      const size = isNewest ? growth : 1
      const sway = reducedMotion ? 0 : spring.value * 0.09 * Math.sin(index * 1.7 + clock.elapsedTime * 14)
      dummy.position.set(0, SOIL + leaf.lift, 0)
      // Tip outward about the leaf's width axis, keeping the width level, then turn it into place.
      dummy.rotation.set((leaf.tilt + sway) * (isNewest ? 0.6 + 0.4 * growth : 1), leaf.angle + sway * 0.5, 0, 'YXZ')
      dummy.scale.set(leaf.width * size, leaf.length * size, leaf.width * size)
      dummy.updateMatrix()
      instanced.setMatrixAt(index, dummy.matrix)
    })
    instanced.instanceMatrix.needsUpdate = true
  })

  return (
    <group
      onClick={onClick}
      onPointerOut={() => setHovered(false)}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
    >
      <mesh position={[0, 0.0025, 0]} receiveShadow>
        <cylinderGeometry args={[0.058, 0.055, 0.005, 48]} />
        <DeskMaterial surface="terracotta" color={palette.terracottaDeep} roughness={0.8} />
      </mesh>
      <mesh castShadow geometry={pot} position={[0, 0.005, 0]} receiveShadow>
        <DeskMaterial surface="terracotta" color={palette.terracotta} roughness={0.86} side={2} />
      </mesh>
      <mesh position={[0, SOIL + 0.005, 0]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.0515, 40]} />
        <DeskMaterial surface="terracotta" color={palette.soil} roughness={1} />
      </mesh>
      {PEBBLES.map(([x, z, size], index) => (
        <mesh key={index} position={[x, SOIL + 0.006, z]} scale={[size, size * 0.6, size]}>
          <sphereGeometry args={[1, 8, 6]} />
          <DeskMaterial surface="glaze" color={index % 3 === 0 ? '#cfc4b2' : '#a99c88'} roughness={0.9} />
        </mesh>
      ))}
      <group position={[0, 0.005, 0]}>
        <instancedMesh args={[leafGeometry, undefined, MAX_LEAVES]} castShadow count={leaves.length} receiveShadow ref={mesh}>
          <DeskMaterial surface="gloss" roughness={0.48} vertexColors />
        </instancedMesh>
      </group>
      <A11yProxy label={t('home.desk.plant', { count: leaves.length })} onActivate={wiggle} position={[0, 0.1, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}

/** A few pebbles on the soil, as in the concept. */
const PEBBLES: ReadonlyArray<[number, number, number]> = [
  [0.034, 0.012, 0.0045],
  [-0.03, 0.025, 0.004],
  [0.012, -0.038, 0.0038],
  [-0.036, -0.016, 0.0042],
  [0.024, 0.032, 0.0035],
  [-0.008, 0.041, 0.0036],
  [0.041, -0.02, 0.0034],
]
