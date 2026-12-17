import type { Task } from '../types'

export type TaskNode = Task & {
  children: TaskNode[]
  /** Who the task belongs to: its own assignee, or else the owner of the task above it; 0 for nobody. */
  owner: number
}

/** Builds the task forest in creation order. A task whose parent is missing becomes a root. */
export function buildTaskTree(tasks: readonly Task[]): TaskNode[] {
  const nodes = new Map<number, TaskNode>(tasks.map((task) => [task.id, { ...task, children: [], owner: task.assignee }]))
  const roots: TaskNode[] = []
  for (const task of tasks) {
    const node = nodes.get(task.id)
    if (!node) continue
    const parent = task.parentId === null ? undefined : nodes.get(task.parentId)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  // An unassigned task follows the task above it; one given to a player keeps that player.
  const inherit = (node: TaskNode, from: number) => {
    node.owner = node.assignee || from
    for (const child of node.children) inherit(child, node.owner)
  }
  for (const root of roots) inherit(root, 0)
  return roots
}

/** Whether the task or anything under it belongs to the player. */
export function involves(node: TaskNode, player: number): boolean {
  return node.owner === player || node.children.some((child) => involves(child, player))
}

/** Counts the direct subtasks that are done. */
export function childProgress(node: TaskNode): { done: number; total: number } {
  return { done: node.children.filter((child) => child.done).length, total: node.children.length }
}

/** Counts the unfinished tasks, or only those belonging to one player. */
export function countOpen(nodes: readonly TaskNode[], player = 0): number {
  return nodes.reduce((sum, node) => sum + (!node.done && (player === 0 || node.owner === player) ? 1 : 0) + countOpen(node.children, player), 0)
}
