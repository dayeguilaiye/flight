import { useMemo, useState, type ReactNode } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { itemKinds, routeStages, verdicts, type RouteStage, type Verdict } from '../data/wiki'
import { wiki } from '../data/wikiIndex'
import { byNextBirthday, serviceStatus, verdictCounts } from '../domain/wiki'
import { ToggleChip } from './controls'
import { IconChevron } from './icons'
import { birthdayLine, ItemDetail, RouteDetail, RouteHead, ServiceDetail, ServiceRowHead, useWiki, VerdictBadge, VillagerDetail, WikiLink } from './WikiDetail'

type RowProps = {
  open: boolean
  onToggle: () => void
  head: ReactNode
  children: ReactNode
}

/** A list row that expands its detail below it. */
function Row({ open, onToggle, head, children }: RowProps) {
  return (
    <li className="sdv-wiki-row" data-open={open || undefined}>
      <button aria-expanded={open} className="sdv-wiki-row__main" onClick={onToggle} type="button">
        <span className="sdv-wiki-row__text">{head}</span>
        <IconChevron className="sdv-item__chevron" size={18} />
      </button>
      {open ? <div className="sdv-wiki-row__detail">{children}</div> : null}
    </li>
  )
}

function useOpenRow() {
  const [open, setOpen] = useState<string | null>(null)
  return { isOpen: (id: string) => open === id, toggle: (id: string) => setOpen((current) => (current === id ? null : id)) }
}

/** A card that folds away background reading. */
function Fold({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="sdv-card sdv-wiki-fold" data-open={open || undefined}>
      <button aria-expanded={open} className="sdv-wiki-fold__head" onClick={() => setOpen(!open)} type="button">
        <span>{title}</span>
        {count !== undefined ? <span className="sdv-task__count">{count}</span> : null}
        <IconChevron className="sdv-item__chevron" size={18} />
      </button>
      {open ? <div className="sdv-wiki-fold__body">{children}</div> : null}
    </section>
  )
}

type ChoiceChipsProps<T extends string> = {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  name: (option: T) => string
}

/** A single choice among a few filters, as chips. */
function ChoiceChips<T extends string>({ label, options, value, onChange, name }: ChoiceChipsProps<T>) {
  return (
    <div aria-label={label} className="sdv-filters" role="group">
      {options.map((option) => (
        <button aria-pressed={value === option} className="sdv-chip" key={option} onClick={() => onChange(option)} type="button">
          {name(option)}
        </button>
      ))}
    </div>
  )
}

function Empty() {
  const { t } = useI18n()
  return <p className="sdv-empty">{t('stardew.wiki.empty')}</p>
}

// ---------- Services ----------

export function WikiServices() {
  const { t } = useI18n()
  const { today } = useWiki()
  const [onlyOpen, setOnlyOpen] = useState(false)
  const rows = useOpenRow()
  const services = wiki.services.map((service) => ({ service, status: serviceStatus(service, today) })).filter(({ status }) => !onlyOpen || status === 'open')

  if (wiki.services.length === 0) return <Empty />
  return (
    <>
      <div className="sdv-filters">
        <ToggleChip onChange={setOnlyOpen} pressed={onlyOpen}>
          {t('stardew.wiki.service.onlyOpen')}
        </ToggleChip>
      </div>
      <ul className="sdv-wiki-list">
        {services.map(({ service, status }) => (
          <Row
            head={<ServiceRowHead service={service} status={status} />}
            key={service.id}
            onToggle={() => rows.toggle(service.id)}
            open={rows.isOpen(service.id)}
          >
            <ServiceDetail service={service} />
          </Row>
        ))}
      </ul>
    </>
  )
}

// ---------- Villagers ----------

export function WikiVillagers() {
  const { t } = useI18n()
  const { today } = useWiki()
  const [marriageable, setMarriageable] = useState(false)
  const rows = useOpenRow()
  const villagers = byNextBirthday(wiki.villagers, today).filter(({ entry }) => !marriageable || entry.marriageable)
  const gifts = wiki.universalGifts
  const separator = t('stardew.listSeparator')

  return (
    <>
      <Fold title={t('stardew.wiki.friendship.title')}>
        <ul className="sdv-wiki-bullets">
          <li>{t('stardew.wiki.friendship.hearts')}</li>
          <li>{t('stardew.wiki.friendship.talk')}</li>
          <li>{t('stardew.wiki.friendship.gifts')}</li>
          <li>{t('stardew.wiki.friendship.weekly')}</li>
          <li>{t('stardew.wiki.friendship.birthday')}</li>
        </ul>
        {gifts.loves.length > 0 ? <p>{t('stardew.wiki.friendship.universalLoves', { items: gifts.loves.join(separator) })}</p> : null}
        {gifts.likes.length > 0 ? <p>{t('stardew.wiki.friendship.universalLikes', { items: gifts.likes.join(separator) })}</p> : null}
        {gifts.hates.length > 0 ? <p>{t('stardew.wiki.friendship.universalHates', { items: gifts.hates.join(separator) })}</p> : null}
      </Fold>
      {wiki.villagers.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div className="sdv-filters">
            <ToggleChip onChange={setMarriageable} pressed={marriageable}>
              {t('stardew.wiki.villager.onlyMarriageable')}
            </ToggleChip>
          </div>
          <ul className="sdv-wiki-list">
            {villagers.map(({ entry: villager, inDays }) => (
              <Row
                head={
                  <>
                    <span className="sdv-wiki-row__line">
                      <strong className="sdv-wiki-row__title">{villager.name}</strong>
                      <span className="sdv-wiki-row__role">{villager.role}</span>
                    </span>
                    <span className="sdv-wiki-row__sub">{inDays === 0 ? <strong className="sdv-wiki-when" data-today>{birthdayLine(t, villager, today)}</strong> : birthdayLine(t, villager, today)}</span>
                  </>
                }
                key={villager.id}
                onToggle={() => rows.toggle(villager.id)}
                open={rows.isOpen(villager.id)}
              >
                <VillagerDetail villager={villager} />
              </Row>
            ))}
          </ul>
        </>
      )}
    </>
  )
}

