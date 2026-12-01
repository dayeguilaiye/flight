import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { BackSide, PlaneGeometry, type Group } from 'three'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { changelog } from '../../../content/changelog'
import { useDesk } from '../../DeskContext'
import { palette } from '../../palette'
import { useDeskSound } from '../../sound'
import { A11yProxy, isTap, useHoverCursor } from '../interaction'
import { createPaperMaterial } from '../paperBend'
import { drawCalendarPage, PAGE, type CalendarPage } from './calendarArt'
import { DeskMaterial } from '../../materials/DeskMaterial'

/** The pages hang from rings at the top of an A-frame stand. */
const HINGE_Y = 0.092
const TILT = 0.36
const BOARD = { width: 0.13, length: 0.096, thickness: 0.0025 } as const
const STAND = '#c5cbb4'
const FLIP_SECONDS = 0.6
/** Over the top and down the back: a full swing less the angle between the two boards. */
const FLIP_ANGLE = Math.PI * 2 - TILT * 2

function parseDay(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}

/** Which page was showing, kept for the visit. */
let shownPage = 0

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** Today's date on the front; each tap flips back to an earlier update to the site, then round to today. */
export function DeskCalendar() {
  const { t, locale } = useI18n()
  const { look, leaving, reducedMotion } = useDesk()
  const sound = useDeskSound()
  const [today] = useState(() => new Date())

  const pages = useMemo<Array<CalendarPage & { label: string }>>(() => {
    const day = (date: Date) => new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric' }).format(date)
    return [
      { date: today, caption: t('home.desk.calendar.caption.today'), update: false, label: t('home.desk.calendar.today', { date: day(today) }) },
      ...changelog.map((entry) => {
        const date = parseDay(entry.date)
        const name = t(entry.titleKey)
        return { date, caption: t('home.desk.calendar.caption.launch', { name }), update: true, label: t('home.desk.calendar.entry', { date: day(date), name }) }
      }),
    ]
  }, [locale, t, today])
  const textures = useMemo(() => pages.map((page) => drawCalendarPage(page, locale)), [locale, pages])
  useEffect(() => () => textures.forEach((texture) => texture.dispose()), [textures])

  const pageGeometry = useMemo(() => {
    const geometry = new PlaneGeometry(PAGE.width, PAGE.height, 6, 16)
    // Hinged along the top edge: the page hangs down from y = 0.
    geometry.translate(0, -PAGE.height / 2, 0)
    return geometry
  }, [])
  const current = useMemo(() => createPaperMaterial({ roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -1 }), [])
  const turning = useMemo(() => createPaperMaterial({ roughness: 0.86 }), [])
  const turningBack = useMemo(() => createPaperMaterial({ color: palette.paper, roughness: 0.9, side: BackSide }), [])
  useEffect(
    () => () => {
      pageGeometry.dispose()
      for (const paper of [current, turning, turningBack]) paper.material.dispose()
    },
    [current, pageGeometry, turning, turningBack],
  )

  const [index, setIndex] = useState(() => shownPage % pages.length)
  const flip = useRef<{ from: number; start: number } | null>(null)
  const flipper = useRef<Group>(null)
  const clockTime = useRef(0)
  const [hovered, setHovered] = useState(false)
  useHoverCursor(hovered && look === null)

  current.material.map = textures[index]
  const turnPage = () => {
    if (flip.current) return
    const next = (index + 1) % pages.length
    if (!reducedMotion) {
      flip.current = { from: index, start: clockTime.current }
      turning.material.map = textures[index]
    }
    shownPage = next
    setIndex(next)
    sound.play((synth) => synth.pageTurn(0.34, 0.9))
  }
  const onClick = (event: ThreeEvent<MouseEvent>) => {
    if (look) return
    event.stopPropagation()
    if (isTap(event)) turnPage()
  }

  useFrame(({ clock }) => {
    clockTime.current = clock.elapsedTime
    const page = flipper.current
    if (!page) return
    const active = flip.current
    page.visible = active !== null
    if (!active) return
    const progress = Math.min(1, (clock.elapsedTime - active.start) / FLIP_SECONDS)
    page.rotation.x = -FLIP_ANGLE * easeInOut(progress)
    // The free edge trails as the page swings, then lies flat again.
    const curl = 2.4 * Math.sin(progress * Math.PI)
    turning.uniforms.bend.value = curl
    turningBack.uniforms.bend.value = curl
    if (progress >= 1) flip.current = null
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
      {/* The back leg. */}
      <group position={[0, HINGE_Y, 0]} rotation={[TILT, 0, 0]}>
        <mesh castShadow position={[0, -BOARD.length / 2, -BOARD.thickness / 2]} receiveShadow>
          <boxGeometry args={[BOARD.width, BOARD.length, BOARD.thickness]} />
          <DeskMaterial surface="paper" color={STAND} roughness={0.85} />
        </mesh>
      </group>
      {/* The front board, the stack of pages on it, and the page turning over. */}
      <group position={[0, HINGE_Y, 0]} rotation={[-TILT, 0, 0]}>
        <mesh castShadow position={[0, -BOARD.length / 2, -BOARD.thickness / 2]} receiveShadow>
          <boxGeometry args={[BOARD.width, BOARD.length, BOARD.thickness]} />
          <DeskMaterial surface="paper" color={STAND} roughness={0.85} />
        </mesh>
        <mesh castShadow position={[0, -0.004 - (PAGE.height - 0.002) / 2, 0.0016]} receiveShadow>
          <boxGeometry args={[PAGE.width - 0.001, PAGE.height - 0.002, 0.0032]} />
          <DeskMaterial surface="paper" color={palette.pageEdge} roughness={0.9} />
        </mesh>
        <mesh geometry={pageGeometry} material={current.material} position={[0, -0.003, 0.0033]} receiveShadow />
        <group position={[0, -0.003, 0.0034]} ref={flipper} visible={false}>
          <mesh castShadow geometry={pageGeometry} material={turning.material} />
          <mesh geometry={pageGeometry} material={turningBack.material} />
        </group>
      </group>
      {Array.from({ length: 6 }, (_, ring) => (
        <mesh key={ring} position={[-0.045 + ring * 0.018, HINGE_Y, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.0055, 0.0011, 8, 20]} />
          <DeskMaterial surface="metal" color={palette.charcoal} metalness={0.5} roughness={0.35} />
        </mesh>
      ))}
      <A11yProxy label={t('home.desk.calendar.flip', { page: pages[index].label })} onActivate={turnPage} position={[0, 0.05, 0.02]} tabbable={look === null && leaving === null} />
    </group>
  )
}
