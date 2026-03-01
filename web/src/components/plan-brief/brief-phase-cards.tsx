// =============================================================================
// PLAN BRIEF GROUP CARDS
// Professional group cards with progress visualization and key tasks
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from '@/components/outline'
import type { OutlineGroup } from '@/components/outline'

interface BriefGroupCardsProps {
  groups: OutlineGroup[]
}

export function BriefGroupCards({ groups }: BriefGroupCardsProps) {
  const { ref, isVisible } = useScrollReveal()

  if (groups.length === 0) return null

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-14">
        <h2 className="brief-section-heading mb-8">Group Breakdown</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {groups.map((group, i) => (
            <GroupCard key={group.id} group={group} index={i} />
          ))}
        </div>
      </div>
    </section>
  )
}

function GroupCard({ group, index }: { group: OutlineGroup; index: number }) {
  const topTasks = group.tasks.slice(0, 4)
  const remaining = group.tasks.length - topTasks.length

  return (
    <div
      className="brief-card p-6 hover:shadow-md transition-all group relative overflow-hidden"
      style={{ animationDelay: `${index * 50}ms` }}
    >
      {/* Top color accent bar */}
      <div
        className="absolute top-0 left-0 right-0 h-1 rounded-t-2xl"
        style={{ backgroundColor: group.color }}
      />

      {/* Header */}
      <div className="flex items-center gap-3 mb-4">
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0 shadow-md"
          style={{ backgroundColor: group.color }}
        >
          {index + 1}
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-sm font-bold text-foreground truncate">{group.name}</h3>
          {group.weeksLabel && (
            <p className="text-xs text-muted-foreground font-medium">{group.weeksLabel}</p>
          )}
        </div>
      </div>

      {/* Description */}
      {group.description && (
        <p className="text-xs text-muted-foreground mb-4 line-clamp-2 leading-relaxed">{group.description}</p>
      )}

      {/* Progress ring + stats */}
      <div className="flex items-center gap-4 mb-4">
        <ProgressRing
          percentage={group.progressPct}
          color={group.color}
          size={52}
        />
        <div>
          <p className="text-xl font-bold text-foreground tabular-nums">{group.progressPct}%</p>
          <p className="text-xs text-muted-foreground font-medium">
            {group.completedCount}/{group.taskCount} tasks
          </p>
        </div>
      </div>

      {/* Key tasks */}
      {topTasks.length > 0 && (
        <div className="space-y-1.5 pt-4 border-t border-border/60">
          {topTasks.map(task => {
            const isDone = task.status === 'done'
            return (
              <div key={task.id} className="flex items-center gap-2.5">
                <div className={cn(
                  'w-3.5 h-3.5 rounded border flex-shrink-0 flex items-center justify-center transition-colors',
                  isDone ? 'bg-emerald-500 border-emerald-500' : 'border-border/80',
                )}>
                  {isDone && (
                    <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round">
                      <path d="M20 6L9 17l-5-5" />
                    </svg>
                  )}
                </div>
                <span className={cn(
                  'text-xs truncate',
                  isDone ? 'text-muted-foreground/60 line-through' : 'text-foreground/80',
                )}>
                  {task.title}
                </span>
              </div>
            )
          })}
          {remaining > 0 && (
            <p className="text-[10px] text-muted-foreground/50 pl-6 font-medium">+{remaining} more</p>
          )}
        </div>
      )}
    </div>
  )
}

function ProgressRing({
  percentage,
  color,
  size = 52,
}: {
  percentage: number
  color: string
  size?: number
}) {
  const strokeWidth = 5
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
        className="text-border/50"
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

// Backward-compatible export alias
export { BriefGroupCards as BriefPhaseCards }
