import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { LatheGeometry, MathUtils, Vector2, type Group, type MeshStandardMaterial } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { DeskMaterial } from '../../materials/DeskMaterial'

const SPAN = 0.078
const LED_ON = '#9be3a8'

function createCupGeometry() {
  // A rounded ear cup, its open face up.
  const profile = [
    [0, 0],
    [0.024, 0.0008],
    [0.031, 0.005],
    [0.034, 0.013],
    [0.0342, 0.022],
    [0.033, 0.026],
    [0, 0.026],
  ].map(([x, y]) => new Vector2(x, y))
  return new LatheGeometry(profile, 48)
}

/** Headphones lying on the desk: the sound switch for the whole desk, like the button in the corner. */
export function Headphones() {
  const { t } = useI18n()
  const { look, leaving, reducedMotion, soundOn, onToggleSound } = useDesk()
  const sound = useDeskSound()
  const cup = useMemo(createCupGeometry, [])
  useEffect(() => () => cup.dispose(), [cup])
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
        {/* The headband, lying flat in an arc, padded underneath. */}
        <mesh castShadow position={[0, 0.009, 0.004]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[SPAN, 0.0078, 14, 56, Math.PI]} />
          <DeskMaterial surface="plastic" color={palette.cream} roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.0035, 0.004]} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, 0.6]}>
          <torusGeometry args={[SPAN - 0.002, 0.0062, 10, 48, Math.PI]} />
          <DeskMaterial surface="leather" color={palette.charcoal} roughness={0.9} />
        </mesh>
        {[-SPAN, SPAN].map((x) => (
          <group key={x} position={[x, 0, 0.004]}>
            <mesh castShadow geometry={cup} receiveShadow>
              <DeskMaterial surface="plastic" color={palette.cream} roughness={0.42} />
            </mesh>
            <mesh position={[0, 0.0262, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.022, 0.0085, 16, 40]} />
              <DeskMaterial surface="leather" color={palette.charcoal} roughness={0.92} />
            </mesh>
            <mesh position={[0, 0.0262, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.015, 32]} />
              <DeskMaterial surface="foam" color="#3a3833" roughness={0.95} />
            </mesh>
            <mesh position={[0, 0.0135, 0]}>
              <cylinderGeometry args={[0.0345, 0.0345, 0.0035, 48, 1, true]} />
              <DeskMaterial surface="plastic" color={palette.terracotta} roughness={0.5} />
            </mesh>
          </group>
        ))}
        {/* The power light on the right cup. */}
        <mesh position={[SPAN + 0.024, 0.0195, 0.024]}>
          <sphereGeometry args={[0.0022, 12, 8]} />
          <meshStandardMaterial color="#5f6b60" emissive={LED_ON} emissiveIntensity={soundOn ? 3.2 : 0} ref={led} toneMapped={false} />
        </mesh>
      </group>
      <A11yProxy label={t(soundOn ? 'home.desk.headphones.off' : 'home.desk.headphones.on')} onActivate={toggle} position={[0, 0.03, 0]} tabbable={look === null && leaving === null} />
    </group>
  )
}
