// =============================================================================
// DEPENDENCY ARROWS — SVG overlay for timeline dependency visualization
// Show-on-demand: hidden by default, appears on task hover with directional
// color coding (amber = blocking, blue = blocked by).
// =============================================================================

import { useMemo } from 'react'
import type { Task } from '@/types'
import type { TaskGroup } from '../shared'
import { taskToDayRange, dayRangeToPixels } from './timeline-utils'
import { TIMELINE_CONFIG } from './timeline-types'

// Shared dependency-arrow palette (also used by timeline-bar dots)
export const DEP_COLOR_BLOCKING = '#f59e0b' // amber-500 — outgoing
export const DEP_COLOR_BLOCKED = '#3b82f6'  // blue-500  — incoming

interface DependencyArrowsProps {
  groups: TaskGroup[]
  tasks: Task[]
  anchor: Date
  viewStartDay: number
  dayWidth: number
  hoveredTaskId: string | null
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
  const absDx = Math.abs(dx)
  const absDy = Math.abs(toY - fromY)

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
  hoveredTaskId,
}: DependencyArrowsProps) {
  const { rowHeight } = TIMELINE_CONFIG

  // Geometry memo — stable across hover changes
  const allArrows = useMemo(() => {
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

  // Filter + tag direction (cheap, re-runs on hover change only)
  const visible = useMemo(() => {
    if (!hoveredTaskId) return []
    return allArrows
      .filter(a => a.fromTaskId === hoveredTaskId || a.toTaskId === hoveredTaskId)
      .map(a => ({
        ...a,
        direction: (a.toTaskId === hoveredTaskId ? 'blocked_by' : 'blocking') as 'blocking' | 'blocked_by',
      }))
  }, [allArrows, hoveredTaskId])

  if (visible.length === 0) return null

  return (
    <svg
      className="absolute inset-0 pointer-events-none z-[3]"
      style={{ overflow: 'visible' }}
    >
      <defs>
        {/* Amber arrow marker — blocking (outgoing from hovered) */}
        <marker
          id="dep-arrow-blocking"
          markerWidth="9"
          markerHeight="7"
          refX="8.5"
          refY="3.5"
          orient="auto"
        >
          <path d="M 0 0 L 9 3.5 L 0 7 Z" fill={DEP_COLOR_BLOCKING} />
        </marker>
        {/* Blue arrow marker — blocked by (incoming to hovered) */}
        <marker
          id="dep-arrow-blocked"
          markerWidth="9"
          markerHeight="7"
          refX="8.5"
          refY="3.5"
          orient="auto"
        >
          <path d="M 0 0 L 9 3.5 L 0 7 Z" fill={DEP_COLOR_BLOCKED} />
        </marker>
      </defs>

      {visible.map(({ key, fromX, fromY, toX, toY, done, direction }) => {
        const path = buildArrowPath(fromX, fromY, toX, toY)
        const color = direction === 'blocking' ? DEP_COLOR_BLOCKING : DEP_COLOR_BLOCKED
        const haloColor = direction === 'blocking' ? `${DEP_COLOR_BLOCKING}15` : `${DEP_COLOR_BLOCKED}15`
        const marker = direction === 'blocking' ? 'url(#dep-arrow-blocking)' : 'url(#dep-arrow-blocked)'

        return (
          <g key={key}>
            {/* Subtle colored halo for glow effect */}
            <path d={path} stroke={haloColor} strokeWidth={6} fill="none" />
            {/* Main bezier curve */}
            <path
              d={path}
              stroke={color}
              strokeWidth={2.2}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={done ? '4 4' : undefined}
              opacity={done ? 0.6 : 0.85}
              markerEnd={marker}
            />
          </g>
        )
      })}
    </svg>
  )
}