// ---------- Items ----------

type VerdictFilter = 'all' | Verdict
const verdictFilters: readonly VerdictFilter[] = ['all', ...verdicts]

export function WikiItems() {
  const { t } = useI18n()
  const [verdict, setVerdict] = useState<VerdictFilter>('all')
  const rows = useOpenRow()
  const counts = useMemo(() => verdictCounts(wiki.items), [])
  const shown = wiki.items.filter((item) => verdict === 'all' || item.verdict === verdict)
  const groups = itemKinds.map((kind) => ({ kind, items: shown.filter((item) => item.kind === kind) })).filter((group) => group.items.length > 0)

  return (
    <>
      {wiki.cautions.length > 0 ? (
        <Fold count={wiki.cautions.length} title={t('stardew.wiki.cautions')}>
          <ul className="sdv-wiki-cautions">
            {wiki.cautions.map((caution) => (
              <li key={caution.id}>
                {caution.item ? (
                  <WikiLink className="sdv-wiki-link sdv-wiki-cautions__title" target={{ kind: 'item', id: caution.item }}>
                    {caution.title}
                  </WikiLink>
                ) : (
                  <strong className="sdv-wiki-cautions__title">{caution.title}</strong>
                )}
                <p>{caution.text}</p>
              </li>
            ))}
          </ul>
        </Fold>
      ) : null}
      {wiki.items.length === 0 ? (
        <Empty />
      ) : (
        <>
          <ChoiceChips
            label={t('stardew.wiki.item.filter')}
            name={(option) => `${t(`stardew.wiki.verdictFilter.${option}`)} ${option === 'all' ? wiki.items.length : counts[option]}`}
            onChange={setVerdict}
            options={verdictFilters}
            value={verdict}
          />
          {groups.map((group) => (
            <section className="sdv-wiki-group" key={group.kind}>
              <h3 className="sdv-group-title">{t(`stardew.wiki.kind.${group.kind}`)}</h3>
              <ul className="sdv-wiki-list">
                {group.items.map((item) => (
                  <Row
                    head={
                      <>
                        <span className="sdv-wiki-row__line">
                          <strong className="sdv-wiki-row__title">{item.name}</strong>
                          <VerdictBadge verdict={item.verdict} />
                        </span>
                        <span className="sdv-wiki-row__sub sdv-wiki-row__clamp">{item.summary}</span>
                      </>
                    }
                    key={item.name}
                    onToggle={() => rows.toggle(item.name)}
                    open={rows.isOpen(item.name)}
                  >
                    <ItemDetail name={item.name} />
                  </Row>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </>
  )
}

// ---------- Routes ----------

type StageFilter = 'all' | RouteStage
const stageFilters: readonly StageFilter[] = ['all', ...routeStages]

export function WikiRoutes() {
  const { t } = useI18n()
  const [stage, setStage] = useState<StageFilter>('all')
  const rows = useOpenRow()
  const shown = wiki.routes.filter((route) => stage === 'all' || route.stage === stage)
  const money = shown.filter((route) => route.kind === 'money')
  const goals = shown.filter((route) => route.kind === 'goal')

  if (wiki.routes.length === 0) return <Empty />
  const list = (routes: typeof shown) => (
    <ul className="sdv-wiki-routes">
      {routes.map((route) => {
        const open = rows.isOpen(route.id)
        return (
          <li className="sdv-card sdv-wiki-route" data-open={open || undefined} key={route.id}>
            <button aria-expanded={open} className="sdv-wiki-route__toggle" onClick={() => rows.toggle(route.id)} type="button">
              <strong className="sdv-wiki-route__title">{route.title}</strong>
              <IconChevron className="sdv-item__chevron" size={18} />
            </button>
            <RouteHead route={route} />
            {open ? <RouteDetail route={route} /> : null}
          </li>
        )
      })}
    </ul>
  )

  return (
    <>
      <ChoiceChips label={t('stardew.wiki.route.filter')} name={(option) => t(`stardew.wiki.stage.${option}`)} onChange={setStage} options={stageFilters} value={stage} />
      {shown.length === 0 ? <Empty /> : null}
      {money.length > 0 ? list(money) : null}
      {goals.length > 0 ? (
        <section className="sdv-wiki-group">
          <h3 className="sdv-group-title">{t('stardew.wiki.route.goals')}</h3>
          {list(goals)}
        </section>
      ) : null}
    </>
  )
}
