// =============================================================================
// OUTLINE PHASE TASKS
// Expandable accordion sections showing tasks per phase
// Editable when onPhaseUpdate callback is provided
// =============================================================================

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { ChevronDownIcon } from '@/components/icons'
import { useScrollReveal, type OutlinePhase } from './use-outline-data'
import { InlineEdit } from './inline-edit'
import { PHASE_COLORS } from '@/components/plot-views/shared'
import type { SharedTask } from '@/types'

// =============================================================================
// PRIORITY DOT
// =============================================================================

const PRIORITY_COLORS: Record<string, string> = {
  critical: 'bg-red-500',
  high: 'bg-orange-500',
  medium: 'bg-yellow-500',
  low: 'bg-blue-400',
}

// =============================================================================
// PHASE SECTION
// =============================================================================

interface PhaseSectionProps {
  phase: OutlinePhase
  onTaskClick: (task: SharedTask) => void
  defaultExpanded?: boolean
  onPhaseUpdate?: (phaseId: string, data: { name?: string; color?: string; description?: string }) => void
}

function PhaseSection({ phase, onTaskClick, defaultExpanded = false, onPhaseUpdate }: PhaseSectionProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded)
  const [showAll, setShowAll] = useState(false)
  const visibleTasks = showAll ? phase.tasks : phase.tasks.slice(0, 8)
  const hasMore = phase.tasks.length > 8

  return (
    <div className="border border-border rounded-xl overflow-hidden bg-card">
      {/* Phase header */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsExpanded(!isExpanded)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsExpanded(!isExpanded) } }}
        className="w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors text-left cursor-pointer"
      >
        {/* Color indicator — clickable if editable */}
        {onPhaseUpdate ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  className="w-1 h-10 rounded-full flex-shrink-0 hover:ring-2 hover:ring-primary/50 transition-all cursor-pointer"
                  style={{ backgroundColor: phase.color }}
                  title="Change color"
                />
              </PopoverTrigger>
              <PopoverContent align="start" className="w-44 p-2">
                <div className="grid grid-cols-6 gap-1.5">
                  {PHASE_COLORS.map(color => (
                    <button
                      key={color}
                      onClick={() => onPhaseUpdate(phase.id, { color })}
                      className={cn(
                        'w-6 h-6 rounded-full transition-transform hover:scale-110',
                        phase.color === color && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                      )}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        ) : (
          <div
            className="w-1 h-10 rounded-full flex-shrink-0"
            style={{ backgroundColor: phase.color }}
          />
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            {onPhaseUpdate ? (
              <div onClick={(e) => e.stopPropagation()} className="flex-1 min-w-0">
                <InlineEdit
                  value={phase.name}
                  onSave={(name) => onPhaseUpdate(phase.id, { name })}
                  displayClassName="text-sm font-semibold text-foreground truncate"
                  placeholder="Phase name"
                />
              </div>
            ) : (
              <h3 className="text-sm font-semibold text-foreground truncate">{phase.name}</h3>
            )}
            <Badge variant="muted" className="text-xs flex-shrink-0">
              {phase.completedCount}/{phase.taskCount}
            </Badge>
          </div>
          <Progress value={phase.progressPct} className="h-1" />
        </div>

        <ChevronDownIcon
          size={16}
          className={cn(
            'text-muted-foreground transition-transform duration-200 flex-shrink-0',
            isExpanded && 'rotate-180',
          )}
        />
      </div>

      {/* Expandable content */}
      {isExpanded && (
        <div className="px-4 pb-4 pt-1">
          {/* Phase description — editable or read-only */}
          {onPhaseUpdate ? (
            <div className="mb-4 pl-4">
              <InlineEdit
                value={phase.description || ''}
                onSave={(description) => onPhaseUpdate(phase.id, { description })}
                multiline
                placeholder="Add phase description..."
                displayClassName="text-sm text-muted-foreground"
                allowEmpty
              />
            </div>
          ) : phase.description ? (
            <p className="text-sm text-muted-foreground mb-4 pl-4">{phase.description}</p>
          ) : null}

          {/* Tasks grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {visibleTasks.map(task => {
              const isDone = task.status === 'done'
              return (
                <button
                  key={task.id}
                  onClick={() => onTaskClick(task)}
                  className={cn(
                    'flex items-center gap-2.5 p-2.5 rounded-lg text-left transition-colors',
                    'hover:bg-muted/70',
                    isDone && 'opacity-60',
                  )}
                >
                  {/* Checkbox icon */}
                  <div
                    className={cn(
                      'w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center',
                      isDone
                        ? 'bg-green-500 border-green-500'
                        : 'border-border',
                    )}
                  >
                    {isDone && (
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    )}
                  </div>

                  {/* Title */}
                  <span
                    className={cn(
                      'text-sm text-foreground truncate flex-1',
                      isDone && 'line-through text-muted-foreground',
                    )}
                  >
                    {task.title}
                  </span>

                  {/* Priority dot */}
                  <div
                    className={cn(
                      'w-2 h-2 rounded-full flex-shrink-0',
                      PRIORITY_COLORS[task.priority] || 'bg-muted',
                    )}
                    title={task.priority}
                  />
                </button>
              )
            })}
          </div>

          {/* Show more */}
          {hasMore && !showAll && (
            <button
              onClick={() => setShowAll(true)}
              className="mt-3 pl-4 text-xs text-primary hover:underline"
            >
              Show all {phase.tasks.length} tasks
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface OutlinePhaseTasksProps {
  phases: OutlinePhase[]
  onTaskClick: (task: SharedTask) => void
  animated?: boolean
  onPhaseUpdate?: (phaseId: string, data: { name?: string; color?: string; description?: string }) => void
}

export function OutlinePhaseTasks({ phases, onTaskClick, animated = true, onPhaseUpdate }: OutlinePhaseTasksProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (phases.length === 0) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-200',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-12">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wide mb-5">
          Plot Breakdown
        </h2>

        <div className="space-y-3">
          {phases.map((phase) => (
            <PhaseSection
              key={phase.id}
              phase={phase}
              onTaskClick={onTaskClick}
              defaultExpanded
              onPhaseUpdate={onPhaseUpdate}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
