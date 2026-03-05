// =============================================================================
// GRAPH LAYOUT — dagre wrapper for computing DAG node/edge positions
// Pure function, no React. Memoize in parent component.
// Generic over task type so it works with both Task and SharedTask.
// =============================================================================

import dagre from '@dagrejs/dagre'
import type { Node, Edge } from '@xyflow/react'
import { GRAPH_VIEW } from '@/constants'

/** Minimal interface that both Task and SharedTask satisfy */
export interface GraphTaskLike {
  id: string
  status: string
  title: string
  priority?: string | null
  key?: string
  blocked_by?: { task_id: string; status?: string }[]
  blocking?: { task_id: string }[]
}

export interface GraphLayoutResult<T> {
  nodes: Node[]
  edges: Edge[]
  unlinkedTasks: T[]
}

export interface GraphLayoutOptions {
  /** Override node width (defaults to GRAPH_VIEW.NODE_WIDTH) */
  nodeWidth?: number
}

export function computeGraphLayout<T extends GraphTaskLike>(tasks: T[], opts?: GraphLayoutOptions): GraphLayoutResult<T> {
  const nodeWidth = opts?.nodeWidth ?? GRAPH_VIEW.NODE_WIDTH
  // Partition into linked (have blocked_by or blocking) and unlinked
  const linked: T[] = []
  const unlinked: T[] = []

  for (const task of tasks) {
    const hasBlockedBy = task.blocked_by && task.blocked_by.length > 0
    const hasBlocking = task.blocking && task.blocking.length > 0
    if (hasBlockedBy || hasBlocking) {
      linked.push(task)
    } else {
      unlinked.push(task)
    }
  }

  if (linked.length === 0) {
    return { nodes: [], edges: [], unlinkedTasks: unlinked }
  }

  // Create dagre graph
  const g = new dagre.graphlib.Graph()
  g.setGraph({
    rankdir: 'LR',
    nodesep: GRAPH_VIEW.ROW_GAP,
    ranksep: GRAPH_VIEW.COLUMN_GAP,
    marginx: 40,
    marginy: 40,
  })
  g.setDefaultEdgeLabel(() => ({}))

  // Build a set of linked task IDs for quick lookup
  const linkedIds = new Set(linked.map(t => t.id))

  // Add nodes
  for (const task of linked) {
    g.setNode(task.id, {
      width: nodeWidth,
      height: GRAPH_VIEW.NODE_HEIGHT,
    })
  }

  // Add edges from blocked_by relationships (blocker → blocked)
  const edgeList: Edge[] = []
  for (const task of linked) {
    if (!task.blocked_by) continue
    for (const dep of task.blocked_by) {
      // Only add edge if both ends are in the linked set
      if (!linkedIds.has(dep.task_id)) continue
      g.setEdge(dep.task_id, task.id)
      edgeList.push({
        id: `e-${dep.task_id}-${task.id}`,
        source: dep.task_id,
        target: task.id,
        type: 'dependency',
        data: { done: dep.status === 'done' },
      })
    }
  }

  // Run dagre layout
  dagre.layout(g)

  // Convert dagre output to ReactFlow nodes
  // dagre places nodes at their center; ReactFlow uses top-left position
  const nodes: Node[] = linked.map(task => {
    const nodeData = g.node(task.id)
    return {
      id: task.id,
      type: 'task',
      position: {
        x: nodeData.x - nodeWidth / 2,
        y: nodeData.y - GRAPH_VIEW.NODE_HEIGHT / 2,
      },
      data: { task, nodeWidth },
    }
  })

  return { nodes, edges: edgeList, unlinkedTasks: unlinked }
}
