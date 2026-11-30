/**
 * Phase-1 stand-ins for every desk object, built to real-world proportions so
 * layouts, camera shots and stickers can be tuned before the final models land.
 */
import { useEffect, useMemo } from 'react'
import { RoundedBox } from '@react-three/drei'
import { BufferAttribute, BufferGeometry, DoubleSide, Object3D, Quaternion, Vector3 } from 'three'
import type { Vec3 } from '../../domain/framing'
import { MAT_THICKNESS } from '../../domain/layout'
import { useDesk } from '../DeskContext'
import { palette } from '../palette'
import { STICKER_SIZE, useStickerTexture } from '../sticker/Sticker3D'
import { createCuttingMatTexture } from '../textures'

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
      <meshStandardMaterial attach="material-0" color={palette.matEdge} roughness={0.9} />
      <meshStandardMaterial attach="material-1" color={palette.matEdge} roughness={0.9} />
      <meshStandardMaterial attach="material-2" map={texture} roughness={0.86} />
      <meshStandardMaterial attach="material-3" color={palette.matEdge} roughness={0.9} />
      <meshStandardMaterial attach="material-4" color={palette.matEdge} roughness={0.9} />
      <meshStandardMaterial attach="material-5" color={palette.matEdge} roughness={0.9} />
    </mesh>
  )
}

function Segment({ from, to, radius }: { from: Vec3; to: Vec3; radius: number }) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new Vector3(...from)
    const end = new Vector3(...to)
    const direction = end.clone().sub(start)
    return {
      position: start.clone().add(end).multiplyScalar(0.5),
      quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction.clone().normalize()),
      length: direction.length(),
    }
  }, [from, to])
  return (
    <mesh castShadow position={position} quaternion={quaternion}>
      <cylinderGeometry args={[radius, radius, length, 16]} />
      <meshStandardMaterial color={palette.charcoal} roughness={0.42} metalness={0.2} />
    </mesh>
  )
}

const LAMP_SHOULDER: Vec3 = [0, 0.03, 0]
const LAMP_ELBOW: Vec3 = [-0.045, 0.29, 0]
const LAMP_WRIST: Vec3 = [0.2, 0.34, 0]
const LAMP_HEAD: Vec3 = [0.235, 0.305, 0]

/** An articulated desk lamp reaching along its local +x. At night it is the room's light. */
export function Lamp() {
  const { time } = useDesk()
  const on = time === 'night'
  const target = useMemo(() => {
    const object = new Object3D()
    object.position.set(0.36, 0, 0.02)
    return object
  }, [])

  return (
    <group>
      <mesh castShadow position={[0, 0.011, 0]} receiveShadow>
        <cylinderGeometry args={[0.066, 0.072, 0.022, 48]} />
        <meshStandardMaterial color={palette.charcoal} roughness={0.4} metalness={0.25} />
      </mesh>
      <Segment from={LAMP_SHOULDER} radius={0.0075} to={LAMP_ELBOW} />
      <Segment from={LAMP_ELBOW} radius={0.0068} to={LAMP_WRIST} />
      {[LAMP_SHOULDER, LAMP_ELBOW, LAMP_WRIST].map((joint) => (
        <mesh castShadow key={joint.join()} position={joint}>
          <sphereGeometry args={[0.012, 20, 16]} />
          <meshStandardMaterial color={palette.terracotta} roughness={0.5} />
        </mesh>
      ))}
      {/* The shade casts no sun shadow: from the window it would land right on the open notebook. */}
      <group position={LAMP_HEAD} rotation={[0, 0, 0.42]}>
        <mesh>
          <cylinderGeometry args={[0.028, 0.068, 0.085, 40, 1, true]} />
          <meshStandardMaterial color={palette.charcoal} roughness={0.38} metalness={0.25} side={DoubleSide} />
        </mesh>
        <mesh position={[0, -0.012, 0]}>
          <sphereGeometry args={[0.018, 20, 16]} />
          <meshStandardMaterial color="#fff4dc" emissive="#ffd9a6" emissiveIntensity={on ? 7 : 0} toneMapped={!on} />
        </mesh>
      </group>
      <primitive object={target} />
      {on ? (
        <spotLight
          angle={0.78}
          castShadow
          color="#ffd6a0"
          decay={2}
          distance={2.4}
          intensity={0.75}
          penumbra={0.9}
          position={[LAMP_HEAD[0] + 0.01, LAMP_HEAD[1] - 0.03, LAMP_HEAD[2]]}
          shadow-bias={-0.0004}
          shadow-mapSize={[1024, 1024]}
          target={target}
        />
      ) : null}
    </group>
  )
}

