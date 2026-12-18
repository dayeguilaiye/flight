import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import type { TranslationKey, TranslationParams } from '../../../shared/i18n/resources'
import { wikiUrl, type Festival, type Item, type Route, type RouteStep, type Service, type Verdict, type Villager } from '../data/wiki'
import { wiki } from '../data/wikiIndex'
import { bundleNeeds, daysUntil, itemHasFacts, lovedBy, routeTask, serviceStatus, servicesKeptBy, type DayOfSeason, type ServiceStatus, type WikiTarget } from '../domain/wiki'
import type { GameDate, Tab, Task } from '../types'
import { formatGold } from './controls'
import { IconCheck, IconExternal, IconStar } from './icons'
import { weekdayLongKeys } from './SeasonCalendar'
import { Sheet } from './Sheet'

/** What every wiki view needs from the page: the save, a way to open entries and to act. */
export type WikiContextValue = {
  /** Opens an entry's detail in the bottom sheet, on top of whatever is showing. */
  open: (target: WikiTarget) => void
  today: GameDate
  collected: ReadonlySet<string>
  tasks: readonly Task[]
  canEdit: boolean
  /** A route is being added to the tasks. */
  adding: boolean
  addRoute: (route: Route) => void
  /** Leaves the wiki (and any open sheet) for another tab. */
  goToTab: (tab: Tab) => void
}

export const WikiContext = createContext<WikiContextValue | null>(null)

export function useWiki(): WikiContextValue {
  const value = useContext(WikiContext)
  if (!value) throw new Error('useWiki must be used inside WikiContext')
  return value
}

/** The name an entry is shown under, or undefined when the data has no such entry. */
export function wikiTitle(target: WikiTarget): string | undefined {
  switch (target.kind) {
    case 'item':
      return target.id
    case 'villager':
      return wiki.villager(target.id)?.name
    case 'service':
      return wiki.service(target.id)?.name
    case 'festival':
      return wiki.festival(target.id)?.name
    case 'route':
      return wiki.route(target.id)?.title
  }
}

// ---------- Small shared pieces ----------

type WikiLinkProps = { target: WikiTarget; children: ReactNode; className?: string; label?: string }

/** A cross-link: opens the target's detail in the sheet. */
export function WikiLink({ target, children, className = 'sdv-wiki-link', label }: WikiLinkProps) {
  const { open } = useWiki()
  return (
    <button aria-label={label} className={className} onClick={() => open(target)} type="button">
      {children}
    </button>
  )
}

export function WikiPageLink({ title }: { title: string }) {
  const { t } = useI18n()
  return (
    <a className="sdv-wiki-out" href={wikiUrl(title)} rel="noreferrer" target="_blank">
      {t('stardew.wiki.onWiki')}
      <IconExternal size={15} />
    </a>
  )
}

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  const { t } = useI18n()
  return (
    <span className="sdv-verdict" data-verdict={verdict}>
      {t(`stardew.wiki.verdict.${verdict}`)}
    </span>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="sdv-wiki-block">
      <h4 className="sdv-wiki-block__title">{title}</h4>
      {children}
    </section>
  )
}

function Bullets({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="sdv-wiki-bullets">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  )
}

type ItemChipProps = {
  name: string
  /** The villager whose loves list this chip sits in: their love alone does not make a detail worth opening. */
  exceptVillager?: string
}

/** Opens the item's detail, or goes straight to its wiki page when the detail would hold nothing else. */
export function ItemChip({ name, exceptVillager }: ItemChipProps) {
  if (!itemHasFacts(wiki, name, exceptVillager)) {
    return (
      <a className="sdv-wiki-chip sdv-wiki-chip--out" href={wikiUrl(name)} rel="noreferrer" target="_blank">
        {name}
        <IconExternal size={14} />
      </a>
    )
  }
  return (
    <WikiLink className="sdv-wiki-chip" target={{ kind: 'item', id: name }}>
      {name}
    </WikiLink>
  )
}

function ItemChips({ names, exceptVillager }: { names: readonly string[]; exceptVillager?: string }) {
  return (
    <ul className="sdv-wiki-chips">
      {names.map((name) => (
        <li key={name}>
          <ItemChip exceptVillager={exceptVillager} name={name} />
        </li>
      ))}
    </ul>
  )
}

type Translate = (key: TranslationKey, params?: TranslationParams) => string

/** "今天", "明天" or "还有 3 天". */
export function relativeDay(t: Translate, inDays: number): string {
  if (inDays === 0) return t('stardew.calendar.today')
  if (inDays === 1) return t('stardew.calendar.tomorrow')
  return t('stardew.wiki.inDays', { count: inDays })
}

