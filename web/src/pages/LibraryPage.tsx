// =============================================================================
// LIBRARY PAGE - All Plans
// =============================================================================

import { useState, useEffect, memo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { usePlanStore } from '@/stores/plan-store'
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
import { Plus, FileText, Calendar, MoreHorizontal, Loader2, Copy, Trash2, CheckCircle2, Archive, RotateCcw, ChevronDown } from 'lucide-react'
import type { PlanLifecycle } from '@/types'

// =============================================================================
// PLAN CARD - Memoized for list rendering performance
// =============================================================================

interface PlanCardProps {
  plan: {
    id: string
    name: string
    description?: string
    lifecycle: PlanLifecycle
    updated_at: string
    total_cards: number
    completed_cards: number
  }
  activeTab: PlanLifecycle
  onNavigate: (planId: string) => void
  onDuplicate: (planId: string) => void
  onDelete: (planId: string) => void
  onComplete: (planId: string) => void
  onArchive: (planId: string) => void
  onActivate: (planId: string) => void
  formatDate: (dateStr: string) => string
}

const PlanCard = memo(function PlanCard({
  plan,
  activeTab,
  onNavigate,
  onDuplicate,
  onDelete,
  onComplete,
  onArchive,
  onActivate,
  formatDate,
}: PlanCardProps) {
  const pct = plan.total_cards > 0 ? Math.round((plan.completed_cards / plan.total_cards) * 100) : 0

  return (
    <div
      onClick={() => onNavigate(plan.id)}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          {activeTab === 'completed' ? (
            <CheckCircle2 className="w-5 h-5 text-green-500 shrink-0" />
          ) : (
            <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
          )}
          <h3 className="font-medium truncate">{plan.name}</h3>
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
            {/* Lifecycle actions based on current tab */}
            {activeTab === 'active' && (
              <>
                <DropdownMenuItem onSelect={() => onComplete(plan.id)}>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Mark Complete
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onArchive(plan.id)}>
                  <Archive className="w-4 h-4 mr-2" />
                  Archive
                </DropdownMenuItem>
              </>
            )}
            {activeTab === 'completed' && (
              <>
                <DropdownMenuItem onSelect={() => onActivate(plan.id)}>
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Reopen
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onArchive(plan.id)}>
                  <Archive className="w-4 h-4 mr-2" />
                  Archive
                </DropdownMenuItem>
              </>
            )}
            {activeTab === 'archived' && (
              <DropdownMenuItem onSelect={() => onActivate(plan.id)}>
                <RotateCcw className="w-4 h-4 mr-2" />
                Reopen
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onDuplicate(plan.id)}>
              <Copy className="w-4 h-4 mr-2" />
              Duplicate
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => onDelete(plan.id)}
              className="text-destructive"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {plan.description && (
        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {plan.description}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" />
          {formatDate(plan.updated_at)}
        </span>
        <span>{plan.total_cards} cards</span>
        {plan.completed_cards > 0 && (
          <span className="text-green-600">
            {pct}% done
          </span>
        )}
      </div>
      {/* Progress bar */}
      {plan.total_cards > 0 && (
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

const TABS: { value: PlanLifecycle; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'archived', label: 'Archived' },
]

// =============================================================================
// LIBRARY PAGE
// =============================================================================

export function LibraryPage() {
  const navigate = useNavigate()
  const { workspaceSlug } = useWorkspace()
  const { plans, plansTotal, plansLoading, plansError, fetchPlans, loadMorePlans, deletePlan, duplicatePlan, completePlan, archivePlan, activatePlan } = usePlanStore()
  const [activeTab, setActiveTab] = useState<PlanLifecycle>('active')

  useEffect(() => {
    fetchPlans(workspaceSlug, { lifecycle: activeTab })
  }, [fetchPlans, workspaceSlug, activeTab])

  const handleNavigate = useCallback((planId: string) => {
    navigate(`/${workspaceSlug}/plans/${planId}`)
  }, [navigate, workspaceSlug])

  const handleDelete = useCallback(async (planId: string) => {
    if (confirm('Are you sure you want to delete this plan?')) {
      await deletePlan(workspaceSlug, planId)
    }
  }, [deletePlan, workspaceSlug])

  const handleDuplicate = useCallback(async (planId: string) => {
    const plan = await duplicatePlan(workspaceSlug, planId)
    if (plan) {
      navigate(`/${workspaceSlug}/plans/${plan.id}`)
    }
  }, [duplicatePlan, navigate, workspaceSlug])

  const handleComplete = useCallback(async (planId: string) => {
    await completePlan(workspaceSlug, planId)
  }, [completePlan, workspaceSlug])

  const handleArchive = useCallback(async (planId: string) => {
    await archivePlan(workspaceSlug, planId)
  }, [archivePlan, workspaceSlug])

  const handleActivate = useCallback(async (planId: string) => {
    await activatePlan(workspaceSlug, planId)
  }, [activatePlan, workspaceSlug])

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
    ? { title: 'No plans yet', desc: 'Create your first plan to get started. Plans help you organize and track your projects.' }
    : activeTab === 'completed'
    ? { title: 'No completed plans', desc: 'Plans you mark as complete will appear here.' }
    : { title: 'No archived plans', desc: 'Plans you archive will appear here.' }

  return (
    <AppLayout>
      <div className="p-6 min-w-0">
        {/* Page Header */}
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-2xl font-semibold">All Plans</h1>
            <p className="text-muted-foreground">Browse and manage all your plans</p>
          </div>
          <Button onClick={() => navigate(`/${workspaceSlug}/new`)}>
            <Plus className="w-4 h-4 mr-2" />
            New Plan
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
        {plansLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* Error State */}
        {plansError && (
          <div className="text-center py-12">
            <p className="text-destructive">{plansError}</p>
            <Button variant="outline" className="mt-4" onClick={() => fetchPlans(workspaceSlug, { lifecycle: activeTab })}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!plansLoading && !plansError && plans.length === 0 && (
          <div className="border border-dashed border-border rounded-lg p-12 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground/50" />
            <h2 className="mt-4 text-lg font-medium">{emptyMessage.title}</h2>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
              {emptyMessage.desc}
            </p>
            {activeTab === 'active' && (
              <Button className="mt-6" onClick={() => navigate(`/${workspaceSlug}/new`)}>
                <Plus className="w-4 h-4 mr-2" />
                Create your first plan
              </Button>
            )}
          </div>
        )}

        {/* Plans Grid */}
        {!plansLoading && !plansError && plans.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {plans.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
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
            {plans.length < plansTotal && (
              <div className="flex justify-center mt-6">
                <Button
                  variant="outline"
                  onClick={() => loadMorePlans(workspaceSlug, { lifecycle: activeTab })}
                >
                  <ChevronDown className="w-4 h-4 mr-2" />
                  Load more ({plansTotal - plans.length} remaining)
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  )
}
