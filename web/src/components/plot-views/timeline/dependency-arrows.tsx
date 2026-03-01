// =============================================================================
// DEPENDENCY ARROWS — SVG overlay for timeline dependency visualization
// Draws curved bezier arrows from blocker's right edge to blocked task's left edge
// =============================================================================

import { useMemo } from 'react'
import type { Task } from '@/types'
import type { TaskGroup } from '../shared'
import { taskToDayRange, dayRangeToPixels } from './timeline-utils'
import { TIMELINE_CONFIG } from './timeline-types'

interface DependencyArrowsProps {
  groups: TaskGroup[]
  tasks: Task[]
  anchor: Date
  viewStartDay: number
  dayWidth: number
}

interface ArrowData {
  key: string
  fromTaskId: string
  toTaskId: string
  fromX: number
  fromY: number
  toX: number
  toY: number
  done: boolean
}

function distributeLaneOffsets(items: ArrowData[], by: 'source' | 'target'): Map<string, number> {
  const buckets = new Map<string, ArrowData[]>()

  for (const item of items) {
    const bucketKey = by === 'source' ? item.fromTaskId : item.toTaskId
    const bucket = buckets.get(bucketKey)
    if (bucket) {
      bucket.push(item)
    } else {
      buckets.set(bucketKey, [item])
    }
  }

  const offsets = new Map<string, number>()
  for (const bucket of buckets.values()) {
    const sorted = [...bucket].sort((a, b) =>
      by === 'source'
        ? (a.toY - b.toY) || (a.toX - b.toX)
        : (a.fromY - b.fromY) || (a.fromX - b.fromX)
    )
    const center = (sorted.length - 1) / 2
    sorted.forEach((item, i) => {
      offsets.set(item.key, (i - center) * 3)
    })
  }

  return offsets
}

function buildArrowPath(fromX: number, fromY: number, toX: number, toY: number): string {
  const dx = toX - fromX
  const dy = toY - fromY
  const absDx = Math.abs(dx)
  const absDy = Math.abs(dy)

  if (dx >= 18) {
    const cpX = Math.min(120, Math.max(28, absDx * 0.35))
    const cpY = Math.min(16, absDy * 0.18)
    return `M ${fromX} ${fromY} C ${fromX + cpX} ${fromY + cpY}, ${toX - cpX} ${toY - cpY}, ${toX} ${toY}`
  }

  // If dependency is visually "backward", bend outward to the right for readability.
  const loopX = fromX + Math.min(90, Math.max(36, 42 + absDy * 0.2))
  return `M ${fromX} ${fromY} C ${loopX} ${fromY}, ${loopX} ${toY}, ${toX} ${toY}`
}

export function DependencyArrows({
  groups,
  tasks,
  anchor,
  viewStartDay,
  dayWidth,
}: DependencyArrowsProps) {
  const { rowHeight } = TIMELINE_CONFIG

  // Build task position map: taskId → { left, right, centerY }
  const arrows = useMemo(() => {
    const isNoneGrouping = groups.length === 1 && groups[0].id === '__all__'

    // Build row index for each task (accounts for group headers)
    const taskPositions = new Map<string, { left: number; right: number; centerY: number }>()

    let rowIdx = 0
    for (const group of groups) {
      if (!isNoneGrouping) rowIdx++ // group header row

      for (const task of group.tasks) {
        const range = taskToDayRange(task, anchor)
        if (range) {
          const { left, width } = dayRangeToPixels(range, viewStartDay, dayWidth)
          taskPositions.set(task.id, {
            left,
            right: left + width,
            centerY: rowIdx * rowHeight + rowHeight / 2,
          })
        }
        rowIdx++
      }
    }

    // Build arrows from blocked_by relationships
    const raw: ArrowData[] = []
    for (const task of tasks) {
      if (!task.blocked_by) continue
      for (const dep of task.blocked_by) {
        const from = taskPositions.get(dep.task_id) // blocker
        const to = taskPositions.get(task.id) // blocked
        if (!from || !to) continue

        raw.push({
          key: `${dep.task_id}-${task.id}`,
          fromTaskId: dep.task_id,
          toTaskId: task.id,
          fromX: from.right,
          fromY: from.centerY,
          toX: to.left,
          toY: to.centerY,
          done: dep.status === 'done',
        })
      }
    }

    const sourceOffsets = distributeLaneOffsets(raw, 'source')
    const targetOffsets = distributeLaneOffsets(raw, 'target')

    return raw.map((arrow) => ({
      ...arrow,
      fromY: arrow.fromY + (sourceOffsets.get(arrow.key) ?? 0),
      toY: arrow.toY + (targetOffsets.get(arrow.key) ?? 0),
    }))
  }, [groups, tasks, anchor, viewStartDay, dayWidth, rowHeight])

  if (arrows.length === 0) return null

  return (
    <svg
      className="absolute inset-0 pointer-events-none z-[3]"
      style={{ overflow: 'visible' }}
    >
      <defs>
        <linearGradient id="dep-arrow-stroke" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" className="text-muted-foreground/55" stopColor="currentColor" />
          <stop offset="100%" className="text-muted-foreground/35" stopColor="currentColor" />
        </linearGradient>
        <marker
          id="dep-arrow"
          markerWidth="7"
          markerHeight="5"
          refX="6.5"
          refY="2.5"
          orient="auto"
        >
          <path d="M 0 0 L 7 2.5 L 0 5 Z" className="fill-muted-foreground/50" />
        </marker>
      </defs>

      {arrows.map(({ key, fromX, fromY, toX, toY, done }) => {
        const path = buildArrowPath(fromX, fromY, toX, toY)

        return (
          <g key={key}>
            {/* soft halo to keep connectors legible over grid lines */}
            <path d={path} className="stroke-background/80" strokeWidth={3.25} fill="none" />
            <path
              d={path}
              stroke="url(#dep-arrow-stroke)"
              strokeWidth={1.7}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={done ? '4 4' : undefined}
              opacity={done ? 0.55 : 0.95}
              markerEnd="url(#dep-arrow)"
            />
          </g>
        )
      })}
    </svg>
  )
}