export function dayLabel(t: Translate, day: DayOfSeason): string {
  return t('stardew.date.short', { season: t(`stardew.season.${day.season}`), day: day.day })
}

export function festivalDate(t: Translate, festival: Festival): string {
  if (festival.lastDay === festival.day) return dayLabel(t, festival)
  return t('stardew.wiki.festival.range', { season: t(`stardew.season.${festival.season}`), day: festival.day, lastDay: festival.lastDay })
}

function weekdays(t: Translate, days: readonly number[]): string {
  return days.map((day) => t(weekdayLongKeys[day])).join(t('stardew.listSeparator'))
}

/** "周三休息", "仅周五、周日", "仅夏季"; empty when it keeps no special days. */
export function serviceDays(t: Translate, service: Service): string {
  const parts: string[] = []
  if (service.seasons) parts.push(t('stardew.wiki.service.only', { days: service.seasons.map((season) => t(`stardew.seasonLong.${season}`)).join(t('stardew.listSeparator')) }))
  if (service.openWeekdays) parts.push(t('stardew.wiki.service.only', { days: weekdays(t, service.openWeekdays) }))
  if (service.closedWeekdays.length > 0) parts.push(t('stardew.wiki.service.closedOn', { days: weekdays(t, service.closedWeekdays) }))
  return parts.join(' · ')
}

type ServiceRowHeadProps = {
  service: Service
  status: ServiceStatus
  /** The name as rendered, e.g. with a search match marked. */
  name?: ReactNode
  /** Shown in line 2 instead of the needs, e.g. the phrase a search matched. */
  detail?: string
}

/**
 * A service in a list: the name and hours, and at the right its weekly rule, or "今天休息"
 * when it is shut today (the rule then opens line 2). Line 2 is the keeper and the needs.
 */
export function ServiceRowHead({ service, status, name, detail }: ServiceRowHeadProps) {
  const { t } = useI18n()
  const keeper = service.keeper ? wiki.villager(service.keeper)?.name : undefined
  const rule = serviceDays(t, service)
  const shut = status !== 'open'
  const second = [shut ? rule : '', keeper ?? '', detail ?? service.needs.join(t('stardew.listSeparator'))].filter(Boolean).join(' · ')
  return (
    <>
      <span className="sdv-wiki-row__line">
        <strong className="sdv-wiki-row__title">{name ?? service.name}</strong>
        {service.hours ? <span className="sdv-wiki-row__hours">{service.hours}</span> : null}
        {shut ? <ServiceStatusBadge status={status} /> : rule ? <span className="sdv-wiki-rule">{rule}</span> : null}
      </span>
      <span className="sdv-wiki-row__sub sdv-wiki-row__single">{second}</span>
    </>
  )
}

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  const { t } = useI18n()
  if (status === 'open') return null
  return (
    <span className="sdv-wiki-status" data-status={status}>
      {t(status === 'closed' ? 'stardew.wiki.service.closedToday' : 'stardew.wiki.service.awayToday')}
    </span>
  )
}

// ---------- Details ----------

type ItemDetailProps = {
  name: string
  /** Repeats the curated summary and verdict, for views that do not already show them. */
  withSummary?: boolean
}

