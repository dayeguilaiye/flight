import { useEffect, useLayoutEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { RoundedBox, useTexture } from '@react-three/drei'
import { SRGBColorSpace } from 'three'
import { createWoodMaps, drawWoodMaps } from '../materials/woodMaps'
import woodUrl from './desk-wood.jpg'
import { DeskMaterial } from '../materials/DeskMaterial'

const WIDTH = 1.6
const DEPTH = 0.8
const THICKNESS = 0.045
const EDGE = 0.008
/** The oak's average tone, for the edges the scan does not cover. */
const EDGE_COLOR = '#d3a067'

/** The desk: four glued oak planks, 1.6 × 0.8 m, its surface at y = 0. */
export function DeskTop() {
  const gl = useThree((state) => state.gl)
  const wood = useTexture(woodUrl, (texture) => {
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 16
  })
  // Relief and sheen from the scan itself: the highlights follow the grain you see.
  const maps = useMemo(() => {
    const { width, height } = wood.image as { width: number; height: number }
    return createWoodMaps(width, height)
  }, [wood])
  useLayoutEffect(() => drawWoodMaps(gl, wood, maps), [gl, wood, maps])
  useEffect(() => () => maps.dispose(), [maps])

  return (
    <group>
      <RoundedBox args={[WIDTH, THICKNESS, DEPTH]} castShadow position={[0, -THICKNESS / 2, 0]} radius={EDGE} receiveShadow smoothness={3}>
        <DeskMaterial surface="wood" color={EDGE_COLOR} roughness={0.6} />
      </RoundedBox>
      {/* The scanned top lies a hair above the box, inside its rounded edge. */}
      <mesh position={[0, 0.0002, 0]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[WIDTH - EDGE, DEPTH - EDGE]} />
        <meshStandardMaterial
          color="#f6efe6"
          map={wood}
          normalMap={maps.normal.texture}
          normalScale={[0.7, 0.7]}
          polygonOffset
          polygonOffsetFactor={-1}
          roughness={1}
          roughnessMap={maps.roughness.texture}
        />
      </mesh>
    </group>
  )
}
