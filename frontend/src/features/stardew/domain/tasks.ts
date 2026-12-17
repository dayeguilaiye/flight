import type { Task } from '../types'

export type TaskNode = Task & { children: TaskNode[] }

/** Builds the task forest in creation order. A task whose parent is missing becomes a root. */
export function buildTaskTree(tasks: readonly Task[]): TaskNode[] {
  const nodes = new Map<number, TaskNode>(tasks.map((task) => [task.id, { ...task, children: [] }]))
  const roots: TaskNode[] = []
  for (const task of tasks) {
    const node = nodes.get(task.id)
    if (!node) continue
    const parent = task.parentId === null ? undefined : nodes.get(task.parentId)
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

/** Counts the direct subtasks that are done. */
export function childProgress(node: TaskNode): { done: number; total: number } {
  return { done: node.children.filter((child) => child.done).length, total: node.children.length }
}

export function countOpen(tasks: readonly Task[]): number {
  return tasks.filter((task) => !task.done).length
}