export function Mug() {
  return (
    <group>
      <mesh position={[0, 0.003, 0]} receiveShadow>
        <cylinderGeometry args={[0.055, 0.055, 0.006, 48]} />
        <meshStandardMaterial color={palette.terracotta} roughness={0.75} />
      </mesh>
      <mesh castShadow position={[0, 0.052, 0]} receiveShadow>
        <cylinderGeometry args={[0.041, 0.038, 0.092, 48]} />
        <meshStandardMaterial color={palette.cream} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.088, 0]}>
        <cylinderGeometry args={[0.0365, 0.0365, 0.002, 40]} />
        <meshStandardMaterial color={palette.coffee} roughness={0.15} />
      </mesh>
      <mesh castShadow position={[0.043, 0.055, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <torusGeometry args={[0.022, 0.0065, 16, 32, Math.PI]} />
        <meshStandardMaterial color={palette.cream} roughness={0.35} />
      </mesh>
    </group>
  )
}

const LEAF_RINGS = [
  { count: 9, tilt: 1.15, length: 0.034, radius: 0.026 },
  { count: 7, tilt: 0.8, length: 0.03, radius: 0.017 },
  { count: 5, tilt: 0.45, length: 0.024, radius: 0.008 },
]

export function Plant() {
  return (
    <group>
      <mesh castShadow position={[0, 0.039, 0]} receiveShadow>
        <cylinderGeometry args={[0.055, 0.043, 0.078, 48]} />
        <meshStandardMaterial color={palette.terracotta} roughness={0.85} />
      </mesh>
      <mesh castShadow position={[0, 0.073, 0]}>
        <cylinderGeometry args={[0.059, 0.059, 0.014, 48]} />
        <meshStandardMaterial color={palette.terracotta} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.079, 0]}>
        <cylinderGeometry args={[0.051, 0.051, 0.003, 40]} />
        <meshStandardMaterial color={palette.soil} roughness={1} />
      </mesh>
      {LEAF_RINGS.flatMap((ring, ringIndex) =>
        Array.from({ length: ring.count }, (_, index) => {
          const angle = (index / ring.count) * Math.PI * 2 + ringIndex * 0.4
          return (
            <group key={`${ringIndex}-${index}`} position={[0, 0.082, 0]} rotation={[0, angle, 0]}>
              <mesh castShadow position={[ring.radius, ring.length * 0.45, 0]} rotation={[0, 0, -ring.tilt]} scale={[0.011, ring.length, 0.016]}>
                <sphereGeometry args={[1, 16, 12]} />
                <meshStandardMaterial color={ringIndex === 0 ? palette.leafDeep : palette.leaf} roughness={0.6} />
              </mesh>
            </group>
          )
        }),
      )}
    </group>
  )
}

export function DeskCalendar() {
  return (
    <group>
      {([1, -1] as const).map((side) => (
        <mesh castShadow key={side} position={[0, 0.045, side * 0.016]} receiveShadow rotation={[side * -0.36, 0, 0]}>
          <boxGeometry args={[0.13, 0.096, 0.0025]} />
          <meshStandardMaterial color={side === 1 ? palette.backing : '#c9cdb8'} roughness={0.9} />
        </mesh>
      ))}
      {Array.from({ length: 6 }, (_, index) => (
        <mesh key={index} position={[-0.045 + index * 0.018, 0.092, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.0055, 0.0011, 8, 20]} />
          <meshStandardMaterial color={palette.charcoal} metalness={0.4} roughness={0.4} />
        </mesh>
      ))}
    </group>
  )
}

