// =============================================================================
// PLAN BRIEF PHASE CARDS
// Beautiful phase cards with progress visualization and key tasks
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { OutlinePhase } from '@/components/outline'

interface BriefPhaseCardsProps {
  phases: OutlinePhase[]
}

export function BriefPhaseCards({ phases }: BriefPhaseCardsProps) {
  const { ref, isVisible } = useScrollReveal()

  if (phases.length === 0) return null

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-12">
        <h2 className="brief-section-heading mb-8">Phase Breakdown</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {phases.map((phase, i) => (
            <PhaseCard key={phase.id} phase={phase} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}

function PhaseCard({ phase, index }: { phase: OutlinePhase; index: number }) {
  const topTasks = phase.tasks.slice(0, 4)
  const remaining = phase.tasks.length - topTasks.length

  return (
    <div
      className="brief-card p-5 hover:shadow-md transition-shadow"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
          style={{ backgroundColor: phase.color }}
        >
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-semibold text-foreground truncate">{phase.name}</h3>
          {phase.weeksLabel && (
            <p className="text-xs text-muted-foreground">{phase.weeksLabel}</p>
          )}
        </div>
      </div>

      {/* Description */}
      {phase.description && (
        <p className="text-xs text-muted-foreground mb-4 line-clamp-2">{phase.description}</p>
      )}

      {/* Progress ring + stats */}
      <div className="flex items-center gap-4 mb-4">
        <ProgressRing
          percentage={phase.progressPct}
          color={phase.color}
          size={48}
        />
        <div>
          <p className="text-lg font-semibold text-foreground">{phase.progressPct}%</p>
          <p className="text-xs text-muted-foreground">
            {phase.completedCount}/{phase.taskCount} tasks
          </p>
        </div>
      </div>

      {/* Key tasks */}
      {topTasks.length > 0 && (
        <div className="space-y-1.5 pt-3 border-t border-border">
          {topTasks.map(task => {
            const isDone = task.status === 'done'
            return (
              <div key={task.id} className="flex items-center gap-2">
                <div className={cn(
                  'w-3 h-3 rounded-sm border flex-shrink-0 flex items-center justify-center',
                  isDone ? 'bg-green-500 border-green-500' : 'border-border',
                )}>
                  {isDone && (
                    <svg width="7" height="7" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  )}
                </div>
                <span className={cn(
                  'text-xs truncate',
                  isDone ? 'text-muted-foreground line-through' : 'text-foreground',
                )}>
                  {task.title}
                </span>
              </div>
            )
          })}
          {remaining > 0 && (
            <p className="text-[10px] text-muted-foreground pl-5">+{remaining} more</p>
          )}
        </div>
      )}
    </div>
  )
}

function ProgressRing({
  percentage,
  color,
  size = 48,
}: {
  percentage: number
  color: string
  size?: number
}) {
  const strokeWidth = 4
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (percentage / 100) * circumference

  return (
    <svg width={size} height={size} className="flex-shrink-0 -rotate-90">
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        className="text-border"
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        className="transition-all duration-700"
      />
    </svg>
  )
}
