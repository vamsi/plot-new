// =============================================================================
// GRAPH NODE — Custom ReactFlow node component (task card)
//
// Subscribes to highlight store for its own state via useSyncExternalStore.
// Only re-renders when THIS node's highlight state changes — not when other
// nodes change. This keeps hover performance O(affected nodes) not O(total).
//
// Direction coloring:
//   active (selected)  → primary ring
//   upstream (blocker)  → amber ring   — "blocks the selected task"
//   downstream (dep)    → blue ring    — "depends on the selected task"
//
// Two variants:
//   GraphNode         — shows task.key (authenticated views)
//   ReadOnlyGraphNode — shows status label (public/shared views)
// =============================================================================

import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { cn } from '@/lib/utils'
import { getStatusCSSColor } from '../shared/utils'
import { getStatusConfig } from '../shared/constants'
import { PRIORITY_COLORS } from '@/constants'
import { useNodeHighlight, useHighlightActions } from './graph-highlight-context'

// =============================================================================
// BASE NODE — shared card shell for both variants
// =============================================================================

interface GraphNodeBaseProps {
  id: string
  task: { id: string; status: string; priority?: string | null; title: string }
  subtitle: string
  nodeWidth?: number
}

function GraphNodeBase({ id, task, subtitle, nodeWidth }: GraphNodeBaseProps) {
  const width = nodeWidth ?? 240
  const highlightState = useNodeHighlight(id)
  const { onHover } = useHighlightActions()

  return (
    <div
      className={cn(
        'h-[72px] bg-background rounded-lg border border-border shadow-sm cursor-pointer',
        'transition-all duration-200 hover:shadow-md',
        highlightState === 'active' && 'ring-2 ring-primary shadow-md',
        highlightState === 'upstream' && 'ring-2 ring-amber-400/60 shadow-sm',
        highlightState === 'downstream' && 'ring-2 ring-blue-400/60 shadow-sm',
        highlightState === 'dimmed' && 'opacity-[0.08]',
      )}
      style={{ width, borderLeftColor: getStatusCSSColor(task.status), borderLeftWidth: 3 }}
      onMouseEnter={() => onHover(task.id)}
      onMouseLeave={() => onHover(null)}
    >
      {/* Handles are purely visual — pointer-events:none so they never eat clicks */}
      <Handle type="target" position={Position.Left} className="!w-2 !h-2 !bg-muted-foreground/40 !border-none !pointer-events-none" />
      <Handle type="source" position={Position.Right} className="!w-2 !h-2 !bg-muted-foreground/40 !border-none !pointer-events-none" />

      <div className="px-3 py-2 h-full flex flex-col justify-center gap-0.5 overflow-hidden">
        <div className="flex items-center gap-1.5">
          {task.priority && (
            <span className={cn('w-2 h-2 rounded-full flex-shrink-0', PRIORITY_COLORS[task.priority])} />
          )}
          <span className="text-sm font-medium text-foreground line-clamp-2 leading-tight">
            {task.title}
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground truncate">{subtitle}</span>
      </div>
    </div>
  )
}

// =============================================================================
// AUTHENTICATED NODE — shows task key as subtitle
// =============================================================================

function GraphNodeComponent({ id, data }: NodeProps) {
  const { task, nodeWidth } = data as unknown as { task: { id: string; status: string; priority?: string | null; title: string; key?: string }; nodeWidth?: number }
  return <GraphNodeBase id={id} task={task} subtitle={task.key ?? ''} nodeWidth={nodeWidth} />
}

export const GraphNode = memo(GraphNodeComponent)

// =============================================================================
// READ-ONLY NODE — shows status label as subtitle (for public/shared views)
// =============================================================================

function ReadOnlyGraphNodeComponent({ id, data }: NodeProps) {
  const { task, nodeWidth } = data as unknown as { task: { id: string; status: string; priority?: string | null; title: string }; nodeWidth?: number }
  return <GraphNodeBase id={id} task={task} subtitle={getStatusConfig(task.status).label} nodeWidth={nodeWidth} />
}

export const ReadOnlyGraphNode = memo(ReadOnlyGraphNodeComponent)
