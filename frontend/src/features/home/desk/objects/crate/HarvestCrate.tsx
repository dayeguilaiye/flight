import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { RoundedBox } from '@react-three/drei'
import { BoxGeometry, Color, MathUtils, Object3D, type Group, type InstancedMesh } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { workOnObject } from '../../../content/works'
import { DiveTarget } from '../../departure/diveTarget'
import { useDesk } from '../../DeskContext'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { useDeskSound } from '../../sound'
import { Sticker3D } from '../../sticker/Sticker3D'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { CARD, CARD_PAPER, drawPackingSlip } from './cardArt'
import { harvest, starPixels, VOXEL, type CratePiece } from './voxels'

/** The crate, outside: 14 × 10 cm and 6.4 cm tall, of 6 mm boards. */
const WIDTH = 0.14
const DEPTH = 0.1
const HEIGHT = 0.064
const BOARD = 0.006
/** Two slats a side, with a gap you can see the straw through. */
const SLAT = 0.027
const SLAT_CENTERS = [0.003 + SLAT / 2, HEIGHT - SLAT / 2] as const
/** The straw the harvest rests on. */
const STRAW_TOP = 0.05

/** The lid covers the left of the crate, pushed aside a little, and carries the sticker and the packing slip. */
const LID = { width: 0.06, depth: 0.108, thickness: 0.005, x: -0.041, yaw: 0.05 } as const
const LID_TOP = HEIGHT + LID.thickness

/** Walnut, darker than the oak desk it stands on, so the crate and what it carries stand out. */
const wood = { slat: '#94633f', slatDeep: '#805335', post: '#5f3d27', lid: '#96673f', straw: '#cfab60', star: '#f5c62f' } as const

const STAR_PIXEL = 0.0036

/** Each cube is a hair smaller than its cell, so the grid reads as cubes rather than one lump. */
const CUBE = VOXEL * 0.96

type Hop = { height: number; speed: number; resting: boolean }

/** One model as an instanced mesh; the group it sits in is what hops. */
function Produce({ piece, register, onPoke }: { piece: CratePiece; register: (group: Group | null) => void; onPoke: (event: ThreeEvent<MouseEvent>) => void }) {
  const mesh = useRef<InstancedMesh>(null)
  const { voxels, size } = piece.model

  useLayoutEffect(() => {
    const instanced = mesh.current
    if (!instanced) return
    const dummy = new Object3D()
    const color = new Color()
    voxels.forEach((voxel, index) => {
      dummy.position.set((voxel.x - (size[0] - 1) / 2) * VOXEL, (voxel.y + 0.5) * VOXEL, (voxel.z - (size[2] - 1) / 2) * VOXEL)
      dummy.updateMatrix()
      instanced.setMatrixAt(index, dummy.matrix)
      instanced.setColorAt(index, color.set(voxel.color))
    })
    instanced.instanceMatrix.needsUpdate = true
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true
    instanced.computeBoundingSphere()
  }, [size, voxels])

  return (
    <group position={[piece.at[0], STRAW_TOP + (piece.lift ?? 0) * VOXEL, piece.at[1]]} rotation={[0, (piece.turns * Math.PI) / 2, 0]}>
      <group ref={register}>
        <instancedMesh args={[cube, undefined, voxels.length]} castShadow onClick={onPoke} receiveShadow ref={mesh}>
          <DeskMaterial surface="paint" roughness={0.7} />
        </instancedMesh>
      </group>
    </group>
  )
}

/** Shared by every model; it lives as long as the page. */
const cube = new BoxGeometry(CUBE, CUBE, CUBE)

const starCells = starPixels.flatMap((row, rowIndex) =>
  [...row].flatMap((cell, column) => (cell === '#' ? [[(column - 3) * STAR_PIXEL, (3 - rowIndex) * STAR_PIXEL] as const] : [])),
)

/**
 * A small crate of produce made of cubes, the way a pixel farm's harvest looks
 * off the screen. Up close the vegetables hop when tapped. The sticker on its
 * lid opens the Stardew Valley helper, and the camera dives into the packing slip.
 */
