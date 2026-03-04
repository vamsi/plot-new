// =============================================================================
// GRAPH HIGHLIGHT STORE — external store for highlight state
//
// All highlight state lives here, OUTSIDE React. Nodes/edges subscribe to
// their own state via useSyncExternalStore. When you hover a node, only
// the ~5-10 nodes whose state actually changed re-render — not all N nodes.
//
// Direction coloring:
//   'active'     = the selected/hovered task itself
//   'upstream'   = blocker (must be done first)  → amber
//   'downstream' = depends on this task (after)  → blue
// =============================================================================

export type HighlightState = 'normal' | 'active' | 'upstream' | 'downstream' | 'dimmed'
export type HighlightMode = 'direct' | 'chain'

type Listener = () => void

interface TaskDep {
  task_id: string
  status?: string
}

interface TaskLike {
  id: string
  blocked_by?: TaskDep[] | null
}

export class HighlightStore {
  // --- Internal state ---
  private _hoveredId: string | null = null
  private _selectedId: string | null = null
  private _highlightMode: HighlightMode = 'direct'
  private _upstreamMap = new Map<string, string[]>()
  private _downstreamMap = new Map<string, string[]>()

  // --- Computed highlight sets ---
  private _activeId: string | null = null
  private _upNodes = new Set<string>()
  private _downNodes = new Set<string>()
  private _upEdges = new Set<string>()
  private _downEdges = new Set<string>()

  // --- Subscription ---
  private _listeners = new Set<Listener>()

  subscribe = (listener: Listener): (() => void) => {
    this._listeners.add(listener)
    return () => { this._listeners.delete(listener) }
  }

  private _notify() {
    for (const l of this._listeners) l()
  }

  // --- Recompute highlight sets from current state ---
  private _recompute() {
    this._activeId = this._selectedId ?? this._hoveredId

    this._upNodes = new Set()
    this._downNodes = new Set()
    this._upEdges = new Set()
    this._downEdges = new Set()

    const activeId = this._activeId
    if (!activeId) {
      this._notify()
      return
    }

    if (this._highlightMode === 'direct') {
      const blockers = this._upstreamMap.get(activeId)
      if (blockers) {
        for (const b of blockers) {
          this._upNodes.add(b)
          this._upEdges.add(`e-${b}-${activeId}`)
        }
      }
      const blocked = this._downstreamMap.get(activeId)
      if (blocked) {
        for (const b of blocked) {
          this._downNodes.add(b)
          this._downEdges.add(`e-${activeId}-${b}`)
        }
      }
    } else {
      // BFS upstream — all ancestors
      const upQueue = [activeId]
      const visited = new Set([activeId])
      while (upQueue.length > 0) {
        const current = upQueue.shift()!
        const blockers = this._upstreamMap.get(current)
        if (blockers) {
          for (const b of blockers) {
            this._upEdges.add(`e-${b}-${current}`)
            if (!visited.has(b)) {
              visited.add(b)
              this._upNodes.add(b)
              upQueue.push(b)
            }
          }
        }
      }

      // BFS downstream — all descendants
      const downQueue = [activeId]
      const downVisited = new Set([activeId])
      while (downQueue.length > 0) {
        const current = downQueue.shift()!
        const blocked = this._downstreamMap.get(current)
        if (blocked) {
          for (const b of blocked) {
            this._downEdges.add(`e-${current}-${b}`)
            if (!downVisited.has(b)) {
              downVisited.add(b)
              this._downNodes.add(b)
              downQueue.push(b)
            }
          }
        }
      }
    }

    this._notify()
  }

  // --- Public setters ---

  setHovered = (id: string | null) => {
    if (id === this._hoveredId) return
    this._hoveredId = id
    this._recompute()
  }

  setSelected = (id: string | null) => {
    const newId = this._selectedId === id ? null : id
    if (newId === this._selectedId) return
    this._selectedId = newId
    this._recompute()
  }

  /** Non-toggling setter for external sync (e.g. PlotPage panel switching tasks) */
  forceSelect = (id: string | null) => {
    if (id === this._selectedId) return
    this._selectedId = id
    this._recompute()
  }

  setHighlightMode = (mode: HighlightMode) => {
    if (mode === this._highlightMode) return
    this._highlightMode = mode
    this._recompute()
  }

  /** Rebuild adjacency maps from task array. Called when tasks change. */
  setTasks = (tasks: TaskLike[]) => {
    const upstream = new Map<string, string[]>()
    const downstream = new Map<string, string[]>()

    for (const task of tasks) {
      if (task.blocked_by) {
        for (const dep of task.blocked_by) {
          const existing = upstream.get(task.id)
          if (existing) existing.push(dep.task_id)
          else upstream.set(task.id, [dep.task_id])

          const downExisting = downstream.get(dep.task_id)
          if (downExisting) downExisting.push(task.id)
          else downstream.set(dep.task_id, [task.id])
        }
      }
    }

    this._upstreamMap = upstream
    this._downstreamMap = downstream
    this._recompute()
  }

  // --- Public getters (used as useSyncExternalStore snapshots) ---

  getNodeState = (nodeId: string): HighlightState => {
    if (!this._activeId) return 'normal'
    if (nodeId === this._activeId) return 'active'
    if (this._upNodes.has(nodeId)) return 'upstream'
    if (this._downNodes.has(nodeId)) return 'downstream'
    return 'dimmed'
  }

  getEdgeState = (edgeId: string): HighlightState => {
    if (!this._activeId) return 'normal'
    if (this._upEdges.has(edgeId)) return 'upstream'
    if (this._downEdges.has(edgeId)) return 'downstream'
    return 'dimmed'
  }

  getSelectedId = (): string | null => this._selectedId
  getHighlightMode = (): HighlightMode => this._highlightMode
  getHasActiveHighlight = (): boolean => this._activeId !== null
}
