import { useEffect, useMemo } from 'react'
import { useI18n } from '../../../../../shared/i18n/I18nProvider'
import { journeys } from '../../../content/journeys'
import { workOnObject } from '../../../content/works'
import type { Vec3 } from '../../../domain/framing'
import { DiveTarget } from '../../departure/diveTarget'
import { DeskMaterial } from '../../materials/DeskMaterial'
import { Sticker3D } from '../../sticker/Sticker3D'
import { drawBoardingPass, PASS, STICKER_AT } from './passArt'
import { createPassGeometry, PASS_THICKNESS } from './passGeometry'

const STICKER_POSITION: Vec3 = [(STICKER_AT.x - PASS.width / 2) / 1000, PASS_THICKNESS + 0.0004, (STICKER_AT.y - PASS.height / 2) / 1000]

/** The pass for the newest journey. Its sticker opens the trips, and the camera dives into the card. */
export function BoardingPass() {
  const { locale, t } = useI18n()
  const [journey] = journeys
  const geometry = useMemo(createPassGeometry, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const print = useMemo(
    () =>
      drawBoardingPass(
        journey,
        {
          brand: t('home.title'),
          title: t('home.desk.globe.pass.title'),
          fromCity: t(journey.from.cityKey),
          toCity: t(journey.to.cityKey),
          date: t('home.desk.globe.pass.date'),
          seat: t('home.desk.globe.pass.seat'),
          window: t('home.desk.globe.pass.window'),
        },
        locale,
      ),
    [journey, locale, t],
  )
  useEffect(() => () => print.dispose(), [print])

  return (
    <>
      <mesh castShadow geometry={geometry} receiveShadow>
        <DeskMaterial surface="paper" map={print} roughness={0.72} />
      </mesh>
      <DiveTarget position={[0, PASS_THICKNESS, 0]} size={[PASS.width / 1000, PASS.height / 1000]} work={workOnObject('globe').id} />
      <Sticker3D position={STICKER_POSITION} spin={0.16} work={workOnObject('globe')} />
    </>
  )
}
