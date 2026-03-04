// =============================================================================
// READ-ONLY GRAPH VIEW — dependency DAG for shared/public plot pages
// Reuses the same dagre layout, ReactFlow rendering, and highlight store
// as the editable graph view — but without the edit drawer or task mutations.
// Click a task → opens an inline side-panel drawer alongside the graph.
// =============================================================================

import { useMemo, useCallback } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  type Node,
  BackgroundVariant,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { cn } from '@/lib/utils'
import { computeGraphLayout } from '@/components/plot-views/graph/graph-layout'
import { ReadOnlyGraphNode } from '@/components/plot-views/graph/graph-node'
import { GraphEdge } from '@/components/plot-views/graph/graph-edge'
import { GraphSvgDefs, GraphHighlightPanel } from '@/components/plot-views/graph/graph-defs'
import {
  GraphHighlightProvider,
  useHighlightMode,
  useHasActiveHighlight,
  useHighlightActions,
  useHighlightSelectedId,
} from '@/components/plot-views/graph/graph-highlight-context'
import { ReadOnlyGraphTaskDrawer } from './read-only-task-detail'
import type { ReadOnlyViewProps } from './read-only-views'

// =============================================================================
// Stable refs outside component
// =============================================================================

const nodeTypes = { task: ReadOnlyGraphNode }
const edgeTypes = { dependency: GraphEdge }
const proOptions = { hideAttribution: true }

// =============================================================================
// INNER VIEW (consumes highlight context)
// =============================================================================

function ReadOnlyGraphInner({ tasks, propertyDefinitions, artifacts = [] }: ReadOnlyViewProps) {
  const [highlightMode, setHighlightMode] = useHighlightMode()
  const hasActiveHighlight = useHasActiveHighlight()
  const { onSelect } = useHighlightActions()
  const selectedId = useHighlightSelectedId()

  const { nodes, edges } = useMemo(() => {
    return computeGraphLayout(tasks)
  }, [tasks])

  const hasLinkedTasks = nodes.length > 0

  const selectedTask = useMemo(() => {
    if (!selectedId) return null
    return tasks.find(t => t.id === selectedId) ?? null
  }, [selectedId, tasks])

  const handleNodeClick = useCallback((_event: React.MouseEvent, node: Node) => {
    onSelect(node.id)
  }, [onSelect])

  const handlePaneClick = useCallback(() => {
    onSelect(null)
  }, [onSelect])

  return (
    <div className="h-full flex">
      {/* Graph canvas — shrinks when drawer is open */}
      <div className={cn('flex-1 min-w-0', !hasLinkedTasks && 'flex items-center justify-center')}>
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
              No dependencies between tasks in this view
            </p>
          </div>
        )}
      </div>

      {/* Inline task detail drawer */}
      {selectedTask && (
        <ReadOnlyGraphTaskDrawer
          task={selectedTask}
          artifacts={artifacts}
          propertyDefinitions={propertyDefinitions}
          onClose={handlePaneClick}
        />
      )}
    </div>
  )
}

// =============================================================================
// EXPORTED COMPONENT — wraps with highlight provider
// =============================================================================

export function ReadOnlyGraphView(props: ReadOnlyViewProps) {
  return (
    <GraphHighlightProvider tasks={props.tasks}>
      <ReadOnlyGraphInner {...props} />
    </GraphHighlightProvider>
  )
}
