// =============================================================================
// GRAPH DEFS — Shared SVG defs (gradients, markers) and highlight mode panel
// Used by both GraphView (authenticated) and ReadOnlyGraphView (public).
// =============================================================================

import { Panel } from '@xyflow/react'
import { cn } from '@/lib/utils'
import type { HighlightMode } from './graph-highlight-store'

// =============================================================================
// SVG DEFS — gradient + arrowhead markers for dependency edges
// =============================================================================

export function GraphSvgDefs() {
  return (
    <svg>
      <defs>
        <linearGradient id="graph-dep-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" className="text-muted-foreground/55" stopColor="currentColor" />
          <stop offset="100%" className="text-muted-foreground/35" stopColor="currentColor" />
        </linearGradient>
        {/* Default muted arrowhead */}
        <marker
          id="graph-dep-arrow"
          markerWidth="7"
          markerHeight="5"
          refX="6.5"
          refY="2.5"
          orient="auto"
        >
          <path d="M 0 0 L 7 2.5 L 0 5 Z" className="fill-muted-foreground/50" />
        </marker>
        {/* Upstream arrowhead — amber */}
        <marker
          id="graph-dep-arrow-upstream"
          markerWidth="9"
          markerHeight="7"
          refX="8.5"
          refY="3.5"
          orient="auto"
        >
          <path d="M 0 0 L 9 3.5 L 0 7 Z" fill="#f59e0b" />
        </marker>
        {/* Downstream arrowhead — blue */}
        <marker
          id="graph-dep-arrow-downstream"
          markerWidth="9"
          markerHeight="7"
          refX="8.5"
          refY="3.5"
          orient="auto"
        >
          <path d="M 0 0 L 9 3.5 L 0 7 Z" fill="#3b82f6" />
        </marker>
      </defs>
    </svg>
  )
}

// =============================================================================
// HIGHLIGHT PANEL — mode toggle (Direct / Full Chain) + direction legend
// =============================================================================

interface GraphHighlightPanelProps {
  highlightMode: HighlightMode
  onHighlightModeChange: (mode: HighlightMode) => void
  hasActiveHighlight: boolean
}

export function GraphHighlightPanel({
  highlightMode,
  onHighlightModeChange,
  hasActiveHighlight,
}: GraphHighlightPanelProps) {
  return (
    <Panel position="top-left">
      <div className="flex flex-col gap-2">
        {/* Mode toggle */}
        <div className="flex bg-background border border-border rounded-lg shadow-sm overflow-hidden text-xs">
          <button
            onClick={() => onHighlightModeChange('direct')}
            className={cn(
              'px-2.5 py-1.5 transition-colors',
              highlightMode === 'direct'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            Direct
          </button>
          <button
            onClick={() => onHighlightModeChange('chain')}
            className={cn(
              'px-2.5 py-1.5 transition-colors',
              highlightMode === 'chain'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            Full Chain
          </button>
        </div>

        {/* Direction legend — only visible when a task is highlighted */}
        {hasActiveHighlight && (
          <div className="flex flex-col gap-1 bg-background/90 backdrop-blur-sm border border-border rounded-lg shadow-sm px-2.5 py-2 text-[11px]">
            <div className="flex items-center gap-2">
              <span className="w-5 h-0.5 rounded-full bg-amber-500" />
              <span className="text-muted-foreground">Blocks this</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-5 h-0.5 rounded-full bg-blue-500" />
              <span className="text-muted-foreground">Blocked by this</span>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
