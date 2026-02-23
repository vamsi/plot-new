// =============================================================================
// PLAN BRIEF ROADMAP
// Visual horizontal timeline showing phases as connected milestones
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { OutlinePhase } from '@/components/outline'

interface BriefRoadmapProps {
  phases: OutlinePhase[]
}

export function BriefRoadmap({ phases }: BriefRoadmapProps) {
  const { ref, isVisible } = useScrollReveal()

  if (phases.length === 0) return null

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-12">
        <h2 className="brief-section-heading mb-8">Roadmap</h2>

        {/* Desktop: horizontal timeline */}
        <div className="hidden md:block">
          <div className="relative">
            {/* Connection line */}
            <div className="absolute top-6 left-0 right-0 h-0.5 bg-border" />

            <div className="relative flex justify-between">
              {phases.map((phase, i) => {
                const isComplete = phase.progressPct === 100
                const isActive = phase.progressPct > 0 && phase.progressPct < 100

                return (
                  <div
                    key={phase.id}
                    className="flex flex-col items-center text-center"
                    style={{
                      width: `${100 / phases.length}%`,
                      animationDelay: `${i * 100}ms`,
                    }}
                  >
                    {/* Milestone node */}
                    <div
                      className={cn(
                        'relative z-10 w-12 h-12 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-md transition-all',
                        isComplete && 'ring-4 ring-green-500/20',
                        isActive && 'ring-4 ring-offset-2 ring-offset-background',
                      )}
                      style={{
                        backgroundColor: phase.color,
                        ...(isActive ? { ringColor: phase.color + '40' } : {}),
                      }}
                    >
                      {isComplete ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="M20 6L9 17l-5-5" />
                        </svg>
                      ) : (
                        <span>{i + 1}</span>
                      )}
                    </div>

                    {/* Phase info */}
                    <div className="mt-4 px-2 max-w-[140px]">
                      <h3 className="text-sm font-semibold text-foreground truncate">{phase.name}</h3>
                      <p className="text-xs text-muted-foreground mt-1">
                        {phase.taskCount} tasks
                      </p>
                      {/* Progress bar */}
                      <div className="mt-2 h-1 bg-border rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${phase.progressPct}%`,
                            backgroundColor: phase.color,
                          }}
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-1">{phase.progressPct}%</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Mobile: vertical timeline */}
        <div className="md:hidden space-y-4">
          {phases.map((phase, i) => (
            <div key={phase.id} className="flex gap-4">
              {/* Timeline node + line */}
              <div className="flex flex-col items-center">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                  style={{ backgroundColor: phase.color }}
                >
                  {i + 1}
                </div>
                {i < phases.length - 1 && (
                  <div className="w-0.5 flex-1 bg-border mt-1" />
                )}
              </div>

              {/* Phase content */}
              <div className="pb-4 flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-foreground">{phase.name}</h3>
                {phase.description && (
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{phase.description}</p>
                )}
                <div className="flex items-center gap-3 mt-2">
                  <span className="text-xs text-muted-foreground">{phase.taskCount} tasks</span>
                  <div className="flex-1 h-1 bg-border rounded-full overflow-hidden max-w-[100px]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${phase.progressPct}%`, backgroundColor: phase.color }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">{phase.progressPct}%</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
