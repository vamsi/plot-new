// =============================================================================
// GRAPH VIEW — Dependency DAG layout using ReactFlow + dagre
// Click a task to highlight + open detail panel (managed by PlotPage).
// Hover previews the dependency chain transiently.
// Direction is color-coded: amber = upstream (blockers), blue = downstream (dependents).
//
// Performance: highlight state lives in an external store. Nodes/edges
// subscribe to their own state — hover only re-renders affected nodes,
// not the entire graph. Scales to 500+ tasks smoothly.
// =============================================================================

import { useMemo, useState, useCallback, useEffect } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  BackgroundVariant,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { cn } from '@/lib/utils'
import { useMobile } from '@/hooks/use-mobile'
import { ChevronDownIcon, ChevronUpIcon } from '@/components/icons'
import { computeGraphLayout } from './graph-layout'
import { GraphNode } from './graph-node'
import { GraphEdge } from './graph-edge'
import { GraphSvgDefs, GraphHighlightPanel } from './graph-defs'
import {
  GraphHighlightProvider,
  useHighlightSelectedId,
  useHighlightMode,
  useHasActiveHighlight,
  useHighlightActions,
} from './graph-highlight-context'
import { getStatusCSSColor } from '../shared/utils'
import { PRIORITY_COLORS } from '@/constants'
import type { LayoutProps } from '../shared/types'

/** Graph-specific props on top of shared LayoutProps */
interface GraphLayoutProps extends LayoutProps {
  /** Currently selected task ID (for panel sync with highlight store) */
  selectedTaskId?: string | null
  /** Callback when task is deselected (e.g., canvas click → close panel) */
  onTaskDeselect?: () => void
}

// Stable references — defined OUTSIDE the component to prevent re-registration
const nodeTypes = { task: GraphNode }
const edgeTypes = { dependency: GraphEdge }
const proOptions = { hideAttribution: true }

/** Inner component that consumes the highlight context */
function GraphViewInner({
  tasks,
  onTaskClick,
  selectedTaskId,
  onTaskDeselect,
}: GraphLayoutProps) {
  const isMobile = useMobile()
  const [unlinkedExpanded, setUnlinkedExpanded] = useState(false)

  // Subscribe to specific slices — only re-renders GraphView when these change
  const selectedId = useHighlightSelectedId()
  const [highlightMode, setHighlightMode] = useHighlightMode()
  const hasActiveHighlight = useHasActiveHighlight()
  const { forceSelect } = useHighlightActions()

  // Sync external panel state → highlight store
  useEffect(() => {
    forceSelect(selectedTaskId ?? null)
  }, [selectedTaskId, forceSelect])

  // Compute layout — only recomputed when tasks or viewport change
  const nodeWidth = isMobile ? 180 : undefined
  const { nodes, edges, unlinkedTasks } = useMemo(() => {
    return computeGraphLayout(tasks, { nodeWidth })
  }, [tasks, nodeWidth])

  const hasLinkedTasks = nodes.length > 0

  const toggleUnlinked = useCallback(() => {
    setUnlinkedExpanded(prev => !prev)
  }, [])

  // Click on any part of a node → highlight + open panel
  const handleNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    forceSelect(node.id)
    onTaskClick(node.id)
  }, [forceSelect, onTaskClick])

  // Click on canvas background → deselect + close panel
  const handlePaneClick = useCallback(() => {
    forceSelect(null)
    onTaskDeselect?.()
  }, [forceSelect, onTaskDeselect])

  return (
    <div className="h-full flex flex-col">
      <div className={cn('flex-1 min-h-0', !hasLinkedTasks && 'flex items-center justify-center')}>
        {hasLinkedTasks ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            fitView
            minZoom={0.1}
            maxZoom={2}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            onNodeClick={handleNodeClick}
            onPaneClick={handlePaneClick}
            proOptions={proOptions}
          >
            <GraphSvgDefs />
            <Background variant={BackgroundVariant.Dots} gap={20} size={1} className="!bg-background-secondary" />
            <Controls showInteractive={false} position={isMobile ? 'top-left' : undefined} />
            <GraphHighlightPanel
              highlightMode={highlightMode}
              onHighlightModeChange={setHighlightMode}
              hasActiveHighlight={hasActiveHighlight}
            />
          </ReactFlow>
        ) : (
          <div className="text-center px-6">
            <p className="text-muted-foreground text-sm">
              No dependencies yet — add blockers between tasks to see the graph
            </p>
          </div>
        )}
      </div>

      {/* Unlinked tasks tray */}
      {unlinkedTasks.length > 0 && (
        <div className="border-t border-border bg-background flex-shrink-0">
          <button
            onClick={toggleUnlinked}
            className="w-full flex items-center gap-2 px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {unlinkedExpanded ? <ChevronDownIcon size={14} /> : <ChevronUpIcon size={14} />}
            <span>{unlinkedTasks.length} task{unlinkedTasks.length !== 1 ? 's' : ''} without dependencies</span>
          </button>
          {unlinkedExpanded && (
            <div className="px-4 pb-3 flex flex-wrap gap-2 max-h-48 overflow-y-auto">
              {unlinkedTasks.map(task => (
                <button
                  key={task.id}
                  onClick={() => { forceSelect(task.id); onTaskClick(task.id) }}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-border bg-background hover:bg-muted text-sm transition-colors cursor-pointer',
                    selectedId === task.id && 'ring-2 ring-primary',
                  )}
                  style={{ borderLeftColor: getStatusCSSColor(task.status), borderLeftWidth: 3 }}
                >
                  {task.priority && (
                    <span className={cn('w-1.5 h-1.5 rounded-full flex-shrink-0', PRIORITY_COLORS[task.priority])} />
                  )}
                  <span className="truncate max-w-[200px]">{task.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Outer wrapper that provides the highlight store context */
export function GraphView(props: GraphLayoutProps) {
  return (
    <GraphHighlightProvider tasks={props.tasks}>
      <GraphViewInner {...props} />
    </GraphHighlightProvider>
  )
}