/** What an item is for: bundles, uses, processing, price, who loves it. Blocks with nothing to say are left out. */
export function ItemDetail({ name, withSummary = false }: ItemDetailProps) {
  const { t } = useI18n()
  const { collected } = useWiki()
  const curated: Item | undefined = wiki.item(name)
  const needs = bundleNeeds(wiki.rooms, name, collected)
  const crop = wiki.crop(name)
  const lovers = lovedBy(wiki.villagers, name)
  const loved = wiki.universalGifts.loves.includes(name)
  const sellPrice = curated?.sellPrice ?? crop?.sellPrice ?? null
  const separator = t('stardew.listSeparator')

  return (
    <div className="sdv-wiki-detail">
      {withSummary && curated ? (
        <div className="sdv-wiki-summary">
          <VerdictBadge verdict={curated.verdict} />
          <p>{curated.summary}</p>
        </div>
      ) : null}
      {needs.length > 0 ? (
        <Block title={t('stardew.wiki.item.bundles')}>
          <ul className="sdv-wiki-needs">
            {needs.map((need) => (
              <li data-state={need.state} key={need.key}>
                <span className="sdv-wiki-needs__where">
                  {need.room.name} · {need.bundle.name}
                  <span className="sdv-item__qty">×{need.item.quantity}</span>
                  {need.item.quality ? (
                    <span className="sdv-item__quality" data-quality={need.item.quality}>
                      <IconStar size={12} />
                      {t(`stardew.quality.${need.item.quality}`)}
                    </span>
                  ) : null}
                </span>
                <span className="sdv-wiki-needs__state">
                  {need.state === 'collected' ? <IconCheck size={14} /> : null}
                  {t(`stardew.wiki.need.${need.state}`)}
                </span>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {curated && curated.uses.length > 0 ? (
        <Block title={t('stardew.wiki.item.uses')}>
          <Bullets lines={curated.uses} />
        </Block>
      ) : null}
      {curated && curated.processing.length > 0 ? (
        <Block title={t('stardew.wiki.item.processing')}>
          <ul className="sdv-wiki-bullets">
            {curated.processing.map((step) => (
              <li key={`${step.machine}-${step.product}`}>
                {t('stardew.wiki.item.processStep', { machine: step.machine, product: step.product })}
                {step.price ? ` · ${t('stardew.wiki.about', { price: formatGold(step.price) })}` : ''}
                {step.time ? ` · ${step.time}` : ''}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {sellPrice || crop ? (
        <Block title={t('stardew.wiki.item.price')}>
          {sellPrice ? <p>{formatGold(sellPrice)}</p> : null}
          {crop ? (
            <p className="sdv-hint">
              {crop.seasons.map((season) => t(`stardew.seasonLong.${season}`)).join(separator)} ·{' '}
              {crop.regrowDays ? t('stardew.planner.growRegrow', { days: crop.growDays, regrow: crop.regrowDays }) : t('stardew.planner.grow', { days: crop.growDays })}
            </p>
          ) : null}
        </Block>
      ) : null}
      {loved || lovers.length > 0 ? (
        <Block title={t('stardew.wiki.item.lovedBy')}>
          {loved ? <p>{t('stardew.wiki.item.lovedByAll')}</p> : null}
          {lovers.length > 0 ? <VillagerChips villagers={lovers} /> : null}
        </Block>
      ) : null}
      <WikiPageLink title={curated?.wiki ?? name} />
    </div>
  )
}

function VillagerChips({ villagers }: { villagers: readonly Villager[] }) {
  return (
    <ul className="sdv-wiki-chips">
      {villagers.map((villager) => (
        <li key={villager.id}>
          <WikiLink className="sdv-wiki-chip" target={{ kind: 'villager', id: villager.id }}>
            {villager.name}
          </WikiLink>
        </li>
      ))}
    </ul>
  )
}

/** "夏 13 日 · 还有 5 天". */
export function birthdayLine(t: Translate, villager: Villager, today: DayOfSeason): string {
  const inDays = daysUntil(today, villager.birthday)
  if (inDays === 0) return t('stardew.wiki.villager.birthdayToday')
  return `${dayLabel(t, villager.birthday)} · ${relativeDay(t, inDays)}`
}

/** Gifts, whereabouts, what friendship brings and what they run. */
export function VillagerDetail({ villager, withRole = false }: { villager: Villager; withRole?: boolean }) {
  const { t } = useI18n()
  const { today } = useWiki()
  const kept = servicesKeptBy(wiki.services, villager.id)
  const separator = t('stardew.listSeparator')

  return (
    <div className="sdv-wiki-detail">
      {withRole ? (
        <div className="sdv-wiki-summary">
          <p>{villager.role}</p>
          <p className="sdv-hint">
            {t('stardew.wiki.villager.birthday', { date: birthdayLine(t, villager, today) })}
            {villager.marriageable ? ` · ${t('stardew.wiki.villager.marriageable')}` : ''}
          </p>
        </div>
      ) : null}
      <Block title={t('stardew.wiki.villager.loves')}>
        <ItemChips exceptVillager={villager.id} names={villager.loves} />
      </Block>
      {villager.likes.length > 0 ? (
        <Block title={t('stardew.wiki.villager.likes')}>
          <p>{villager.likes.join(separator)}</p>
        </Block>
      ) : null}
      {villager.avoid.length > 0 ? (
        <Block title={t('stardew.wiki.villager.avoid')}>
          <p>{villager.avoid.join(separator)}</p>
        </Block>
      ) : null}
      <Block title={t('stardew.wiki.villager.whereabouts')}>
        <Bullets lines={villager.whereabouts} />
      </Block>
      {villager.perks.length > 0 ? (
        <Block title={t('stardew.wiki.villager.perks')}>
          <ul className="sdv-wiki-bullets">
            {villager.perks.map((perk) => (
              <li key={`${perk.hearts}-${perk.text}`}>
                {perk.hearts === 0 ? t('stardew.wiki.villager.perkAnyTime', { text: perk.text }) : t('stardew.wiki.villager.perk', { hearts: perk.hearts, text: perk.text })}
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      {kept.length > 0 ? (
        <Block title={t('stardew.wiki.villager.keeps')}>
          <ul className="sdv-wiki-chips">
            {kept.map((service) => (
              <li key={service.id}>
                <WikiLink className="sdv-wiki-chip" target={{ kind: 'service', id: service.id }}>
                  {service.name}
                </WikiLink>
              </li>
            ))}
          </ul>
        </Block>
      ) : null}
      <WikiPageLink title={villager.wiki} />
    </div>
  )
}

/**
 * Where, when, who runs it and what it is good for. In a list the row above already shows the
 * name, hours and weekly rule; in the sheet (`withStatus`) they are repeated here.
 */
export function ServiceDetail({ service, withStatus = false }: { service: Service; withStatus?: boolean }) {
  const { t } = useI18n()
  const { today } = useWiki()
  const keeper = service.keeper ? wiki.villager(service.keeper) : undefined
  const days = serviceDays(t, service)
  const status = serviceStatus(service, today)

  return (
    <div className="sdv-wiki-detail">
      {withStatus && status !== 'open' ? (
        <div className="sdv-wiki-summary">
          <ServiceStatusBadge status={status} />
        </div>
      ) : null}
      <dl className="sdv-wiki-facts">
        <dt>{t('stardew.wiki.service.place')}</dt>
        <dd>{service.place}</dd>
        {withStatus && (service.hours || days) ? (
          <>
            <dt>{t('stardew.wiki.service.hours')}</dt>
            <dd>{[service.hours, days].filter(Boolean).join(' · ')}</dd>
          </>
        ) : null}
        {service.unlock ? (
          <>
            <dt>{t('stardew.wiki.service.unlock')}</dt>
            <dd>{service.unlock}</dd>
          </>
        ) : null}
      </dl>
      <Block title={t('stardew.wiki.service.needs')}>
        <Bullets lines={service.needs} />
      </Block>
      {service.offers.length > 0 ? (
        <Block title={t('stardew.wiki.service.offers')}>
          <Bullets lines={service.offers} />
        </Block>
      ) : null}
      {keeper ? (
        <Block title={t('stardew.wiki.service.keeper')}>
          <p>
            <WikiLink target={{ kind: 'villager', id: keeper.id }}>{keeper.name}</WikiLink>
          </p>
          <Bullets lines={keeper.whereabouts} />
        </Block>
      ) : null}
      {service.caveats.length > 0 ? (
        <Block title={t('stardew.wiki.caveats')}>
          <Bullets lines={service.caveats} />
        </Block>
      ) : null}
      <WikiPageLink title={service.wiki} />
    </div>
  )
}

export function FestivalDetail({ festival }: { festival: Festival }) {
  const { t } = useI18n()
  const { today } = useWiki()
  // A festival of several days that is on now counts as today.
  const running = today.season === festival.season && festival.day <= today.day && today.day <= festival.lastDay
  const inDays = running ? 0 : daysUntil(today, festival)

  return (
    <div className="sdv-wiki-detail">
      <div className="sdv-wiki-summary">
        <p className="sdv-wiki-needs-line">
          {festivalDate(t, festival)} · {relativeDay(t, inDays)}
        </p>
        <p>{festival.summary}</p>
      </div>
      <dl className="sdv-wiki-facts">
        <dt>{t('stardew.wiki.service.place')}</dt>
        <dd>{festival.place}</dd>
        <dt>{t('stardew.wiki.festival.hours')}</dt>
        <dd>{festival.hours}</dd>
      </dl>
      {festival.closesShops ? <p className="sdv-hint">{t('stardew.wiki.festival.closesShops')}</p> : null}
      {festival.tips.length > 0 ? (
        <Block title={t('stardew.wiki.festival.tips')}>
          <Bullets lines={festival.tips} />
        </Block>
      ) : null}
      <WikiPageLink title={festival.wiki} />
    </div>
  )
}

function StepsPreview({ steps }: { steps: readonly RouteStep[] }) {
  return (
    <ul className="sdv-wiki-steps">
      {steps.map((step, index) => (
        <li key={`${index}-${step.title}`}>
          <span className="sdv-wiki-steps__row">
            <span aria-hidden="true" className="sdv-wiki-steps__box" />
            {step.title}
          </span>
          {step.steps && step.steps.length > 0 ? <StepsPreview steps={step.steps} /> : null}
        </li>
      ))}
    </ul>
  )
}

/** The button that turns a route into a task tree, or goes to the one already made. */
export function AddRouteButton({ route }: { route: Route }) {
  const { t } = useI18n()
  const { canEdit, tasks, adding, addRoute, goToTab } = useWiki()
  if (!canEdit) return null
  if (routeTask(route, tasks)) {
    return (
      <button className="sdv-btn sdv-wiki-route-add" onClick={() => goToTab('tasks')} type="button">
        <IconCheck size={18} />
        {t('stardew.wiki.route.inTasks')}
      </button>
    )
  }
  return (
    <button className="sdv-btn sdv-btn--primary sdv-wiki-route-add" disabled={adding} onClick={() => addRoute(route)} type="button">
      {t(adding ? 'stardew.wiki.route.adding' : 'stardew.wiki.route.add')}
    </button>
  )
}

/** The head of a route card: income, summary, prerequisites. */
export function RouteHead({ route }: { route: Route }) {
  const { t } = useI18n()
  return (
    <>
      {route.income ? <p className="sdv-wiki-income">{route.income}</p> : null}
      <p className="sdv-wiki-route__summary">{route.summary}</p>
      {route.requires.length > 0 ? (
        <ul aria-label={t('stardew.wiki.route.requires')} className="sdv-wiki-requires">
          {route.requires.map((require) => (
            <li className="sdv-badge" key={require}>
              {require}
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

/** The steps, caveats and related items of a route, with the button that adds it to the tasks. */
export function RouteDetail({ route, withHead = false }: { route: Route; withHead?: boolean }) {
  const { t } = useI18n()
  return (
    <div className="sdv-wiki-detail">
      {withHead ? <RouteHead route={route} /> : null}
      <Block title={t('stardew.wiki.route.steps')}>
        <StepsPreview steps={route.steps} />
      </Block>
      <AddRouteButton route={route} />
      {route.caveats.length > 0 ? (
        <Block title={t('stardew.wiki.caveats')}>
          <Bullets lines={route.caveats} />
        </Block>
      ) : null}
      {route.related.length > 0 ? (
        <Block title={t('stardew.wiki.route.related')}>
          <ItemChips names={route.related} />
        </Block>
      ) : null}
      {route.wiki ? <WikiPageLink title={route.wiki} /> : null}
    </div>
  )
}

/** Any entry's detail, as shown in the sheet and in search results. */
export function WikiDetail({ target }: { target: WikiTarget }) {
  const { t } = useI18n()
  switch (target.kind) {
    case 'item':
      return <ItemDetail name={target.id} withSummary />
    case 'villager': {
      const villager = wiki.villager(target.id)
      return villager ? <VillagerDetail villager={villager} withRole /> : <p className="sdv-empty">{t('stardew.wiki.missing')}</p>
    }
    case 'service': {
      const service = wiki.service(target.id)
      return service ? <ServiceDetail service={service} withStatus /> : <p className="sdv-empty">{t('stardew.wiki.missing')}</p>
    }
    case 'festival': {
      const festival = wiki.festival(target.id)
      return festival ? <FestivalDetail festival={festival} /> : <p className="sdv-empty">{t('stardew.wiki.missing')}</p>
    }
    case 'route': {
      const route = wiki.route(target.id)
      return route ? <RouteDetail route={route} withHead /> : <p className="sdv-empty">{t('stardew.wiki.missing')}</p>
    }
  }
}

type WikiSheetProps = {
  /** The entries opened so far; the last one shows. */
  stack: readonly WikiTarget[]
  onBack: () => void
  onClose: () => void
}

/** The bottom sheet every cross-link opens. Links inside it stack up; back returns to the previous entry. */
export function WikiSheet({ stack, onBack, onClose }: WikiSheetProps) {
  const { t } = useI18n()
  const body = useRef<HTMLDivElement>(null)
  const target = stack[stack.length - 1]
  const previous = stack.length > 1 ? stack[stack.length - 2] : undefined

  // A new entry starts at its top.
  useEffect(() => {
    body.current?.closest('.sdv-sheet__panel')?.scrollTo?.({ top: 0 })
  }, [stack.length, target.kind, target.id])

  return (
    <Sheet
      backLabel={previous ? t('stardew.wiki.back', { name: wikiTitle(previous) ?? '' }) : undefined}
      onBack={previous ? onBack : undefined}
      onClose={onClose}
      title={wikiTitle(target) ?? t('stardew.wiki.missing')}
    >
      <div ref={body}>
        <WikiDetail key={`${target.kind}:${target.id}`} target={target} />
      </div>
    </Sheet>
  )
}
