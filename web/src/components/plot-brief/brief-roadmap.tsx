// =============================================================================
// PLOT BRIEF ROADMAP
// Infographic-quality horizontal timeline showing groups as connected milestones
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { OutlineGroup } from '@/components/outline'

interface BriefRoadmapProps {
  groups: OutlineGroup[]
}

export function BriefRoadmap({ groups }: BriefRoadmapProps) {
  const { ref, isVisible } = useScrollReveal()

  if (groups.length === 0) return null

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-14">
        <h2 className="brief-section-heading mb-8">Roadmap</h2>

        {/* Desktop: horizontal timeline */}
        <div className="hidden md:block">
          <div className="brief-card p-8 overflow-x-auto">
            <div className="relative min-w-fit">
              {/* Connection line — gradient for visual interest */}
              <div className="absolute top-7 left-6 right-6 h-0.5">
                <div className="h-full w-full bg-gradient-to-r from-primary/20 via-primary/40 to-primary/20 rounded-full" />
              </div>

              <div className="relative flex justify-between gap-2">
                {groups.map((group, i) => {
                  const isComplete = group.progressPct === 100
                  const isActive = group.progressPct > 0 && group.progressPct < 100

                  return (
                    <div
                      key={group.id}
                      className="flex flex-col items-center text-center"
                      style={{ width: `${100 / groups.length}%`, minWidth: 120 }}
                    >
                      {/* Milestone node */}
                      <div className="relative z-10">
                        {/* Glow ring for active */}
                        {isActive && (
                          <div
                            className="absolute -inset-2 rounded-full animate-pulse opacity-30"
                            style={{ backgroundColor: group.color }}
                          />
                        )}
                        <div
                          className={cn(
                            'relative w-14 h-14 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-lg transition-all',
                            isComplete && 'ring-4 ring-offset-2 ring-offset-card',
                          )}
                          style={{
                            backgroundColor: group.color,
                            ...(isComplete ? { ringColor: group.color + '40' } : {}),
                          }}
                        >
                          {isComplete ? (
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          ) : (
                            <span className="text-base">{i + 1}</span>
                          )}
                        </div>
                      </div>

                      {/* Group info */}
                      <div className="mt-5 px-1 max-w-[160px]">
                        <h3 className="text-sm font-bold text-foreground leading-tight">{group.name}</h3>
                        <p className="text-[11px] text-muted-foreground mt-1.5">
                          {group.taskCount} task{group.taskCount !== 1 ? 's' : ''}
                        </p>
                        {/* Progress bar */}
                        <div className="mt-2.5 h-1.5 bg-border/60 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-700"
                            style={{
                              width: `${group.progressPct}%`,
                              backgroundColor: group.color,
                            }}
                          />
                        </div>
                        <p className="text-[10px] text-muted-foreground mt-1 tabular-nums font-medium">{group.progressPct}%</p>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile: vertical timeline with card styling */}
        <div className="md:hidden">
          <div className="brief-card p-6">
            <div className="space-y-0">
              {groups.map((group, i) => (
                <div key={group.id} className="flex gap-4">
                  {/* Timeline node + line */}
                  <div className="flex flex-col items-center">
                    <div
                      className="w-10 h-10 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0 shadow-md"
                      style={{ backgroundColor: group.color }}
                    >
                      {i + 1}
                    </div>
                    {i < groups.length - 1 && (
                      <div className="w-0.5 flex-1 bg-border/60 mt-1 min-h-[16px]" />
                    )}
                  </div>

                  {/* Group content */}
                  <div className="pb-5 flex-1 min-w-0">
                    <h3 className="text-sm font-bold text-foreground">{group.name}</h3>
                    {group.description && (
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{group.description}</p>
                    )}
                    <div className="flex items-center gap-3 mt-2.5">
                      <span className="text-xs text-muted-foreground font-medium">{group.taskCount} tasks</span>
                      <div className="flex-1 h-1.5 bg-border/60 rounded-full overflow-hidden max-w-[120px]">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${group.progressPct}%`, backgroundColor: group.color }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground font-medium tabular-nums">{group.progressPct}%</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
