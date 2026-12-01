import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three'
import { withSurface } from '../materials/surfaces'

/**
 * A lit material for a flat sheet in its local XY plane (normal +z) that can
 * curl: each point lifts along +z by `bend · y²`, shading included.
 */
export function createPaperMaterial(parameters: MeshStandardMaterialParameters) {
  const uniforms = { bend: { value: 0 } }
  const material = new MeshStandardMaterial(parameters)
  material.customProgramCacheKey = () => 'desk-paper-bend'
  material.onBeforeCompile = (shader) => {
    shader.uniforms.bend = uniforms.bend
    shader.vertexShader = `uniform float bend;\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(vec3(0.0, -2.0 * bend * position.y, 1.0));')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += bend * position.y * position.y;')
  }
  return { material: withSurface(material, 'paper'), uniforms }
}
