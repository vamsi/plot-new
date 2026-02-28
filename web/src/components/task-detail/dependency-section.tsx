// =============================================================================
// DEPENDENCY SECTION
// Blocked-by / Blocking relationships with add/remove and task search
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { XIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import { useActivePlotStore } from '@/stores/active-plot-store'
import type { Dependency } from '@/types'
import { GitBranch, Plus, Check, Loader2 } from 'lucide-react'

interface DependencySectionProps {
  taskId: string
  dependsOn: Dependency[]
  blocking: Dependency[]
  onTaskClick?: (taskId: string) => void
  onDependencyChange?: () => void
}

export function DependencySection({
  taskId,
  dependsOn,
  blocking,
  onTaskClick,
  onDependencyChange,
}: DependencySectionProps) {
  const [expanded, setExpanded] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const tasks = useActivePlotStore(s => s.tasks)
  const totalDeps = dependsOn.length + blocking.length

  // Filter same-plot tasks for search (exclude self and already-linked)
  const existingIds = new Set([
    taskId,
    ...dependsOn.map(d => d.id),
    ...blocking.map(d => d.id),
  ])
  const searchResults = searchQuery.trim()
    ? tasks
        .filter(t => !existingIds.has(t.id) && !t.trashed_at)
        .filter(t => t.title.toLowerCase().includes(searchQuery.toLowerCase()))
        .slice(0, 6)
    : []

  useEffect(() => {
    if (showSearch) searchRef.current?.focus()
  }, [showSearch])

  const handleAdd = async (dependsOnId: string) => {
    setAdding(dependsOnId)
    try {
      await api.addDependency(taskId, dependsOnId)
      onDependencyChange?.()
      setShowSearch(false)
      setSearchQuery('')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add dependency')
    } finally {
      setAdding(null)
    }
  }

  const handleRemove = async (dependsOnId: string) => {
    setRemoving(dependsOnId)
    try {
      await api.removeDependency(taskId, dependsOnId)
      onDependencyChange?.()
    } catch {
      toast.error('Failed to remove dependency')
    } finally {
      setRemoving(null)
    }
  }

  if (totalDeps === 0 && !showSearch) {
    return (
      <button
        onClick={() => { setShowSearch(true); setExpanded(true) }}
        className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1.5 rounded-md hover:bg-muted/50"
      >
        <GitBranch className="w-3.5 h-3.5" />
        Add dependency
      </button>
    )
  }

  return (
    <div>
      {/* Header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-2 w-full group"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <GitBranch className="w-4 h-4 text-muted-foreground" />
          Dependencies
        </div>
        <span className="text-xs text-muted-foreground">{totalDeps}</span>
        <div className="flex-1" />
        <ChevronDownIcon
          size={14}
          className={cn(
            'text-muted-foreground transition-transform flex-shrink-0',
            !expanded && '-rotate-90'
          )}
        />
      </button>

      {expanded && (
        <div className="mt-3 space-y-3">
          {/* Blocked by */}
          {dependsOn.length > 0 && (
            <div>
              <div className="text-xs text-muted-foreground mb-1.5 px-1">Blocked by</div>
              <div className="space-y-1">
                {dependsOn.map(dep => (
                  <DepRow
                    key={dep.id}
                    dep={dep}
                    removing={removing === dep.id}
                    onRemove={() => handleRemove(dep.id)}
                    onClick={() => onTaskClick?.(dep.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Blocking */}
          {blocking.length > 0 && (
            <div>
              <div className="text-xs text-muted-foreground mb-1.5 px-1">Blocking</div>
              <div className="space-y-1">
                {blocking.map(dep => (
                  <DepRow
                    key={dep.id}
                    dep={dep}
                    onClick={() => onTaskClick?.(dep.id)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Search to add */}
          {showSearch ? (
            <div>
              <input
                ref={searchRef}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search tasks..."
                className="w-full h-8 px-3 rounded-lg border border-border bg-transparent text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
                onKeyDown={e => {
                  if (e.key === 'Escape') { setShowSearch(false); setSearchQuery('') }
                }}
              />
              {searchResults.length > 0 && (
                <div className="mt-1 border border-border rounded-lg overflow-hidden">
                  {searchResults.map(t => (
                    <button
                      key={t.id}
                      onClick={() => handleAdd(t.id)}
                      disabled={adding === t.id}
                      className="flex items-center gap-2 w-full px-3 py-2 text-sm text-left hover:bg-muted/50 transition-colors disabled:opacity-50"
                    >
                      <StatusDot status={t.status} />
                      <span className="truncate flex-1">{t.title}</span>
                      {adding === t.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    </button>
                  ))}
                </div>
              )}
              {searchQuery && searchResults.length === 0 && (
                <div className="text-xs text-muted-foreground mt-1 px-1">No matching tasks</div>
              )}
            </div>
          ) : (
            <button
              onClick={() => setShowSearch(true)}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              <Plus className="w-3 h-3" /> Add dependency
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function DepRow({
  dep,
  removing,
  onRemove,
  onClick,
}: {
  dep: Dependency
  removing?: boolean
  onRemove?: () => void
  onClick?: () => void
}) {
  return (
    <div className="flex items-center gap-2 px-2 py-1.5 -mx-2 rounded-lg hover:bg-muted/30 group">
      <div className={cn(
        'w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0',
        dep.done ? 'bg-green-500 border-green-500' : 'border-muted-foreground/30'
      )}>
        {dep.done && <Check className="w-2.5 h-2.5 text-white" />}
      </div>
      <button
        onClick={onClick}
        className={cn(
          'text-sm truncate flex-1 text-left hover:underline',
          dep.done ? 'text-muted-foreground line-through' : 'text-foreground'
        )}
      >
        {dep.title}
      </button>
      {onRemove && (
        <button
          onClick={onRemove}
          disabled={removing}
          className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all disabled:opacity-50"
        >
          {removing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XIcon size={14} />}
        </button>
      )}
    </div>
  )
}

function StatusDot({ status }: { status: string }) {
  const color = status === 'done' ? 'bg-green-500'
    : status === 'in_progress' ? 'bg-blue-500'
    : status === 'blocked' ? 'bg-red-500'
    : 'bg-muted-foreground/30'
  return <div className={cn('w-2 h-2 rounded-full flex-shrink-0', color)} />
}
