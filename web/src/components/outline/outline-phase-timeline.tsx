// =============================================================================
// OUTLINE PHASE TIMELINE
// Horizontal visual bar showing phases proportionally
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal, type OutlinePhase } from './use-outline-data'

// =============================================================================
// PROPS
// =============================================================================

interface OutlinePhaseTimelineProps {
  phases: OutlinePhase[]
  animated?: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlinePhaseTimeline({ phases, animated = true }: OutlinePhaseTimelineProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (phases.length === 0) return null

  const totalTasks = phases.reduce((sum, p) => sum + p.taskCount, 0)

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-150',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-5">
          Phases
        </h2>

        {/* Desktop: horizontal bar */}
        <div className="hidden sm:block">
          {/* Phase bar */}
          <div className="flex rounded-lg overflow-hidden h-3 mb-4">
            {phases.map(phase => {
              const widthPct = totalTasks > 0 ? (phase.taskCount / totalTasks) * 100 : 100 / phases.length
              return (
                <div
                  key={phase.id}
                  className="relative transition-all duration-500"
                  style={{
                    width: `${Math.max(widthPct, 3)}%`,
                    backgroundColor: phase.color,
                    opacity: phase.progressPct > 0 ? 1 : 0.5,
                  }}
                  title={`${phase.name}: ${phase.taskCount} tasks, ${phase.progressPct}% complete`}
                >
                  {/* Progress overlay */}
                  <div
                    className="absolute inset-0 bg-white/30"
                    style={{ width: `${100 - phase.progressPct}%`, right: 0, left: 'auto' }}
                  />
                </div>
              )
            })}
          </div>

          {/* Phase labels */}
          <div className="flex">
            {phases.map(phase => {
              const widthPct = totalTasks > 0 ? (phase.taskCount / totalTasks) * 100 : 100 / phases.length
              return (
                <div
                  key={phase.id}
                  className="min-w-0 pr-4"
                  style={{ width: `${Math.max(widthPct, 3)}%` }}
                >
                  <p className="text-sm font-medium text-foreground truncate">{phase.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {phase.taskCount} tasks · {phase.progressPct}%
                  </p>
                </div>
              )
            })}
          </div>
        </div>

        {/* Mobile: vertical list */}
        <div className="sm:hidden space-y-3">
          {phases.map(phase => (
            <div key={phase.id} className="flex items-center gap-3">
              <div
                className="w-1 h-10 rounded-full flex-shrink-0"
                style={{ backgroundColor: phase.color }}
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{phase.name}</p>
                <p className="text-xs text-muted-foreground">
                  {phase.taskCount} tasks · {phase.progressPct}% complete
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
