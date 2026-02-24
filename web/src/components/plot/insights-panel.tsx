// =============================================================================
// INSIGHTS PANEL COMPONENT
// AI-powered progress insights with health score, insights, and risks
// =============================================================================

import { useState } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { SparkIcon, AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import type { Task, Phase, Risk, ProgressReport, ProgressInsight } from '@/types'
import { Loader2 } from 'lucide-react'

// =============================================================================
// PROPS
// =============================================================================

interface InsightsPanelProps {
  phases: Phase[]
  tasks: Task[]
  risks: Risk[]
  score?: number
  plotId?: string
  onTaskClick?: (taskId: string) => void
}

// =============================================================================
// HEALTH SCORE RING
// =============================================================================

function HealthScoreRing({ score, label }: { score: number; label: string }) {
  const circumference = 2 * Math.PI * 36
  const offset = circumference - (score / 100) * circumference
  const color = score >= 70 ? 'text-green-500' : score >= 40 ? 'text-yellow-500' : 'text-red-500'

  const labelMap: Record<string, string> = {
    on_track: 'On Track',
    at_risk: 'At Risk',
    behind: 'Behind',
    ahead: 'Ahead',
    completed: 'Completed',
  }

  const badgeVariant = score >= 70 ? 'default' : score >= 40 ? 'warning' : 'destructive'

  return (
    <div className="flex items-center gap-4">
      <div className="relative w-20 h-20 flex-shrink-0">
        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
          <circle cx="40" cy="40" r="36" fill="none" stroke="currentColor" strokeWidth="4" className="text-muted/30" />
          <circle
            cx="40" cy="40" r="36" fill="none" strokeWidth="4" strokeLinecap="round"
            stroke="currentColor"
            className={color}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{ transition: 'stroke-dashoffset 0.5s ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-lg font-bold text-foreground">{score}</span>
        </div>
      </div>
      <div>
        <Badge variant={badgeVariant as 'default' | 'destructive'}>{labelMap[label] || label}</Badge>
      </div>
    </div>
  )
}

// =============================================================================
// INSIGHT CARD
// =============================================================================

function InsightCard({ insight, onTaskClick }: { insight: ProgressInsight; onTaskClick?: (taskId: string) => void }) {
  const severityStyles = {
    info: 'border-blue-500/20 bg-blue-500/5',
    warning: 'border-yellow-500/20 bg-yellow-500/5',
    critical: 'border-red-500/20 bg-red-500/5',
  }
  const iconColor = {
    info: 'text-blue-500',
    warning: 'text-yellow-500',
    critical: 'text-red-500',
  }

  return (
    <div className={cn('rounded-lg border p-3 space-y-1.5', severityStyles[insight.severity])}>
      <div className="flex items-start gap-2">
        <AlertIcon size={12} className={cn('mt-0.5 flex-shrink-0', iconColor[insight.severity])} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-foreground">{insight.title}</p>
          <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">{insight.detail}</p>
        </div>
      </div>
      {insight.suggested_action && (
        <p className="text-xs text-muted-foreground/70 italic pl-5">{insight.suggested_action}</p>
      )}
      {insight.affected_tasks.length > 0 && onTaskClick && (
        <div className="flex flex-wrap gap-1 pl-5">
          {insight.affected_tasks.slice(0, 3).map((taskTitle, i) => (
            <button
              key={i}
              onClick={() => onTaskClick(taskTitle)}
              className="text-[10px] text-primary hover:underline truncate max-w-[140px]"
            >
              {taskTitle}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// SKELETON LOADER
// =============================================================================

function InsightsSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="flex items-center gap-4">
        <div className="w-20 h-20 rounded-full bg-muted" />
        <div className="h-5 w-16 rounded bg-muted" />
      </div>
      <div className="h-4 w-full rounded bg-muted" />
      <div className="h-4 w-3/4 rounded bg-muted" />
      <div className="space-y-2">
        {[1, 2, 3].map(i => (
          <div key={i} className="h-16 rounded-lg bg-muted" />
        ))}
      </div>
    </div>
  )
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InsightsPanel({
  phases,
  tasks,
  risks,
  score = 91,
  plotId,
  onTaskClick,
}: InsightsPanelProps) {
  const [report, setReport] = useState<ProgressReport | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tasksComplete = tasks.filter((c) => c.is_done).length
  const totalTasks = tasks.length

  const handleAnalyze = async () => {
    if (!plotId) return
    setLoading(true)
    setError(null)
    try {
      const result = await api.getProgressInsights(plotId)
      setReport(result)
    } catch (err) {
      setError('Failed to analyze plot. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="h-12 flex items-center justify-between gap-2 px-6 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-2">
          <SparkIcon size={14} />
          <h2 className="text-sm font-semibold text-foreground">Insights</h2>
        </div>
        {plotId && (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={handleAnalyze}
            disabled={loading}
          >
            {loading ? <Loader2 className="size-3 animate-spin" /> : <SparkIcon size={12} />}
            {report ? 'Re-analyze' : 'Analyze'}
          </Button>
        )}
      </div>

      <ScrollArea className="flex-1">
        <div className="px-6 py-5">
          {/* AI Report (if available) */}
          {loading && <InsightsSkeleton />}

          {error && (
            <div className="text-sm text-destructive mb-4 p-3 rounded-lg bg-destructive/5 border border-destructive/20">
              {error}
            </div>
          )}

          {report && !loading && (
            <div className="space-y-4 mb-6">
              {/* Health Score Ring */}
              <section className="border border-border rounded-xl p-4">
                <HealthScoreRing score={report.health_score} label={report.health_label} />
                <p className="text-sm text-muted-foreground leading-relaxed mt-3">{report.summary}</p>
              </section>

              {/* AI Insights */}
              {report.insights.length > 0 && (
                <section>
                  <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-2 block">
                    Insights ({report.insights.length})
                  </span>
                  <div className="space-y-2">
                    {report.insights.map((insight, i) => (
                      <InsightCard key={i} insight={insight} onTaskClick={onTaskClick} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* Static sections (always shown) */}
          {!report && !loading && (
            <>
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
            </>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
