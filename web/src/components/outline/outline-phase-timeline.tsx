// =============================================================================
// OUTLINE GROUP TIMELINE
// Visual roadmap with connected milestone nodes
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal, type OutlineGroup } from './use-outline-data'

// =============================================================================
// PROPS
// =============================================================================

interface OutlineGroupTimelineProps {
  groups: OutlineGroup[]
  animated?: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineGroupTimeline({ groups, animated = true }: OutlineGroupTimelineProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (groups.length === 0) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-150',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="outline-section pb-8">
        <h2 className="outline-heading mb-5">
          Roadmap
        </h2>

        {/* Desktop: horizontal timeline with milestone nodes */}
        <div className="hidden sm:block">
          <div className="relative">
            {/* Connection line */}
            <div className="absolute top-5 left-0 right-0 h-0.5 bg-border" />

            <div className="relative flex justify-between">
              {groups.map((group, i) => {
                const isComplete = group.progressPct === 100
                const isActive = group.progressPct > 0 && group.progressPct < 100

                return (
                  <div
                    key={group.id}
                    className="flex flex-col items-center text-center"
                    style={{ width: `${100 / groups.length}%` }}
                  >
                    {/* Milestone node */}
                    <div
                      className={cn(
                        'relative z-10 w-10 h-10 rounded-full flex items-center justify-center text-white text-sm font-bold shadow-sm transition-all',
                        isComplete && 'ring-3 ring-green-500/20',
                        isActive && 'ring-3 ring-offset-2 ring-offset-background',
                      )}
                      style={{
                        backgroundColor: group.color,
                        ...(isActive ? { ringColor: group.color + '40' } : {}),
                      }}
                    >
                      {isComplete ? (
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
                          <path d="M20 6L9 17l-5-5" />
                        </svg>
                      ) : (
                        <span>{i + 1}</span>
                      )}
                    </div>

                    {/* Group info */}
                    <div className="mt-3 px-1 max-w-[130px]">
                      <h3 className="text-xs font-semibold text-foreground truncate">{group.name}</h3>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {group.taskCount} tasks
                      </p>
                      {/* Progress bar */}
                      <div className="mt-1.5 h-1 bg-border rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{
                            width: `${group.progressPct}%`,
                            backgroundColor: group.color,
                          }}
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{group.progressPct}%</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Mobile: vertical timeline */}
        <div className="sm:hidden space-y-3">
          {groups.map((group, i) => (
            <div key={group.id} className="flex gap-3">
              {/* Timeline node + line */}
              <div className="flex flex-col items-center">
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                  style={{ backgroundColor: group.color }}
                >
                  {i + 1}
                </div>
                {i < groups.length - 1 && (
                  <div className="w-0.5 flex-1 bg-border mt-1" />
                )}
              </div>

              {/* Group content */}
              <div className="pb-3 flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-foreground">{group.name}</h3>
                <div className="flex items-center gap-3 mt-1">
                  <span className="text-xs text-muted-foreground">{group.taskCount} tasks</span>
                  <div className="flex-1 h-1 bg-border rounded-full overflow-hidden max-w-[100px]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${group.progressPct}%`, backgroundColor: group.color }}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground">{group.progressPct}%</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// Keep backward-compatible export alias
export { OutlineGroupTimeline as OutlinePhaseTimeline }
