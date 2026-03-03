// =============================================================================
// GRAPH EDGE — Custom ReactFlow edge component (dependency arrow)
//
// Subscribes to highlight store for its own state via useSyncExternalStore.
// Only re-renders when THIS edge's highlight state changes.
//
// Direction coloring (relative to the active/selected task):
//   upstream  → amber stroke  — edge leads TO the selected task (blocker)
//   downstream → blue stroke  — edge leads FROM the selected task (dependent)
//   normal    → muted gradient
//   dimmed    → nearly invisible
// =============================================================================

import { memo } from 'react'
import { getBezierPath, type EdgeProps } from '@xyflow/react'
import { useEdgeHighlight } from './graph-highlight-context'

interface GraphEdgeData {
  done: boolean
}

// Color constants
const UPSTREAM_COLOR = '#f59e0b'   // amber-500
const DOWNSTREAM_COLOR = '#3b82f6' // blue-500

function GraphEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const { done } = (data ?? {}) as unknown as GraphEdgeData
  const highlightState = useEdgeHighlight(id)

  const [path] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  })

  const isHighlighted = highlightState === 'upstream' || highlightState === 'downstream'
  const isDimmed = highlightState === 'dimmed'

  const strokeColor = highlightState === 'upstream'
    ? UPSTREAM_COLOR
    : highlightState === 'downstream'
      ? DOWNSTREAM_COLOR
      : 'url(#graph-dep-gradient)'

  const markerEnd = highlightState === 'upstream'
    ? 'url(#graph-dep-arrow-upstream)'
    : highlightState === 'downstream'
      ? 'url(#graph-dep-arrow-downstream)'
      : 'url(#graph-dep-arrow)'

  const haloColor = highlightState === 'upstream'
    ? `${UPSTREAM_COLOR}15`
    : highlightState === 'downstream'
      ? `${DOWNSTREAM_COLOR}15`
      : undefined

  return (
    <g style={{ transition: 'opacity 200ms', opacity: isDimmed ? 0.04 : 1 }}>
      {/* Halo — wider when highlighted for glow effect */}
      <path
        d={path}
        className={!haloColor ? 'stroke-background/80' : undefined}
        stroke={haloColor}
        strokeWidth={isHighlighted ? 6 : 3.25}
        fill="none"
      />
      {/* Main stroke */}
      <path
        d={path}
        stroke={strokeColor}
        strokeWidth={isHighlighted ? 2.4 : 1.7}
        strokeLinecap="round"
        fill="none"
        strokeDasharray={done ? '4 4' : undefined}
        opacity={done && !isHighlighted ? 0.55 : 1}
        markerEnd={markerEnd}
      />
    </g>
  )
}

export const GraphEdge = memo(GraphEdgeComponent)
