// =============================================================================
// PLOTS PAGE — All plots with lifecycle tabs (Active | Completed | Archived)
// =============================================================================

import { useState, useEffect, memo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  Plus,
  FileText,
  Calendar,
  MoreHorizontal,
  Loader2,
  Copy,
  Trash2,
  CheckCircle2,
  Archive,
  RotateCcw,
  ChevronDown,
} from 'lucide-react'
import type { PlotLifecycle } from '@/types'

// =============================================================================
// PLOT CARD
// =============================================================================

interface PlotCardProps {
  plot: {
    id: string
    key: string
    name: string
    icon?: string
    description?: string
    lifecycle: PlotLifecycle
    updated_at: string
    total_tasks: number
    completed_tasks: number
  }
  activeTab: PlotLifecycle
  onNavigate: (plotKey: string) => void
  onDuplicate: (plotId: string) => void
  onDelete: (plotId: string) => void
  onComplete: (plotId: string) => void
  onArchive: (plotId: string) => void
  onActivate: (plotId: string) => void
  formatDate: (dateStr: string) => string
}

const PlotCard = memo(function PlotCard({
  plot,
  activeTab,
  onNavigate,
  onDuplicate,
  onDelete,
  onComplete,
  onArchive,
  onActivate,
  formatDate,
}: PlotCardProps) {
  const pct = plot.total_tasks > 0 ? Math.round((plot.completed_tasks / plot.total_tasks) * 100) : 0

  return (
    <div
      onClick={() => onNavigate(plot.key)}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          {plot.icon ? (
            <span className="w-5 h-5 flex items-center justify-center text-lg shrink-0">{plot.icon}</span>
          ) : activeTab === 'completed' ? (
            <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
          ) : (
            <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
          )}
          <h3 className="font-medium truncate">{plot.name}</h3>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              onClick={(e) => e.stopPropagation()}
              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity"
            >
              <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {activeTab === 'active' && (
              <>
                <DropdownMenuItem onSelect={() => onComplete(plot.id)}>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Mark Complete
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onArchive(plot.id)}>
                  <Archive className="w-4 h-4 mr-2" />
                  Archive
                </DropdownMenuItem>
              </>
            )}
            {activeTab === 'completed' && (
              <>
                <DropdownMenuItem onSelect={() => onActivate(plot.id)}>
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Reopen
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onArchive(plot.id)}>
                  <Archive className="w-4 h-4 mr-2" />
                  Archive
                </DropdownMenuItem>
              </>
            )}
            {activeTab === 'archived' && (
              <DropdownMenuItem onSelect={() => onActivate(plot.id)}>
                <RotateCcw className="w-4 h-4 mr-2" />
                Reopen
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onDuplicate(plot.id)}>
              <Copy className="w-4 h-4 mr-2" />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => onDelete(plot.id)}
              className="text-destructive"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {plot.description && (
        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {plot.description}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" />
          {formatDate(plot.updated_at)}
        </span>
        <span>{plot.total_tasks} tasks</span>
        {plot.completed_tasks > 0 && (
          <span className="text-green-600">
            {pct}% done
          </span>
        )}
      </div>
      {plot.total_tasks > 0 && (
        <div className="h-1 bg-border rounded-full overflow-hidden mt-3">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              pct === 100 ? 'bg-green-500' : 'bg-primary'
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
})

// =============================================================================
// LIFECYCLE TABS
// =============================================================================

const TABS: { value: PlotLifecycle; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
]

// =============================================================================
// PLOTS PAGE
// =============================================================================

export function PlotsPage() {
  const navigate = useNavigate()
  const {
    plots,
    plotsTotal,
    plotsLoading,
    plotsError,
    fetchPlots,
    loadMorePlots,
    deletePlot,
    duplicatePlot,
    completePlot,
    archivePlot,
    activatePlot,
  } = usePlotLibraryStore()
  const [activeTab, setActiveTab] = useState<PlotLifecycle>('active')

  useEffect(() => {
    fetchPlots({ lifecycle: activeTab })
  }, [fetchPlots, activeTab])

  const handleNavigate = useCallback((plotKey: string) => {
    navigate(`/plots/${plotKey}`)
  }, [navigate])

  const handleDelete = useCallback(async (plotId: string) => {
    if (confirm('Are you sure you want to delete this plot?')) {
      await deletePlot(plotId)
    }
  }, [deletePlot])

  const handleDuplicate = useCallback(async (plotId: string) => {
    const plot = await duplicatePlot(plotId)
    if (plot) navigate(`/plots/${plot.key}`)
  }, [duplicatePlot, navigate])

  const handleComplete = useCallback(async (plotId: string) => {
    await completePlot(plotId)
  }, [completePlot])

  const handleArchive = useCallback(async (plotId: string) => {
    await archivePlot(plotId)
  }, [archivePlot])

  const handleActivate = useCallback(async (plotId: string) => {
    await activatePlot(plotId)
  }, [activatePlot])

  const formatDate = useCallback((dateStr: string) => {
    const date = new Date(dateStr)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

    if (diffHours < 1) return 'Just now'
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString()
  }, [])

  const emptyMessage = activeTab === 'active'
    ? { title: 'No plots yet', desc: 'Create your first plot to get started.' }
    : activeTab === 'completed'
    ? { title: 'No completed plots', desc: 'Plots you mark as complete will appear here.' }
    : { title: 'No archived plots', desc: 'Plots you archive will appear here.' }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Page Header */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl font-semibold">Plots</h1>
            <p className="text-muted-foreground">Browse and manage all your plots</p>
          </div>
          <Button onClick={() => navigate('/')}>
            <Plus className="w-4 h-4 mr-2" />
            New Plot
          </Button>
        </div>

        {/* Lifecycle Tabs */}
        <div className="flex gap-1 mb-6 border-b border-border">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveTab(tab.value)}
              className={cn(
                'px-4 py-2 text-sm font-medium transition-colors relative',
                activeTab === tab.value
                  ? 'text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
              {activeTab === tab.value && (
                <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t" />
              )}
            </button>
          ))}
        </div>

        {/* Loading State */}
        {plotsLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* Error State */}
        {plotsError && (
          <div className="text-center py-12">
            <p className="text-destructive">{plotsError}</p>
            <Button variant="outline" className="mt-4" onClick={() => fetchPlots({ lifecycle: activeTab })}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!plotsLoading && !plotsError && plots.length === 0 && (
          <div className="border border-dashed border-border rounded-lg p-12 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground/50" />
            <h2 className="mt-4 text-lg font-medium">{emptyMessage.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
              {emptyMessage.desc}
            </p>
            {activeTab === 'active' && (
              <Button className="mt-6" onClick={() => navigate('/')}>
                <Plus className="w-4 h-4 mr-2" />
                Create your first plot
              </Button>
            )}
          </div>
        )}

        {/* Plots Grid */}
        {!plotsLoading && !plotsError && plots.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {plots.map((plot) => (
                <PlotCard
                  key={plot.id}
                  plot={plot}
                  activeTab={activeTab}
                  onNavigate={handleNavigate}
                  onDuplicate={handleDuplicate}
                  onDelete={handleDelete}
                  onComplete={handleComplete}
                  onArchive={handleArchive}
                  onActivate={handleActivate}
                  formatDate={formatDate}
                />
              ))}
            </div>
            {plots.length < plotsTotal && (
              <div className="flex justify-center mt-6">
                <Button
                  variant="outline"
                  onClick={() => loadMorePlots({ lifecycle: activeTab })}
                >
                  <ChevronDown className="w-4 h-4 mr-2" />
                  Load more ({plotsTotal - plots.length} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  )
}
