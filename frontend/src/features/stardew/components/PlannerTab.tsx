import { useEffect, useId, useMemo, useState } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { crops } from '../data/catalog'
import { bestPurchase, seasonOutlooks, type CropOutlook } from '../domain/planner'
import type { GameDate, Season } from '../types'
import { Stepper, ToggleChip, formatGold } from './controls'

const storageKey = 'flight.stardew.planner'

type Saved = { money: string; tiles: string; oasis: boolean; cart: boolean }
const defaults: Saved = { money: '', tiles: '', oasis: false, cart: false }

function readSaved(): Saved {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    if (typeof parsed !== 'object' || parsed === null) return defaults
    const record = parsed as Record<string, unknown>
    return {
      money: typeof record.money === 'string' ? record.money : '',
      tiles: typeof record.tiles === 'string' ? record.tiles : '',
      oasis: record.oasis === true,
      cart: record.cart === true,
    }
  } catch {
    return defaults
  }
}

function toAmount(value: string): number {
  const amount = Number.parseInt(value, 10)
  return Number.isFinite(amount) && amount > 0 ? amount : 0
}

type PlannerTabProps = {
  season: Season
  today: GameDate
}

/** What each crop earns per tile if planted on the chosen day, and the best way to spend the gold on hand. */
export function PlannerTab({ season, today }: PlannerTabProps) {
  const { t } = useI18n()
  const id = useId()
  const [saved, setSaved] = useState<Saved>(readSaved)
  const [picked, setPicked] = useState<{ season: Season; day: number } | null>(null)
  const todayHere = today.season === season
  const day = picked?.season === season ? picked.day : todayHere ? today.day : 1
  const seasonName = t(`stardew.seasonLong.${season}`)

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(saved))
    } catch {
      // The planner still works for this visit without storage.
    }
  }, [saved])

  const outlooks = useMemo(() => seasonOutlooks(crops, { season, day, year: today.year, oasis: saved.oasis, cart: saved.cart }), [season, day, today.year, saved.oasis, saved.cart])
  const money = toAmount(saved.money)
  const tiles = toAmount(saved.tiles)
  const plan = useMemo(() => bestPurchase(outlooks, money, tiles), [outlooks, money, tiles])
  // Seeds you can buy come first; the rest only matter if you already hold the seed.
  const onSale = (outlook: CropOutlook) => outlook.status === 'buyable' || outlook.status === 'later'
  const groups = [
    { title: null, rows: outlooks.filter((outlook) => outlook.harvests > 0 && onSale(outlook)) },
    { title: t('stardew.planner.noSeedTitle'), rows: outlooks.filter((outlook) => outlook.harvests > 0 && !onSale(outlook)) },
    { title: t('stardew.planner.lateTitle'), rows: outlooks.filter((outlook) => outlook.harvests === 0) },
  ].filter((group) => group.rows.length > 0)

  return (
    <section aria-label={t('stardew.tab.planner')} className="sdv-panel">
      <div className="sdv-card sdv-planner">
        <Stepper format={(value) => t('stardew.planner.dayValue', { season: seasonName, day: value })} label={t('stardew.planner.plantDay')} max={28} min={1} onChange={(next) => setPicked({ season, day: next })} value={day} />
        {todayHere && day !== today.day ? (
          <button className="sdv-btn sdv-btn--small" onClick={() => setPicked(null)} type="button">
            {t('stardew.planner.backToToday', { day: today.day })}
          </button>
        ) : null}
        <div className="sdv-planner__inputs">
          <div className="sdv-field">
            <label className="sdv-label" htmlFor={`${id}-money`}>
              {t('stardew.planner.money')}
            </label>
            <input className="sdv-input" id={`${id}-money`} inputMode="numeric" onChange={(event) => setSaved({ ...saved, money: event.target.value.replace(/\D/g, '').slice(0, 9) })} placeholder="0" value={saved.money} />
          </div>
          <div className="sdv-field">
            <label className="sdv-label" htmlFor={`${id}-tiles`}>
              {t('stardew.planner.tiles')}
            </label>
            <input className="sdv-input" id={`${id}-tiles`} inputMode="numeric" onChange={(event) => setSaved({ ...saved, tiles: event.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="0" value={saved.tiles} />
          </div>
        </div>
        <div className="sdv-filters">
          <ToggleChip onChange={(oasis) => setSaved({ ...saved, oasis })} pressed={saved.oasis}>
            {t('stardew.planner.oasis')}
          </ToggleChip>
          <ToggleChip onChange={(cart) => setSaved({ ...saved, cart })} pressed={saved.cart}>
            {t('stardew.planner.cart')}
          </ToggleChip>
        </div>
      </div>

      <div aria-live="polite" className="sdv-card sdv-plan">
        <h3 className="sdv-subtitle">{t('stardew.planner.best')}</h3>
        {money === 0 || tiles === 0 ? <p className="sdv-hint">{t('stardew.planner.bestHint')}</p> : null}
        {money > 0 && tiles > 0 && plan.lines.length === 0 ? <p className="sdv-hint">{t('stardew.planner.bestNone')}</p> : null}
        {money > 0 && tiles > 0 && plan.lines.length > 0 ? (
          <>
            <ul className="sdv-plan__lines">
              {plan.lines.map((line) => (
                <li key={line.crop.id}>
                  <span>
                    <strong>{line.crop.seedName}</strong> ×{line.count}
                  </span>
                  <span>{t('stardew.planner.lineCost', { cost: formatGold(line.cost) })}</span>
                </li>
              ))}
            </ul>
            <p className="sdv-plan__net">{t('stardew.planner.planNet', { net: formatGold(plan.net) })}</p>
            <p className="sdv-hint">{t('stardew.planner.planSummary', { cost: formatGold(plan.cost), left: formatGold(money - plan.cost), used: plan.tiles, tiles })}</p>
          </>
        ) : null}
      </div>

      <h3 className="sdv-subtitle">{t('stardew.planner.listTitle', { season: seasonName, day })}</h3>
      {outlooks.length === 0 ? <p className="sdv-empty">{t('stardew.planner.noCrops', { season: seasonName })}</p> : null}
      {groups.map((group) => (
        <div className="sdv-panel" key={group.title ?? 'on-sale'}>
          {group.title ? <h4 className="sdv-group-title">{group.title}</h4> : null}
          <ul className="sdv-crops">
            {group.rows.map((outlook) => (
              <CropRow key={outlook.crop.id} outlook={outlook} />
            ))}
          </ul>
        </div>
      ))}
      <p className="sdv-hint">{t('stardew.planner.assumptions')}</p>
    </section>
  )
}

function CropRow({ outlook }: { outlook: CropOutlook }) {
  const { t } = useI18n()
  const { crop, status } = outlook
  const late = outlook.harvests === 0
  const growth = crop.regrowDays === null ? t('stardew.planner.grow', { days: crop.growDays }) : t('stardew.planner.growRegrow', { days: crop.growDays, regrow: crop.regrowDays })
  const count =
    crop.regrowDays === null
      ? t('stardew.planner.plantings', { count: outlook.harvests })
      : t('stardew.planner.harvests', { count: outlook.harvests })
  const statusNote =
    status === 'later' && crop.availableFromDay !== null
      ? t('stardew.planner.statusLater', { day: crop.availableFromDay })
      : status === 'missed' && crop.availableFromDay !== null
        ? t('stardew.planner.statusMissed', { day: crop.availableFromDay })
        : status === 'nextYear'
          ? t('stardew.planner.statusNextYear', { year: crop.minYear })
          : status === 'shopOff'
            ? t('stardew.planner.statusShopOff')
            : status === 'noShop'
              ? t('stardew.planner.statusNoShop')
              : null

  return (
    <li className="sdv-crop" data-late={late || undefined} data-loss={(!late && outlook.net <= 0) || undefined}>
      <details>
        <summary>
          <span className="sdv-crop__name">
            {crop.name}
            {statusNote ? <span className="sdv-badge">{statusNote}</span> : null}
          </span>
          <span className="sdv-crop__net">{late ? t('stardew.planner.tooLate') : t('stardew.planner.perTile', { net: `${outlook.net > 0 ? '+' : ''}${formatGold(outlook.net)}` })}</span>
          <span className="sdv-crop__facts">
            {crop.seedPrice > 0 ? t('stardew.planner.seed', { price: formatGold(crop.seedPrice) }) : t('stardew.planner.seedFree')} · {growth}
            {late ? '' : ` · ${count}`}
          </span>
        </summary>
        <div className="sdv-crop__detail">
          {late ? null : (
            <p>
              {t('stardew.planner.breakdown', { revenue: formatGold(outlook.revenue), cost: formatGold(outlook.seedCost) })}
              {crop.seasons.length > 1 ? ` ${t('stardew.planner.until', { season: t(`stardew.seasonLong.${outlook.lastSeason}`) })}` : ''}
            </p>
          )}
          <p>{t('stardew.planner.seedSource', { source: crop.seedSource })}</p>
          {crop.notes.length > 0 ? (
            <ul>
              {crop.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
    </li>
  )
}