export function HarvestCrate() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const focused = look === 'crate' && leaving === null
  const slip = useMemo(drawPackingSlip, [])
  useEffect(() => () => slip.dispose(), [slip])
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && focused)

  const groups = useRef<Array<Group | null>>([])
  const hops = useRef<Hop[]>(harvest.map(() => ({ height: 0, speed: 0, resting: true })))

  const poke = (index: number, strength = 1) => {
    const hop = hops.current[index]
    if (!hop.resting && hop.height > 0.004) return
    hop.speed = (0.42 + 0.06 * (index % 3)) * strength
    hop.resting = false
  }
  const pokeAll = () => {
    harvest.forEach((_, index) => poke(index, 0.8 + 0.1 * (index % 3)))
    sound.play((synth) => synth.foley('land'))
  }

  useFrame((_, delta) => {
    const step = Math.min(delta, 1 / 30)
    hops.current.forEach((hop, index) => {
      const group = groups.current[index]
      if (!group || hop.resting) return
      if (reducedMotion) {
        hop.resting = true
        return
      }
      hop.speed -= 5.2 * step
      hop.height += hop.speed * step
      if (hop.height <= 0) {
        // It lands and bounces once or twice, each time lower.
        hop.height = 0
        hop.speed = hop.speed < -0.16 ? -hop.speed * 0.38 : 0
        hop.resting = hop.speed === 0
      }
      group.position.y = hop.height
      // A cube that leaves the pile tips a little in the air.
      group.rotation.z = MathUtils.clamp(hop.height * 9, 0, 0.22) * (index % 2 === 0 ? 1 : -1)
    })
  })

  return (
    <group onPointerOut={() => setHovered(false)} onPointerOver={() => setHovered(true)}>
      {/* The bottom, then two slats on each side. */}
      <mesh position={[0, 0.002, 0]} receiveShadow>
        <boxGeometry args={[WIDTH - 0.004, 0.004, DEPTH - 0.004]} />
        <DeskMaterial surface="wood" color={wood.slatDeep} roughness={0.8} />
      </mesh>
      {SLAT_CENTERS.map((y, row) =>
        [-1, 1].map((side) => (
          <group key={`${row}:${side}`}>
            <RoundedBox args={[WIDTH, SLAT, BOARD]} castShadow position={[0, y, (side * (DEPTH - BOARD)) / 2]} radius={0.0012} receiveShadow smoothness={2}>
              <DeskMaterial surface="wood" color={row === 0 ? wood.slatDeep : wood.slat} roughness={0.74} />
            </RoundedBox>
            <RoundedBox args={[BOARD, SLAT, DEPTH - 2 * BOARD]} castShadow position={[(side * (WIDTH - BOARD)) / 2, y, 0]} radius={0.0012} receiveShadow smoothness={2}>
              <DeskMaterial surface="wood" color={row === 0 ? wood.slat : wood.slatDeep} roughness={0.74} />
            </RoundedBox>
          </group>
        )),
      )}
      {/* Corner posts hold the slats together, inside. */}
      {[-1, 1].map((x) =>
        [-1, 1].map((z) => (
          <mesh castShadow key={`${x}:${z}`} position={[x * (WIDTH / 2 - BOARD - 0.004), HEIGHT / 2, z * (DEPTH / 2 - BOARD - 0.004)]}>
            <boxGeometry args={[0.008, HEIGHT - 0.002, 0.008]} />
            <DeskMaterial surface="wood" color={wood.post} roughness={0.8} />
          </mesh>
        )),
      )}
      <mesh position={[0, STRAW_TOP / 2 + 0.002, 0]} receiveShadow>
        <boxGeometry args={[WIDTH - 2 * BOARD, STRAW_TOP - 0.004, DEPTH - 2 * BOARD]} />
        <DeskMaterial surface="foam" color={wood.straw} roughness={1} />
      </mesh>

      {harvest.map((piece, index) => (
        <Produce
          key={piece.key}
          onPoke={(event) => {
            // On the desk a tap anywhere on the crate looks closer; only up close does it reach the vegetables.
            if (!focused) return
            event.stopPropagation()
            if (!isTap(event)) return
            poke(index)
            sound.play((synth) => synth.foley('land'))
          }}
          piece={piece}
          register={(group) => {
            groups.current[index] = group
          }}
        />
      ))}

      {/* The quality star, in pixels, on the front. */}
      <group position={[0.036, HEIGHT / 2 + 0.001, DEPTH / 2 + 0.0008]}>
        {starCells.map(([x, y]) => (
          <mesh key={`${x}:${y}`} position={[x, y, 0]}>
            <boxGeometry args={[STAR_PIXEL, STAR_PIXEL, 0.0018]} />
            <DeskMaterial surface="gloss" color={wood.star} metalness={0.25} roughness={0.36} />
          </mesh>
        ))}
      </group>

      {/* The lid: two planks, slid aside to show the harvest. */}
      <group position={[LID.x, HEIGHT, 0]} rotation={[0, LID.yaw, 0]}>
        {[-1, 1].map((side) => (
          <RoundedBox
            args={[LID.width / 2 - 0.0008, LID.thickness, LID.depth]}
            castShadow
            key={side}
            position={[(side * LID.width) / 4, LID.thickness / 2, 0]}
            radius={0.0012}
            receiveShadow
            smoothness={2}
          >
            <DeskMaterial surface="wood" color={side < 0 ? wood.lid : wood.slat} roughness={0.7} />
          </RoundedBox>
        ))}
        <group position={[-0.003, LID.thickness + 0.0003, -0.028]} rotation={[0, -0.14, 0]}>
          <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[CARD.width, CARD.height]} />
            <DeskMaterial surface="paper" color={CARD_PAPER} map={slip} polygonOffset polygonOffsetFactor={-1} roughness={0.9} />
          </mesh>
          <DiveTarget position={[0, 0.0002, 0]} size={[CARD.width, CARD.height]} work={workOnObject('crate').id} />
        </group>
      </group>
      <Sticker3D position={[LID.x + 0.004, LID_TOP + 0.0004, 0.027]} spin={0.22} work={workOnObject('crate')} />
      <A11yProxy label={t('home.desk.crate.shake')} onActivate={pokeAll} position={[0.03, 0.09, 0]} tabbable={focused} />
    </group>
  )
}
