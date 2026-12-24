import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { MathUtils, type Group, type MeshStandardMaterial } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { createDriverTexture } from './driverArt'
import { createHeadphones, LED } from './geometry'

const LED_ON = '#9be3a8'

/** Headphones lying on the desk: the sound switch for the whole desk, like the button in the corner. */
export function Headphones() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion, soundOn, onToggleSound } = useDesk()
  const sound = useDeskSound()
  const parts = useMemo(createHeadphones, [])
  const driverArt = useMemo(createDriverTexture, [])
  useEffect(
    () => () => {
      for (const part of Object.values(parts)) part.dispose()
      driverArt.dispose()
    },
    [parts, driverArt],
  )
  const body = useRef<Group>(null)
  const led = useRef<MeshStandardMaterial>(null)
  const hop = useRef(0)
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)

  // Sound coming on (from here or the corner button) says so with a soft chime, once the
  // engine has heard the switch: its effect runs after this one.
  const wasOn = useRef(soundOn)
  useEffect(() => {
    const turnedOn = soundOn && !wasOn.current
    wasOn.current = soundOn
    if (!turnedOn) return
    const timer = window.setTimeout(() => sound.play((synth) => synth.foley('chime')), 60)
    return () => window.clearTimeout(timer)
  }, [sound, soundOn])

  const toggle = () => {
    hop.current = 1
    onToggleSound()
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (look) return
    event.stopPropagation()
    if (isTap(event)) toggle()
  }

  useFrame((_, delta) => {
    hop.current = Math.max(0, hop.current - delta * 3)
    if (body.current) body.current.position.y = reducedMotion ? 0 : 0.012 * Math.sin(hop.current * Math.PI)
    if (led.current) led.current.emissiveIntensity = MathUtils.damp(led.current.emissiveIntensity, soundOn ? 3.2 : 0, 10, delta)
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
      <group ref={body}>
        <mesh castShadow geometry={parts.shell} receiveShadow>
          <DeskMaterial surface="plastic" color={palette.cream} roughness={0.42} />
        </mesh>
        <mesh geometry={parts.inlay} receiveShadow>
          <DeskMaterial surface="gloss" color={palette.terracotta} roughness={0.38} />
        </mesh>
        <mesh castShadow geometry={parts.leather} receiveShadow>
          <DeskMaterial surface="leather" color={palette.charcoal} roughness={0.66} />
        </mesh>
        <mesh geometry={parts.thread} receiveShadow>
          <meshStandardMaterial color="#655f52" roughness={0.85} />
        </mesh>
        <mesh geometry={parts.driver} receiveShadow>
          <DeskMaterial surface="foam" map={driverArt} roughness={0.95} />
        </mesh>
        <mesh castShadow geometry={parts.steel} receiveShadow>
          <DeskMaterial surface="metal" color="#e4e2dd" metalness={1} roughness={0.3} />
        </mesh>
        <mesh castShadow geometry={parts.dark} receiveShadow>
          <DeskMaterial surface="plastic" color={palette.charcoal} roughness={0.5} />
        </mesh>
        {/* The status light, on the right cup. */}
        <mesh position={LED.position} rotation={[0, LED.yaw, 0]} scale={[0.0022, 0.001, 0.0008]}>
          <sphereGeometry args={[1, 16, 10]} />
          <meshStandardMaterial color="#5f6b60" emissive={LED_ON} emissiveIntensity={soundOn ? 3.2 : 0} ref={led} toneMapped={false} />
        </mesh>
      </group>
      <A11yProxy label={t(soundOn ? 'home.desk.headphones.off' : 'home.desk.headphones.on')} onActivate={toggle} position={[0, 0.03, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
