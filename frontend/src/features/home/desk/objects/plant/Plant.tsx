import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { MathUtils, Object3D, type InstancedMesh } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { createLeafGeometry, createPebbleGeometry, createPotGeometry, createSaucerGeometry, layPebbles, pebbles, rosette, SOIL } from './geometry'
import { countVisit, leavesForVisits, MAX_LEAVES } from './growth'
import { DeskMaterial } from '../../materials/DeskMaterial'

/** A succulent that grows one leaf per visit; tap it and it shakes. */
export function Plant() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const pot = useMemo(createPotGeometry, [])
  const saucer = useMemo(createSaucerGeometry, [])
  const pebbleGeometry = useMemo(createPebbleGeometry, [])
  const leafGeometry = useMemo(createLeafGeometry, [])
  useEffect(
    () => () => {
      pot.dispose()
      saucer.dispose()
      pebbleGeometry.dispose()
      leafGeometry.dispose()
    },
    [leafGeometry, pebbleGeometry, pot, saucer],
  )
  const [visit] = useState(countVisit)
  const leaves = useMemo(() => rosette(leavesForVisits(visit.visits)), [visit.visits])
  const mesh = useRef<InstancedMesh>(null)
  const gravel = useRef<InstancedMesh>(null)
  // Before the scene compiles: instance colors are part of the shader.
  useLayoutEffect(() => {
    if (gravel.current) layPebbles(gravel.current)
  }, [])
  useLayoutEffect(() => {
    leaves.forEach((leaf, index) => mesh.current?.setColorAt(index, leaf.color))
  }, [leaves])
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
      <mesh castShadow geometry={saucer} receiveShadow>
        <DeskMaterial surface="terracotta" color={palette.terracottaDeep} roughness={0.88} vertexColors />
      </mesh>
      <mesh castShadow geometry={pot} position={[0, 0.005, 0]} receiveShadow>
        <DeskMaterial surface="terracotta" color={palette.terracotta} roughness={0.9} vertexColors />
      </mesh>
      <group position={[0, SOIL + 0.004, 0]}>
        <mesh receiveShadow rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.0518, 40]} />
          <DeskMaterial surface="terracotta" color="#6a5442" roughness={1} />
        </mesh>
        <instancedMesh args={[pebbleGeometry, undefined, pebbles.length]} raycast={() => {}} receiveShadow ref={gravel}>
          <DeskMaterial surface="terracotta" roughness={0.92} />
        </instancedMesh>
      </group>
      <group position={[0, 0.005, 0]}>
        <instancedMesh args={[leafGeometry, undefined, MAX_LEAVES]} castShadow count={leaves.length} receiveShadow ref={mesh}>
          <DeskMaterial surface="gloss" roughness={0.48} vertexColors />
        </instancedMesh>
      </group>
      <A11yProxy label={t('home.desk.plant', { count: leaves.length })} onActivate={wiggle} position={[0, 0.1, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
