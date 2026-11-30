import { RoundedBox, useTexture } from '@react-three/drei'
import { SRGBColorSpace } from 'three'
import woodUrl from './desk-wood.jpg'

const WIDTH = 1.6
const DEPTH = 0.8
const THICKNESS = 0.045
const EDGE = 0.008
/** The oak's average tone, for the edges the scan does not cover. */
const EDGE_COLOR = '#d3a067'

/** The desk: four glued oak planks, 1.6 × 0.8 m, its surface at y = 0. */
export function DeskTop() {
  const wood = useTexture(woodUrl, (texture) => {
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
  })

  return (
    <group>
      <RoundedBox args={[WIDTH, THICKNESS, DEPTH]} castShadow position={[0, -THICKNESS / 2, 0]} radius={EDGE} receiveShadow smoothness={3}>
        <meshStandardMaterial color={EDGE_COLOR} roughness={0.6} />
      </RoundedBox>
      {/* The scanned top lies a hair above the box, inside its rounded edge. */}
      <mesh position={[0, 0.0002, 0]} receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[WIDTH - EDGE, DEPTH - EDGE]} />
        <meshStandardMaterial color="#f6efe6" map={wood} polygonOffset polygonOffsetFactor={-1} roughness={0.52} />
      </mesh>
    </group>
  )
}
