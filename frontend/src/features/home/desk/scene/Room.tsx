import type { ThreeEvent } from '@react-three/fiber'
import { useDesk } from '../DeskContext'
import { palette } from '../palette'
import { WALL_THICKNESS, WALL_Z, WINDOW } from './roomLayout'
import { DeskTop } from './DeskTop'
import { deskObjectName, isTap } from '../objects/interaction'
import { useRaiseDust } from './Dust'
import { Foliage } from './window/Foliage'
import { Window } from './window/Window'
import { DeskMaterial } from '../materials/DeskMaterial'

type WallPiece = { position: [number, number, number]; size: [number, number, number] }

const WALL_CENTER_Z = WALL_Z - WALL_THICKNESS / 2
const WALL_LEFT = -3
const WALL_RIGHT = 3
const WALL_BOTTOM = -0.76
const WALL_TOP = 2.4

function piece(left: number, right: number, bottom: number, top: number): WallPiece {
  return {
    position: [(left + right) / 2, (bottom + top) / 2, WALL_CENTER_Z],
    size: [right - left, top - bottom, WALL_THICKNESS],
  }
}

/** The back wall around the window opening. It casts shadows, so daylight only reaches the desk through the window. */
const backWall: ReadonlyArray<WallPiece> = [
  piece(WALL_LEFT, WALL_RIGHT, WALL_BOTTOM, WINDOW.bottom),
  piece(WALL_LEFT, WALL_RIGHT, WINDOW.top, WALL_TOP),
  piece(WALL_LEFT, WINDOW.left, WINDOW.bottom, WINDOW.top),
  piece(WINDOW.right, WALL_RIGHT, WINDOW.bottom, WINDOW.top),
]

export function Room() {
  const { look, quality, onExit } = useDesk()
  const raiseDust = useRaiseDust()

  // Tapping the bare desk raises a little dust; in a close-up it goes back to the desk.
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    if (!isTap(event)) return
    if (look) onExit()
    else if (Math.abs(event.point.y) < 0.002) raiseDust(event.point)
  }

  return (
    <group name={deskObjectName('room')} onClick={onClick}>
      <DeskTop />
      <mesh position={[0, -0.76, 0.6]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[6, 4]} />
        <DeskMaterial surface="wood" color={palette.floor} roughness={0.8} />
      </mesh>
      {backWall.map((wall) => (
        <mesh castShadow key={wall.position.join()} position={wall.position} receiveShadow>
          <boxGeometry args={wall.size} />
          <DeskMaterial surface="plaster" color={palette.wall} roughness={0.95} />
        </mesh>
      ))}
      <Window />
      {/* The low tier's shadow map is too coarse for leaves. */}
      {quality === 'low' ? null : <Foliage />}
    </group>
  )
}
