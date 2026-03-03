// =============================================================================
// GRAPH VIEW — Dependency DAG layout using ReactFlow + dagre
// Click a task to lock highlight + open detail drawer on the right.
// Hover previews the dependency chain transiently.
// Direction is color-coded: amber = upstream (blockers), blue = downstream (dependents).
//
// Performance: highlight state lives in an external store. Nodes/edges
// subscribe to their own state — hover only re-renders affected nodes,
// not the entire graph. Scales to 500+ tasks smoothly.
// =============================================================================

import { useMemo, useState, useCallback } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  BackgroundVariant,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { cn } from '@/lib/utils'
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
import { GraphTaskDrawer } from './graph-task-drawer'
import { getStatusCSSColor } from '../shared/utils'
import { PRIORITY_COLORS } from '@/constants'
import type { LayoutProps } from '../shared/types'

// Stable references — defined OUTSIDE the component to prevent re-registration
const nodeTypes = { task: GraphNode }
const edgeTypes = { dependency: GraphEdge }
const proOptions = { hideAttribution: true }

/** Inner component that consumes the highlight context */
function GraphViewInner({
  tasks,
  onTaskClick,
  plotId,
  propertyDefinitions,
  onPropertyValueChange,
  onTaskUpdate,
  collaborators,
}: LayoutProps) {
  const [unlinkedExpanded, setUnlinkedExpanded] = useState(false)

  // Subscribe to specific slices — only re-renders GraphView when these change
  const selectedId = useHighlightSelectedId()
  const [highlightMode, setHighlightMode] = useHighlightMode()
  const hasActiveHighlight = useHasActiveHighlight()
  const { onSelect } = useHighlightActions()

  // Compute layout — only recomputed when tasks change
  const { nodes, edges, unlinkedTasks } = useMemo(() => {
    return computeGraphLayout(tasks)
  }, [tasks])

  const hasLinkedTasks = nodes.length > 0

  const toggleUnlinked = useCallback(() => {
    setUnlinkedExpanded(prev => !prev)
  }, [])

  // Click on any part of a node → select it (handled by ReactFlow, not the node component)
  const handleNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    onSelect(node.id)
  }, [onSelect])

  // Click on canvas background → deselect
  const handlePaneClick = useCallback(() => {
    onSelect(null)
  }, [onSelect])

  const selectedTask = selectedId ? tasks.find(t => t.id === selectedId) ?? null : null
  const drawerOpen = selectedTask !== null

  return (
    <div className="h-full flex">
      {/* Graph canvas — shrinks when drawer is open */}
      <div className="flex-1 min-w-0 flex flex-col">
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
              <Controls showInteractive={false} />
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
                    onClick={() => onSelect(task.id)}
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

      {/* Task detail drawer — slides in from the right */}
      {drawerOpen && (
        <GraphTaskDrawer
          task={selectedTask}
          onClose={handlePaneClick}
          onOpenFullDetail={onTaskClick}
          onTaskClick={(taskId) => onSelect(taskId)}
          onTaskUpdate={onTaskUpdate}
          propertyDefinitions={propertyDefinitions}
          onPropertyValueChange={onPropertyValueChange}
          plotId={plotId}
          collaborators={collaborators}
        />
      )}
    </div>
  )
}

/** Outer wrapper that provides the highlight store context */
export function GraphView(props: LayoutProps) {
  return (
    <GraphHighlightProvider tasks={props.tasks}>
      <GraphViewInner {...props} />
    </GraphHighlightProvider>
  )
}
