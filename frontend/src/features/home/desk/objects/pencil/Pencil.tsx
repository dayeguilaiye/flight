import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import type { Group } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { createCedarTexture, createImprintTexture, IMPRINT } from './pencilArt'
import {
  ACROSS_FLATS,
  BODY_START,
  createBodyGeometry,
  createEraserGeometry,
  createFerruleGeometry,
  createLeadGeometry,
  createWoodGeometry,
} from './pencilGeometry'
import { ROLL_ANGLE, ROLL_SECONDS, rollAngle, rolledPose } from './roll'

/** Fingers are wider than a pencil: taps this close to it count. */
const REACH = 0.024
const FACE = Math.PI / 3

const createParts = () => ({
  body: createBodyGeometry(),
  wood: createWoodGeometry(),
  lead: createLeadGeometry(),
  ferrule: createFerruleGeometry(),
  eraser: createEraserGeometry(),
  cedar: createCedarTexture(),
  imprint: createImprintTexture(),
})

/** Whether it was left rolled away from the viewer, kept for the visit. */
let remembered = false

/** A pencil lying along local x. A tap rolls it two faces away, clear of the keyboard in front of it; the next one rolls it back. */
export function Pencil() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const parts = useMemo(createParts, [])
  useEffect(
    () => () => {
      for (const part of Object.values(parts)) part.dispose()
    },
    [parts],
  )

  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)
  const pencil = useRef<Group>(null)
  const rolled = useRef(remembered)
  const roll = useRef<{ start: number | null; landed: number } | null>(null)

  const push = () => {
    if (roll.current) return
    rolled.current = !rolled.current
    remembered = rolled.current
    if (!reducedMotion) roll.current = { start: null, landed: 0 }
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (look) return
    event.stopPropagation()
    if (isTap(event)) push()
  }

  useFrame(({ clock }) => {
    if (!pencil.current) return
    let turned = ROLL_ANGLE
    const current = roll.current
    if (current) {
      current.start ??= clock.elapsedTime
      const time = clock.elapsedTime - current.start
      turned = rollAngle(time)
      // Each face knocks on the desk as it comes down.
      if (current.landed < 2 && turned >= (current.landed + 1) * FACE) {
        current.landed += 1
        sound.play((synth) => synth.foley('stick'))
      }
      if (time >= ROLL_SECONDS) roll.current = null
    }
    const angle = rolled.current ? -turned : turned - ROLL_ANGLE
    const { shift, height } = rolledPose(angle, ACROSS_FLATS)
    pencil.current.position.set(0, height, shift)
    pencil.current.rotation.x = angle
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
      <group ref={pencil}>
        <mesh castShadow geometry={parts.body} receiveShadow>
          <DeskMaterial surface="paint" color={palette.terracotta} roughness={0.4} />
        </mesh>
        <mesh castShadow geometry={parts.wood} receiveShadow>
          <DeskMaterial surface="paper" map={parts.cedar} roughness={0.85} />
        </mesh>
        <mesh castShadow geometry={parts.lead}>
          <DeskMaterial surface="metal" color="#34343a" metalness={0.45} roughness={0.42} />
        </mesh>
        <mesh castShadow geometry={parts.ferrule} receiveShadow>
          <DeskMaterial surface="metal" color="#c9a25a" metalness={1} roughness={0.3} />
        </mesh>
        <mesh castShadow geometry={parts.eraser} receiveShadow>
          <DeskMaterial surface="rubber" color="#cf9a92" roughness={0.88} />
        </mesh>
        <mesh position={[BODY_START + 0.006 + IMPRINT.length / 2, ACROSS_FLATS / 2 + 0.00003, 0]} raycast={() => {}} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[IMPRINT.length, IMPRINT.height]} />
          <DeskMaterial surface="metal" map={parts.imprint} metalness={0.8} polygonOffset polygonOffsetFactor={-1} roughness={0.46} transparent />
        </mesh>
      </group>
      {/* What a finger can hit: never drawn. */}
      <mesh position={[0, ACROSS_FLATS / 2, -0.004]}>
        <boxGeometry args={[0.18, ACROSS_FLATS, REACH]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      <A11yProxy label={t('home.desk.pencil.roll')} onActivate={push} position={[0, 0.012, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
