import { useId, useMemo, useState, type FormEvent } from 'react'
import { useI18n } from '../../../shared/i18n/I18nProvider'
import { buildTaskTree, childProgress, countOpen, type TaskNode } from '../domain/tasks'
import type { StardewActions } from '../hooks/useStardew'
import type { Task } from '../types'
import { ToggleChip } from './controls'
import { IconCheck, IconChevron, IconPencil, IconPlus, IconTrash } from './icons'

type TasksTabProps = {
  tasks: readonly Task[]
  canEdit: boolean
  busy: boolean
  actions: StardewActions
}

type RowMode = { id: number; mode: 'menu' | 'rename' | 'child' | 'delete' }

/** A to-do tree. Finishing a task finishes its subtasks; finishing subtasks leaves the parent open. */
export function TasksTab({ tasks, canEdit, busy, actions }: TasksTabProps) {
  const { t } = useI18n()
  const [hideDone, setHideDone] = useState(false)
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const [active, setActive] = useState<RowMode | null>(null)
  const tree = useMemo(() => buildTaskTree(tasks), [tasks])
  const open = countOpen(tasks)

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
            onClick={() => void actions.setTaskDone(node.id, !node.done)}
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
          {progress.total > 0 ? (
            <span aria-label={t('stardew.tasks.childProgress', { done: progress.done, total: progress.total })} className="sdv-task__count">
              {progress.done}/{progress.total}
            </span>
          ) : null}
        </div>

        {mode === 'menu' ? (
          <div className="sdv-task__menu">
            {depth < 6 ? (
              <button className="sdv-btn sdv-btn--small" onClick={() => setActive({ id: node.id, mode: 'child' })} type="button">
                <IconPlus size={16} />
                {t('stardew.tasks.addChild')}
              </button>
            ) : null}
            <button className="sdv-btn sdv-btn--small" onClick={() => setActive({ id: node.id, mode: 'rename' })} type="button">
              <IconPencil size={16} />
              {t('stardew.tasks.rename')}
            </button>
            <button className="sdv-btn sdv-btn--small sdv-btn--danger" onClick={() => setActive({ id: node.id, mode: 'delete' })} type="button">
              <IconTrash size={16} />
              {t('stardew.delete')}
            </button>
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

  const visibleRoots = tree.filter((node) => !hideDone || !node.done)

  return (
    <section aria-label={t('stardew.tab.tasks')} className="sdv-panel">
      {canEdit ? <TitleForm busy={busy} label={t('stardew.tasks.newLabel')} onSubmit={(title) => actions.addTask(title, null)} submitLabel={t('stardew.add')} /> : null}
      {tasks.length > 0 ? (
        <div className="sdv-filters">
          <p className="sdv-hint">{t('stardew.tasks.openCount', { count: open })}</p>
          <ToggleChip onChange={setHideDone} pressed={hideDone}>
            {t('stardew.tasks.hideDone')}
          </ToggleChip>
        </div>
      ) : null}
      {tasks.length === 0 ? <p className="sdv-empty">{canEdit ? t('stardew.tasks.emptyEditable') : t('stardew.tasks.empty')}</p> : null}
      {tasks.length > 0 && visibleRoots.length === 0 ? <p className="sdv-empty">{t('stardew.tasks.allDone')}</p> : null}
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
