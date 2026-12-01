/** Flat things on the desk: the cutting mat and the sheet of spare stickers. */
import { useEffect, useMemo } from 'react'
import { RoundedBox } from '@react-three/drei'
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

/** A backing sheet with two spare stickers and the outline of one already used. */
export function StickerSheet() {
  const texture = useStickerTexture()
  return (
    <group>
      <RoundedBox args={[0.1, 0.0016, 0.14]} castShadow position={[0, 0.0008, 0]} radius={0.0007} receiveShadow smoothness={2}>
        <DeskMaterial surface="paper" color={palette.backing} roughness={0.7} />
      </RoundedBox>
      {[-0.04, 0, 0.04].map((z, index) =>
        index === 0 ? (
          <mesh key={z} position={[0, 0.0018, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[STICKER_SIZE / 2 - 0.0005, STICKER_SIZE / 2, 48]} />
            <DeskMaterial surface="paper" color="#cfc6b6" roughness={0.8} />
          </mesh>
        ) : (
          <mesh key={z} position={[0, 0.0019, z]} rotation={[-Math.PI / 2, 0, index * 0.6]}>
            <planeGeometry args={[STICKER_SIZE, STICKER_SIZE]} />
            <DeskMaterial surface="gloss" alphaTest={0.5} map={texture} roughness={0.4} />
          </mesh>
        ),
      )}
    </group>
  )
}
