import { useId, useMemo, useState, type FormEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { buildTaskTree, childProgress, countOpen, involves, type TaskNode } from '../domain/tasks'
import { useCurrentPlayer } from '../hooks/useCurrentPlayer'
import type { StardewActions } from '../hooks/useStardew'
import type { Player, Task } from '../types'
import { PlayerPicker, ToggleChip, buzz } from './controls'
import { IconCheck, IconChevron, IconPencil, IconPlus, IconTrash } from './icons'

type TasksTabProps = {
  tasks: readonly Task[]
  canEdit: boolean
  busy: boolean
  actions: StardewActions
}

type RowMode = { id: number; mode: 'menu' | 'rename' | 'child' | 'delete' | 'assign' }

/**
 * A to-do tree. Finishing a task finishes its subtasks; finishing subtasks leaves the parent open.
 * A task can be given to one of four players; its subtasks follow unless given to someone else.
 */
export function TasksTab({ tasks, canEdit, busy, actions }: TasksTabProps) {
  const { t } = useI18n()
  const [hideDone, setHideDone] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const [active, setActive] = useState<RowMode | null>(null)
  const [me, setMe] = useCurrentPlayer()
  const tree = useMemo(() => buildTaskTree(tasks), [tasks])
  const open = countOpen(tree, me)

  function toggleCollapsed(id: number) {
    setCollapsed((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function renderNode(node: TaskNode, depth: number) {
    if (hideDone && node.done) return null
    if (me !== 0 && !involves(node, me)) return null
    const progress = childProgress(node)
    const isCollapsed = collapsed.has(node.id)
    const mode = active?.id === node.id ? active.mode : null
    return (
      <li className="sdv-task" data-done={node.done || undefined} key={node.id}>
        <div className="sdv-task__row">
          {node.children.length > 0 ? (
            <button
              aria-expanded={!isCollapsed}
              aria-label={t(isCollapsed ? 'stardew.tasks.expand' : 'stardew.tasks.collapse', { name: node.title })}
              className="sdv-task__fold"
              onClick={() => toggleCollapsed(node.id)}
              type="button"
            >
              <IconChevron size={16} />
            </button>
          ) : (
            <span aria-hidden="true" className="sdv-task__fold" />
          )}
          <button
            aria-checked={node.done}
            aria-label={t('stardew.tasks.doneLabel', { name: node.title })}
            className="sdv-check"
            disabled={!canEdit}
            onClick={() => {
              buzz()
              void actions.setTaskDone(node.id, !node.done)
            }}
            role="checkbox"
            type="button"
          >
            {node.done ? <IconCheck size={18} /> : null}
          </button>
          {canEdit ? (
            <button aria-expanded={mode !== null} className="sdv-task__title" onClick={() => setActive(mode === null ? { id: node.id, mode: 'menu' } : null)} type="button">
              {node.title}
            </button>
          ) : (
            <p className="sdv-task__title">{node.title}</p>
          )}
          {node.owner !== 0 ? (
            <span
              aria-label={t('stardew.players.owner', { player: t(`stardew.players.name.${node.owner as Player}`) })}
              className="sdv-task__owner"
              data-inherited={node.assignee === 0 || undefined}
              data-player={node.owner}
              role="img"
            />
          ) : null}
          {progress.total > 0 ? (
            <span aria-label={t('stardew.tasks.childProgress', { done: progress.done, total: progress.total })} className="sdv-task__count">
              {progress.done}/{progress.total}
            </span>
          ) : null}
        </div>

        {mode === 'menu' ? (
          <div className="sdv-task__menu">
            {depth < 6 ? (
              <button aria-label={t('stardew.tasks.addChild')} className="sdv-icon-btn sdv-icon-btn--framed" onClick={() => setActive({ id: node.id, mode: 'child' })} type="button">
                <IconPlus size={18} />
              </button>
            ) : null}
            <button aria-label={t('stardew.tasks.rename')} className="sdv-icon-btn sdv-icon-btn--framed" onClick={() => setActive({ id: node.id, mode: 'rename' })} type="button">
              <IconPencil size={18} />
            </button>
            <button aria-label={t('stardew.delete')} className="sdv-icon-btn sdv-icon-btn--framed sdv-icon-btn--danger" onClick={() => setActive({ id: node.id, mode: 'delete' })} type="button">
              <IconTrash size={18} />
            </button>
            <button aria-label={t('stardew.players.assign', { name: node.title })} className="sdv-icon-btn sdv-icon-btn--framed" onClick={() => setActive({ id: node.id, mode: 'assign' })} type="button">
              <span aria-hidden="true" className="sdv-players__dot" data-inherited={node.assignee === 0 || undefined} data-player={node.owner} />
            </button>
          </div>
        ) : null}
        {mode === 'assign' ? (
          <div className="sdv-task__menu">
            <PlayerPicker
              disabled={busy}
              fallback={node.owner}
              label={t('stardew.players.assign', { name: node.title })}
              noneLabel={t(node.parentId === null ? 'stardew.players.unassigned' : 'stardew.players.followParent')}
              onChange={(player) => void actions.assignTask(node.id, player).then(() => setActive({ id: node.id, mode: 'menu' }))}
              value={node.assignee}
            />
          </div>
        ) : null}
        {mode === 'delete' ? (
          <div className="sdv-task__menu" role="alert">
            <p>{node.children.length > 0 ? t('stardew.tasks.confirmDeleteTree') : t('stardew.tasks.confirmDelete')}</p>
            <button className="sdv-btn sdv-btn--small sdv-btn--danger" disabled={busy} onClick={() => void actions.deleteTask(node.id).then(() => setActive(null))} type="button">
              {t('stardew.delete')}
            </button>
            <button className="sdv-btn sdv-btn--small" onClick={() => setActive(null)} type="button">
              {t('stardew.cancel')}
            </button>
          </div>
        ) : null}
        {mode === 'rename' ? (
          <TitleForm
            busy={busy}
            initial={node.title}
            label={t('stardew.tasks.renameLabel')}
            onCancel={() => setActive(null)}
            onSubmit={async (title) => {
              const saved = await actions.renameTask(node.id, title)
              if (saved) setActive(null)
              return saved
            }}
            submitLabel={t('stardew.save')}
          />
        ) : null}
        {mode === 'child' ? (
          <TitleForm
            busy={busy}
            label={t('stardew.tasks.childLabel', { name: node.title })}
            onCancel={() => setActive(null)}
            onSubmit={async (title) => {
              const saved = await actions.addTask(title, node.id)
              if (saved && isCollapsed) toggleCollapsed(node.id)
              return saved
            }}
            submitLabel={t('stardew.add')}
          />
        ) : null}

        {node.children.length > 0 && !isCollapsed ? <ul className="sdv-tasks sdv-tasks--nested">{node.children.map((child) => renderNode(child, depth + 1))}</ul> : null}
      </li>
    )
  }

  const visibleRoots = tree.filter((node) => (!hideDone || !node.done) && (me === 0 || involves(node, me)))

  return (
    <section aria-label={t('stardew.tab.tasks')} className="sdv-panel">
      {canEdit ? <TitleForm busy={busy} label={t('stardew.tasks.newLabel')} onSubmit={(title) => actions.addTask(title, null)} submitLabel={t('stardew.add')} /> : null}
      {tasks.length > 0 ? (
        <div className="sdv-filters">
          <PlayerPicker label={t('stardew.players.current')} noneLabel={t('stardew.players.everyone')} onChange={setMe} value={me} />
          <p className="sdv-hint sdv-filters__grow">{t('stardew.tasks.openCount', { count: open })}</p>
          <ToggleChip onChange={setHideDone} pressed={hideDone}>
            {t('stardew.tasks.hideDone')}
          </ToggleChip>
        </div>
      ) : null}
      {tasks.length === 0 ? <p className="sdv-empty">{canEdit ? t('stardew.tasks.emptyEditable') : t('stardew.tasks.empty')}</p> : null}
      {tasks.length > 0 && visibleRoots.length === 0 ? (
        <p className="sdv-empty">{me !== 0 && !tree.some((node) => involves(node, me)) ? t('stardew.tasks.noneForPlayer', { player: t(`stardew.players.name.${me as Player}`) }) : t('stardew.tasks.allDone')}</p>
      ) : null}
      <ul className="sdv-tasks">{tree.map((node) => renderNode(node, 1))}</ul>
      {canEdit && tasks.length > 0 ? <p className="sdv-hint">{t('stardew.tasks.rule')}</p> : null}
    </section>
  )
}

type TitleFormProps = {
  label: string
  submitLabel: string
  initial?: string
  busy: boolean
  onSubmit: (title: string) => Promise<boolean>
  onCancel?: () => void
}

function TitleForm({ label, submitLabel, initial, busy, onSubmit, onCancel }: TitleFormProps) {
  const { t } = useI18n()
  const id = useId()
  const [title, setTitle] = useState(initial ?? '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!title.trim()) return
    if ((await onSubmit(title)) && initial === undefined) setTitle('')
  }

  return (
    <form className="sdv-inline-form" onSubmit={(event) => void submit(event)}>
      <label className="sdv-label" htmlFor={id}>
        {label}
      </label>
      <div className="sdv-inline-form__row">
        {/* Focus moves here because the user just asked for this form. */}
        <input autoFocus={onCancel !== undefined} className="sdv-input" id={id} maxLength={120} onChange={(event) => setTitle(event.target.value)} value={title} />
        <button className="sdv-btn sdv-btn--primary" disabled={busy || !title.trim()} type="submit">
          {submitLabel}
        </button>
        {onCancel ? (
          <button className="sdv-btn sdv-btn--quiet" onClick={onCancel} type="button">
            {t('stardew.cancel')}
          </button>
        ) : null}
      </div>
    </form>
  )
}
