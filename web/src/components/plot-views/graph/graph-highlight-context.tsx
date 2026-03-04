// =============================================================================
// GRAPH HIGHLIGHT CONTEXT — React bindings for the external highlight store
//
// The store instance goes in context (stable reference, never triggers
// re-renders). Individual nodes/edges subscribe to their OWN state via
// useSyncExternalStore — only components whose state actually changed re-render.
//
// Hover: store.setHovered(id) → ~5-10 nodes re-render (not all N)
// Click: store.forceSelect(id) → same, plus PlotPage opens the detail panel
// =============================================================================

import { createContext, useContext, useRef, useCallback, useSyncExternalStore, type ReactNode } from 'react'
import { HighlightStore, type HighlightState, type HighlightMode } from './graph-highlight-store'
import type { GraphTaskLike } from './graph-layout'

// Re-export types for convenience
export type { HighlightState, HighlightMode }

// --- Context ---

const StoreContext = createContext<HighlightStore | null>(null)

function useStore(): HighlightStore {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useStore must be used within GraphHighlightProvider')
  return store
}

// --- Provider ---

export function GraphHighlightProvider({ tasks, children }: { tasks: GraphTaskLike[]; children: ReactNode }) {
  const storeRef = useRef<HighlightStore>(null)
  if (!storeRef.current) {
    storeRef.current = new HighlightStore()
  }
  const store = storeRef.current

  // Sync tasks into the store. We track the previous reference to avoid
  // redundant rebuilds. This runs during render (synchronous) so children
  // always see up-to-date adjacency data on their first render.
  const prevTasksRef = useRef<GraphTaskLike[]>(null)
  if (prevTasksRef.current !== tasks) {
    prevTasksRef.current = tasks
    store.setTasks(tasks)
  }

  return (
    <StoreContext.Provider value={store}>
      {children}
    </StoreContext.Provider>
  )
}

// --- Per-node subscription (only re-renders when THIS node's state changes) ---

export function useNodeHighlight(nodeId: string): HighlightState {
  const store = useStore()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const getSnapshot = useCallback(() => store.getNodeState(nodeId), [store, nodeId])
  return useSyncExternalStore(store.subscribe, getSnapshot)
}

// --- Per-edge subscription (only re-renders when THIS edge's state changes) ---

export function useEdgeHighlight(edgeId: string): HighlightState {
  const store = useStore()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const getSnapshot = useCallback(() => store.getEdgeState(edgeId), [store, edgeId])
  return useSyncExternalStore(store.subscribe, getSnapshot)
}

// --- GraphView-level subscriptions (for drawer, toggle, legend) ---

export function useHighlightSelectedId(): string | null {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, store.getSelectedId)
}

export function useHighlightMode(): [HighlightMode, (mode: HighlightMode) => void] {
  const store = useStore()
  const mode = useSyncExternalStore(store.subscribe, store.getHighlightMode)
  return [mode, store.setHighlightMode]
}

export function useHasActiveHighlight(): boolean {
  const store = useStore()
  return useSyncExternalStore(store.subscribe, store.getHasActiveHighlight)
}

// --- Imperative actions (stable references, never cause parent re-renders) ---

export function useHighlightActions() {
  const store = useStore()
  return { onHover: store.setHovered, onSelect: store.setSelected, forceSelect: store.forceSelect }
}
