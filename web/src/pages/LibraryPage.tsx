// =============================================================================
// LIBRARY PAGE - All Plans
// =============================================================================

import { useEffect, memo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '@/providers/workspace-provider'
import { usePlanStore } from '@/stores/plan-store'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Plus, FileText, Calendar, MoreHorizontal, Loader2, Copy, Trash2 } from 'lucide-react'

// =============================================================================
// PLAN CARD - Memoized for list rendering performance
// =============================================================================

interface PlanCardProps {
  plan: {
    id: string
    name: string
    description?: string
    updated_at: string
    total_cards: number
    completed_cards: number
  }
  onNavigate: (planId: string) => void
  onDuplicate: (planId: string) => void
  onDelete: (planId: string) => void
  formatDate: (dateStr: string) => string
}

const PlanCard = memo(function PlanCard({ plan, onNavigate, onDuplicate, onDelete, formatDate }: PlanCardProps) {
  return (
    <div
      onClick={() => onNavigate(plan.id)}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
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
            {Math.round((plan.completed_cards / plan.total_cards) * 100)}% done
          </span>
        )}
      </div>
    </div>
  )
})

// =============================================================================
// LIBRARY PAGE
// =============================================================================

export function LibraryPage() {
  const navigate = useNavigate()
  const { workspaceSlug } = useWorkspace()
  const { plans, plansLoading, plansError, fetchPlans, deletePlan, duplicatePlan } = usePlanStore()

  useEffect(() => {
    fetchPlans(workspaceSlug)
  }, [fetchPlans, workspaceSlug])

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

  return (
    <AppLayout>
      <div className="p-6 min-w-0">
        {/* Page Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold">All Plans</h1>
            <p className="text-muted-foreground">Browse and manage all your plans</p>
          </div>
          <Button onClick={() => navigate(`/${workspaceSlug}/new`)}>
            <Plus className="w-4 h-4 mr-2" />
            New Plan
          </Button>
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
            <Button variant="outline" className="mt-4" onClick={() => fetchPlans(workspaceSlug)}>
              Try again
            </Button>
          </div>
        )}

        {/* Empty State */}
        {!plansLoading && !plansError && plans.length === 0 && (
          <div className="border border-dashed border-border rounded-lg p-12 text-center">
            <FileText className="w-12 h-12 mx-auto text-muted-foreground/50" />
            <h2 className="mt-4 text-lg font-medium">No plans yet</h2>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
              Create your first plan to get started. Plans help you organize and track your projects.
            </p>
            <Button className="mt-6" onClick={() => navigate(`/${workspaceSlug}/new`)}>
              <Plus className="w-4 h-4 mr-2" />
              Create your first plan
            </Button>
          </div>
        )}

        {/* Plans Grid */}
        {!plansLoading && !plansError && plans.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {plans.map((plan) => (
              <PlanCard
                key={plan.id}
                plan={plan}
                onNavigate={handleNavigate}
                onDuplicate={handleDuplicate}
                onDelete={handleDelete}
                formatDate={formatDate}
              />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
