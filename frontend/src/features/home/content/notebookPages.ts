import type { Locale } from '../../../shared/i18n/locale'

/**
 * What is handwritten in the desk notebook. The page art lays it out; the
 * handwriting fonts are subset to exactly these characters, so run
 * `pnpm fonts:notebook` after editing (a test fails until you do).
 *
 * This module must stay free of runtime imports: the font script loads it with
 * Node's type stripping.
 */
export type NotebookText = {
  cover: { belongsTo: string; owner: string; subtitle: string; returnNote: string }
  contents: { title: string; entries: ReadonlyArray<{ title: string; page: number }> }
  gorm: {
    date: string
    title: string
    subtitle: string
    question: string
    gormSteps: readonly [string, string]
    sqlcSteps: readonly [string, string]
    database: string
    homeworkTitle: string
    homework: string
  }
  experiments: {
    title: string
    items: ReadonlyArray<{ name: string; note: string }>
    conclusion: string
  }
}

export const notebookText: Record<Locale, NotebookText> = {
  'zh-CN': {
    cover: {
      belongsTo: '这本笔记属于',
      owner: 'Flight',
      subtitle: '学习笔记 · 2026',
      returnNote: '捡到的话，请放回桌上 :)',
    },
    contents: {
      title: '目录',
      entries: [{ title: 'GORM 与 sqlc', page: 2 }],
    },
    gorm: {
      date: '2026.10.30',
      title: 'GORM 与 sqlc',
      subtitle: '同一条查询，两种出发点。',
      question: '查询从哪里开始写？',
      gormSteps: ['Go 模型', '运行时拼 SQL'],
      sqlcSteps: ['SQL + schema', '生成 Go 方法'],
      database: '数据库',
      homeworkTitle: '两边都要做的功课',
      homework: '迁移 · 事务 · 索引 · 集成测试',
    },
    experiments: {
      title: '5 个实验',
      items: [
        { name: '改列名', note: 'sqlc 生成时就报错，GORM 运行时才知道' },
        { name: '更新零值', note: 'Updates(结构体) 跳过 0 和 false → 用 map' },
        { name: '软删除', note: 'DeletedAt 只是标记，唯一索引要当心' },
        { name: '关联加载', note: 'Preload 的 ID 太多 → 65535 个参数上限' },
        { name: '动态筛选', note: '固定 SQL + 可空参数，还是按条件拼？' },
      ],
      conclusion: '先看团队怎么维护查询，再选工具。',
    },
  },
  en: {
    cover: {
      belongsTo: 'This notebook belongs to',
      owner: 'Flight',
      subtitle: 'Study notes · 2026',
      returnNote: 'If found, please put it back on the desk :)',
    },
    contents: {
      title: 'Contents',
      entries: [{ title: 'GORM & sqlc', page: 2 }],
    },
    gorm: {
      date: 'Oct 30, 2026',
      title: 'GORM & sqlc',
      subtitle: 'One query, two starting points.',
      question: 'Where does a query start?',
      gormSteps: ['Go models', 'SQL built at runtime'],
      sqlcSteps: ['SQL + schema', 'generated Go methods'],
      database: 'database',
      homeworkTitle: 'Homework for both',
      homework: 'migrations · transactions · indexes · integration tests',
    },
    experiments: {
      title: '5 experiments',
      items: [
        { name: 'Rename a column', note: 'sqlc fails at generate, GORM when the line runs' },
        { name: 'Zero values', note: 'Updates(struct) skips 0 and false → use a map' },
        { name: 'Soft delete', note: 'DeletedAt only marks rows; mind unique indexes' },
        { name: 'Load relations', note: 'too many Preload IDs → 65,535 parameter limit' },
        { name: 'Dynamic filters', note: 'fixed SQL + nullable params, or compose?' },
      ],
      conclusion: 'Pick by how your team maintains queries.',
    },
  },
}

/** Every character the pages write, besides the page numbers. */
export function notebookCharacters(): string {
  const strings: string[] = []
  const collect = (value: unknown) => {
    if (typeof value === 'string') strings.push(value)
    else if (Array.isArray(value)) value.forEach(collect)
    else if (value && typeof value === 'object') Object.values(value).forEach(collect)
  }
  collect(notebookText)
  return [...new Set([...strings.join(''), ...'0123456789'])].sort().join('')
}
