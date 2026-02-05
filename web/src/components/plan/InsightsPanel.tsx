// =============================================================================
// INSIGHTS PANEL COMPONENT
// Displays plan score, progress, budget, and risks
// =============================================================================

import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { SparkIcon, AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Phase, BudgetItem, Risk } from '@/data'
import type { Card } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface InsightsPanelProps {
  phases: Phase[]
  cards: Card[]
  budgetItems: BudgetItem[]
  risks: Risk[]
  totalBudget: number
  score?: number
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InsightsPanel({
  phases,
  cards,
  budgetItems,
  risks,
  totalBudget,
  score = 91,
}: InsightsPanelProps) {
  const tasksComplete = cards.filter((c) => c.status === 'done').length
  const totalTasks = cards.length
  const spentBudget = budgetItems.reduce((sum, b) => sum + b.amount, 0)

  return (
    <ScrollArea className="h-full">
      <div className="p-5">
        <h2 className="text-sm font-semibold text-foreground mb-5 flex items-center gap-2">
          <SparkIcon size={14} />
          Insights
        </h2>

        {/* Plan Score */}
        <section className="border border-border rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Score</span>
            <span className="text-xl font-semibold text-foreground">{score}</span>
          </div>
          <Progress value={score} className="h-1.5" />
        </section>

        {/* Progress */}
        <section className="border border-border rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Progress</span>
            <span className="text-sm text-muted-foreground">
              {tasksComplete}/{totalTasks}
            </span>
          </div>
          <Progress value={(tasksComplete / totalTasks) * 100} className="h-1.5 mb-4" />
          <div className="space-y-2.5">
            {phases.slice(0, 4).map((phase) => (
              <div key={phase.id} className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: phase.color }} />
                <span className="text-sm text-muted-foreground flex-1 truncate">{phase.name}</span>
                <span className="text-sm font-medium text-foreground">{phase.progress}%</span>
              </div>
            ))}
          </div>
        </section>

        {/* Budget */}
        <section className="border border-border rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Budget</span>
            <span className="text-sm text-muted-foreground">
              ${(spentBudget / 1000).toFixed(0)}K / ${(totalBudget / 1000).toFixed(0)}K
            </span>
          </div>
          <Progress value={(spentBudget / totalBudget) * 100} className="h-1.5 mb-4" />
          <div className="space-y-2.5">
            {budgetItems.map((item) => (
              <div key={item.category} className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-sm text-muted-foreground flex-1">{item.category}</span>
                <span className="text-sm font-mono text-foreground">${(item.amount / 1000).toFixed(1)}K</span>
              </div>
            ))}
          </div>
        </section>

        {/* Risks */}
        <section className="border border-border rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Risks</span>
            <Badge variant="warning" className="text-xs">
              {risks.length}
            </Badge>
          </div>
          <div className="space-y-3">
            {risks.map((risk) => (
              <div key={risk.id} className="flex items-start gap-3">
                <AlertIcon
                  size={12}
                  className={cn(
                    'mt-0.5 flex-shrink-0',
                    risk.severity === 'high' && 'text-destructive',
                    risk.severity === 'medium' && 'text-warning',
                    risk.severity === 'low' && 'text-muted-foreground'
                  )}
                />
                <span className="text-sm text-muted-foreground leading-relaxed">{risk.title}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </ScrollArea>
  )
}
