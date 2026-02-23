// =============================================================================
// INSIGHTS PANEL COMPONENT
// Displays plot score, progress, budget, and risks
// =============================================================================

import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { SparkIcon, AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Task, Phase, Risk } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface InsightsPanelProps {
  phases: Phase[]
  tasks: Task[]
  risks: Risk[]
  score?: number
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InsightsPanel({
  phases,
  tasks,
  risks,
  score = 91,
}: InsightsPanelProps) {
  const tasksComplete = tasks.filter((c) => c.is_done).length
  const totalTasks = tasks.length

  return (
    <div className="h-full flex flex-col">
      {/* Header — aligns with view bar h-12 */}
      <div className="h-12 flex items-center gap-2 px-6 border-b border-border flex-shrink-0">
        <SparkIcon size={14} />
        <h2 className="text-sm font-semibold text-foreground">Insights</h2>
      </div>

      <ScrollArea className="flex-1">
        <div className="px-6 py-5">
        {/* Plot Score */}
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
          <Progress value={totalTasks > 0 ? (tasksComplete / totalTasks) * 100 : 0} className="h-1.5 mb-4" />
          <div className="space-y-2.5">
            {phases.slice(0, 4).map((phase) => (
              <div key={phase.id} className="flex items-center gap-3">
                <div className="color-dot-lg" style={{ backgroundColor: phase.color }} />
                <span className="text-sm text-muted-foreground flex-1 truncate">{phase.name}</span>
                <span className="text-sm font-medium text-foreground">{phase.progress}%</span>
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
            {risks.map((risk, i) => (
              <div key={i} className="flex items-start gap-3">
                <AlertIcon
                  size={12}
                  className={cn(
                    'mt-0.5 flex-shrink-0',
                    risk.level === 'high' && 'text-destructive',
                    risk.level === 'medium' && 'text-warning',
                    risk.level === 'low' && 'text-muted-foreground'
                  )}
                />
                <span className="text-sm text-muted-foreground leading-relaxed">{risk.text}</span>
              </div>
            ))}
          </div>
        </section>
        </div>
      </ScrollArea>
    </div>
  )
}
