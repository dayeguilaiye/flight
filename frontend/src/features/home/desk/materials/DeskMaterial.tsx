import { useLayoutEffect } from 'react'
import { useThree, type ThreeElements } from '@react-three/fiber'
import { generateSurfaces, releaseSurfaces, surfaceHooks, type SurfaceKind } from './surfaces'

type DeskMaterialProps = ThreeElements['meshStandardMaterial'] & {
  /** What the surface is made of: picks its detail texture (see `recipes.ts`). */
  surface: SurfaceKind
}

/** A standard material with the surface detail of its kind. */
export function DeskMaterial({ surface, ...props }: DeskMaterialProps) {
  const { onBeforeCompile, customProgramCacheKey } = surfaceHooks(surface)
  return <meshStandardMaterial {...props} customProgramCacheKey={customProgramCacheKey} onBeforeCompile={onBeforeCompile} />
}

/** Draws the surface detail textures before the first frame, and frees them with the canvas. Mount it first in the canvas. */
export function SurfaceDetail() {
  const gl = useThree((state) => state.gl)
  useLayoutEffect(() => {
    generateSurfaces(gl)
    return releaseSurfaces
  }, [gl])
  return null
}
