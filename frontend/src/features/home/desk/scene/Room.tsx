import { RoundedBox } from '@react-three/drei'
import type { ThreeEvent } from '@react-three/fiber'
import type { TimeOfDay } from '../../domain/timeOfDay'
import { useDesk } from '../DeskContext'
import { palette } from '../palette'

const skyColor: Record<TimeOfDay, string> = {
  day: '#d4e5ef',
  dusk: '#f2b688',
  night: '#141b2e',
}

type WallPiece = { position: [number, number, number]; size: [number, number, number] }

/**
 * The left wall at x ≈ −0.94 has a two-by-two window between z −0.36…0.2 and
 * y 0.14…0.92, so daylight rakes across the desk with the mullions' shadows.
 */
const WALL_X = -0.94
const leftWall: ReadonlyArray<WallPiece> = [
  { position: [WALL_X, -0.23, 0.485], size: [0.08, 0.74, 1.83] },
  { position: [WALL_X, 1.56, 0.485], size: [0.08, 1.28, 1.83] },
  { position: [WALL_X, 0.53, -0.395], size: [0.08, 0.78, 0.07] },
  { position: [WALL_X, 0.53, 0.8], size: [0.08, 0.78, 1.2] },
]
const mullions: ReadonlyArray<WallPiece> = [
  { position: [WALL_X, 0.53, -0.08], size: [0.05, 0.78, 0.022] },
  { position: [WALL_X, 0.53, -0.08], size: [0.05, 0.022, 0.56] },
]

export function Room() {
  const { look, time, onExit } = useDesk()

  const leaveCloseUp = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (look) onExit()
  }

  return (
    <group onClick={leaveCloseUp}>
      <RoundedBox args={[1.6, 0.045, 0.8]} castShadow position={[0, -0.0225, 0]} radius={0.008} receiveShadow smoothness={3}>
        <meshStandardMaterial color={palette.wood} roughness={0.55} />
      </RoundedBox>
      <mesh position={[0, -0.76, 0.6]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6, 4]} />
        <meshStandardMaterial color={palette.floor} roughness={0.8} />
      </mesh>
      <mesh position={[0.4, 1, -0.43]} receiveShadow>
        <planeGeometry args={[3.2, 2.6]} />
        <meshStandardMaterial color={palette.wall} roughness={0.95} />
      </mesh>
      {leftWall.map((piece) => (
        <mesh castShadow key={piece.position.join()} position={piece.position} receiveShadow>
          <boxGeometry args={piece.size} />
          <meshStandardMaterial color={palette.wall} roughness={0.95} />
        </mesh>
      ))}
      {mullions.map((piece) => (
        <mesh castShadow key={piece.size.join()} position={piece.position} receiveShadow>
          <boxGeometry args={piece.size} />
          <meshStandardMaterial color={palette.windowFrame} roughness={0.7} />
        </mesh>
      ))}
      <mesh castShadow position={[WALL_X + 0.05, 0.13, -0.08]} receiveShadow>
        <boxGeometry args={[0.12, 0.02, 0.6]} />
        <meshStandardMaterial color={palette.windowFrame} roughness={0.7} />
      </mesh>
      <mesh position={[-2.8, 0.8, -0.1]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[6, 4]} />
        <meshBasicMaterial color={skyColor[time]} toneMapped={false} />
      </mesh>
    </group>
  )
}
