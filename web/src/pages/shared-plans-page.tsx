// =============================================================================
// SHARED PLANS PAGE — Plans shared with the current user
// =============================================================================

import { useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { usePlanStore } from '@/stores/plan-store'
import { AppLayout } from '@/components/app-layout'
import { cn } from '@/lib/utils'
import { FileText, Calendar, Loader2, Users } from 'lucide-react'
import type { Plan } from '@/types'

// =============================================================================
// HELPER
// =============================================================================

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

  if (diffHours < 1) return 'Just now'
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
  return date.toLocaleDateString()
}

// =============================================================================
// SHARED PLAN CARD
// =============================================================================

function SharedPlanCard({ plan, onClick }: { plan: Plan; onClick: () => void }) {
  const pct = plan.total_tasks > 0 ? Math.round((plan.completed_tasks / plan.total_tasks) * 100) : 0

  return (
    <div
      onClick={onClick}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-5 h-5 text-muted-foreground shrink-0" />
          <h3 className="font-medium truncate">{plan.name}</h3>
        </div>
        {plan.collaborator_role && (
          <span className={cn(
            'text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0',
            plan.collaborator_role === 'editor'
              ? 'bg-blue-500/10 text-blue-600'
              : 'bg-muted text-muted-foreground'
          )}>
            {plan.collaborator_role}
          </span>
        )}
      </div>
      {plan.description && (
        <p className="text-sm text-muted-foreground mb-3 line-clamp-2">{plan.description}</p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        {plan.created_by_name && (
          <span>by {plan.created_by_name}</span>
        )}
        <span className="flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5" />
          {formatRelativeTime(plan.updated_at)}
        </span>
        <span>{plan.total_tasks} tasks</span>
        {pct > 0 && (
          <span className="text-green-600">{pct}% done</span>
        )}
      </div>
      {plan.total_tasks > 0 && (
        <div className="h-1 bg-border rounded-full overflow-hidden mt-3">
          <div
            className={cn('h-full rounded-full transition-all', pct === 100 ? 'bg-green-500' : 'bg-primary')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
}

// =============================================================================
// SHARED PLANS PAGE
// =============================================================================

export function SharedPlansPage() {
  const navigate = useNavigate()
  const { sharedPlans, sharedPlansLoading, fetchSharedPlans } = usePlanStore()

  useEffect(() => {
    fetchSharedPlans()
  }, [fetchSharedPlans])

  const handleNavigate = useCallback((planId: string) => {
    navigate(`/plans/${planId}`)
  }, [navigate])

  return (
    <AppLayout>
      <div className="p-6 min-w-0">
        {/* Page Header */}
        <div className="mb-6">
          <h1 className="text-2xl font-semibold">Shared with me</h1>
          <p className="text-muted-foreground">Plans that others have shared with you</p>
        </div>

        {/* Loading State */}
        {sharedPlansLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {/* Empty State */}
        {!sharedPlansLoading && sharedPlans.length === 0 && (
          <div className="border border-dashed border-border rounded-lg p-12 text-center">
            <Users className="w-12 h-12 mx-auto text-muted-foreground/50" />
            <h2 className="mt-4 text-lg font-medium">No shared plans</h2>
            <p className="mt-2 text-sm text-muted-foreground max-w-sm mx-auto">
              When someone shares a plan with you, it will appear here.
            </p>
          </div>
        )}

        {/* Plans Grid */}
        {!sharedPlansLoading && sharedPlans.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sharedPlans.map((plan) => (
              <SharedPlanCard
                key={plan.id}
                plan={plan}
                onClick={() => handleNavigate(plan.id)}
              />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
