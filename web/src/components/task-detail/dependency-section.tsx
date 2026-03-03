// =============================================================================
// DEPENDENCY SECTION
// Blocked-by / Blocking relationships with dot indicators, navigation,
// and add/remove with task search
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { XIcon, ChevronDownIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import { useActivePlotStore } from '@/stores/active-plot-store'
import type { Dependency } from '@/types'
import { getStatusConfig } from '@/components/plot-views/shared/constants'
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

  // Dot counts
  const blockedByDone = dependsOn.filter(d => d.done).length
  const blockingDone = blocking.filter(d => d.done).length

  if (totalDeps === 0 && !showSearch) {
    return (
      <button
        onClick={() => { setShowSearch(true); setExpanded(true) }}
        className="flex items-center gap-2 text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors py-1"
      >
        <GitBranch className="w-3.5 h-3.5" />
        Add dependency
      </button>
    )
  }

  return (
    <div>
      {/* Header with dot indicators */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="flex items-center gap-3 w-full mb-3"
      >
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <GitBranch className="w-4 h-4 text-muted-foreground" />
          Dependencies
        </div>

        {/* Dot indicators — blocked by */}
        {dependsOn.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground/50">blocked by</span>
            <div className="flex items-center gap-1">
              {dependsOn.map(dep => (
                <span
                  key={dep.id}
                  className={cn(
                    'w-2 h-2 rounded-full',
                    dep.done ? 'bg-primary' : 'bg-border/80'
                  )}
                />
              ))}
            </div>
            <span className="text-xs tabular-nums text-muted-foreground/60">{blockedByDone}/{dependsOn.length}</span>
          </div>
        )}

        {/* Dot indicators — blocking */}
        {blocking.length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground/50">blocking</span>
            <div className="flex items-center gap-1">
              {blocking.map(dep => (
                <span
                  key={dep.id}
                  className={cn(
                    'w-2 h-2 rounded-full',
                    dep.done ? 'bg-primary' : 'bg-border/80'
                  )}
                />
              ))}
            </div>
            <span className="text-xs tabular-nums text-muted-foreground/60">{blockingDone}/{blocking.length}</span>
          </div>
        )}

        <div className="flex-1" />
        <ChevronDownIcon
          size={14}
          className={cn(
            'text-muted-foreground/40 transition-transform flex-shrink-0',
            !expanded && '-rotate-90'
          )}
        />
      </button>

      {expanded && (
        <div className="space-y-3">
          {/* Blocked by */}
          {dependsOn.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Blocked by</div>
              <div className="space-y-0.5">
                {dependsOn.map(dep => (
                  <DepRow
                    key={dep.id}
                    dep={dep}
                    removing={removing === dep.id}
                    onRemove={() => handleRemove(dep.id)}
                    onClick={() => onTaskClick?.(dep.id)}
                    clickable={!!onTaskClick}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Blocking */}
          {blocking.length > 0 && (
            <div>
              <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Blocking</div>
              <div className="space-y-0.5">
                {blocking.map(dep => (
                  <DepRow
                    key={dep.id}
                    dep={dep}
                    onClick={() => onTaskClick?.(dep.id)}
                    clickable={!!onTaskClick}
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
              className="flex items-center gap-1.5 text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors"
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
  clickable,
}: {
  dep: Dependency
  removing?: boolean
  onRemove?: () => void
  onClick?: () => void
  clickable?: boolean
}) {
  return (
    <div className="flex items-center gap-3 py-2 px-3 -mx-3 rounded-xl hover:bg-muted/40 group transition-colors">
      <div className={cn(
        'w-5 h-5 rounded-md border-[1.5px] flex items-center justify-center flex-shrink-0',
        dep.done ? 'bg-primary border-primary' : 'border-border'
      )}>
        {dep.done && <Check className="w-3 h-3 text-white" />}
      </div>
      <button
        onClick={onClick}
        disabled={!clickable}
        className={cn(
          'text-[13px] truncate flex-1 text-left leading-snug transition-colors',
          dep.done ? 'text-muted-foreground/40' : 'text-foreground',
          clickable && 'hover:text-primary cursor-pointer'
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
  return <div className={cn('w-2 h-2 rounded-full flex-shrink-0', getStatusConfig(status).dotClass)} />
}