function createPaperPlaneGeometry(): BufferGeometry {
  // Nose at +x. Two wings rise slightly from the ridge; the keel touches the desk.
  const nose = [0.1, 0.016, 0]
  const ridge = [-0.1, 0.018, 0]
  const leftTip = [-0.1, 0.026, -0.056]
  const rightTip = [-0.1, 0.026, 0.056]
  const keel = [-0.092, 0.002, 0]
  const vertices = new Float32Array([...nose, ...leftTip, ...ridge, ...nose, ...ridge, ...rightTip, ...nose, ...ridge, ...keel])
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(vertices, 3))
  geometry.computeVertexNormals()
  return geometry
}

export function PaperPlane() {
  const geometry = useDisposable(createPaperPlaneGeometry)
  return (
    <mesh castShadow geometry={geometry} receiveShadow scale={0.78}>
      <meshStandardMaterial color="#fbf9f4" roughness={0.85} side={DoubleSide} />
    </mesh>
  )
}

export function Headphones() {
  return (
    <group>
      <mesh castShadow position={[0, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.078, 0.0075, 12, 48, Math.PI]} />
        <meshStandardMaterial color={palette.cream} roughness={0.5} />
      </mesh>
      {[-0.078, 0.078].map((x) => (
        <group key={x} position={[x, 0, 0.004]}>
          <mesh castShadow position={[0, 0.014, 0]} receiveShadow>
            <cylinderGeometry args={[0.034, 0.034, 0.028, 40]} />
            <meshStandardMaterial color={palette.cream} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.0285, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.024, 0.008, 16, 40]} />
            <meshStandardMaterial color={palette.charcoal} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.0142, 0]}>
            <cylinderGeometry args={[0.0345, 0.0345, 0.004, 40]} />
            <meshStandardMaterial color={palette.terracotta} roughness={0.5} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

export function StickyNote() {
  return (
    <group>
      <mesh castShadow position={[0, 0.003, 0]} receiveShadow>
        <boxGeometry args={[0.076, 0.006, 0.076]} />
        <meshStandardMaterial color={palette.note} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.0062, 0]} receiveShadow rotation={[-Math.PI / 2, 0, 0.05]}>
        <planeGeometry args={[0.076, 0.076]} />
        <meshStandardMaterial color="#f5e49b" roughness={0.9} />
      </mesh>
    </group>
  )
}

/** A backing sheet with two spare stickers and the outline of one already used. */
export function StickerSheet() {
  const texture = useStickerTexture()
  return (
    <group>
      <RoundedBox args={[0.1, 0.0016, 0.14]} castShadow position={[0, 0.0008, 0]} radius={0.0007} receiveShadow smoothness={2}>
        <meshStandardMaterial color={palette.backing} roughness={0.7} />
      </RoundedBox>
      {[-0.04, 0, 0.04].map((z, index) =>
        index === 0 ? (
          <mesh key={z} position={[0, 0.0018, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[STICKER_SIZE / 2 - 0.0005, STICKER_SIZE / 2, 48]} />
            <meshStandardMaterial color="#cfc6b6" roughness={0.8} />
          </mesh>
        ) : (
          <mesh key={z} position={[0, 0.0019, z]} rotation={[-Math.PI / 2, 0, index * 0.6]}>
            <planeGeometry args={[STICKER_SIZE, STICKER_SIZE]} />
            <meshStandardMaterial alphaTest={0.5} map={texture} roughness={0.4} />
          </mesh>
        ),
      )}
    </group>
  )
}
