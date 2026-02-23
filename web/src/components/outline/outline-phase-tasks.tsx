// =============================================================================
// OUTLINE PHASE TASKS
// Phase cards with progress rings, expandable task lists
// Editable when onPhaseUpdate callback is provided
// =============================================================================

import { useState } from 'react'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { ChevronDownIcon } from '@/components/icons'
import { useScrollReveal, type OutlinePhase } from './use-outline-data'
import { InlineEdit } from './inline-edit'
import { PHASE_COLORS } from '@/components/plot-views/shared'
import type { SharedTask } from '@/types'

// =============================================================================
// PROGRESS RING
// =============================================================================

function ProgressRing({ percentage, color, size = 44 }: { percentage: number; color: string; size?: number }) {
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
// PHASE CARD
// =============================================================================

interface PhaseCardProps {
  phase: OutlinePhase
  index: number
  onTaskClick: (task: SharedTask) => void
  onPhaseUpdate?: (phaseId: string, data: { name?: string; color?: string; description?: string }) => void
}

function PhaseCard({ phase, index, onTaskClick, onPhaseUpdate }: PhaseCardProps) {
  const [isExpanded, setIsExpanded] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const visibleTasks = showAll ? phase.tasks : phase.tasks.slice(0, 6)
  const hasMore = phase.tasks.length > 6

  return (
    <div className="outline-card overflow-hidden hover:shadow-sm transition-shadow">
      {/* Phase header — card style with numbered badge + progress ring */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsExpanded(!isExpanded)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsExpanded(!isExpanded) } }}
        className="w-full flex items-center gap-3 p-4 hover:bg-muted/30 transition-colors text-left cursor-pointer"
      >
        {/* Numbered phase badge — clickable color if editable */}
        {onPhaseUpdate ? (
          <div onClick={(e) => e.stopPropagation()}>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0 hover:ring-2 hover:ring-primary/50 transition-all cursor-pointer"
                  style={{ backgroundColor: phase.color }}
                  title="Change color"
                >
                  {index + 1}
                </button>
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
            className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0"
            style={{ backgroundColor: phase.color }}
          >
            {index + 1}
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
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
              <h3 className="text-sm font-semibold text-foreground truncate flex-1">{phase.name}</h3>
            )}
          </div>
          {phase.weeksLabel && (
            <p className="text-xs text-muted-foreground">{phase.weeksLabel}</p>
          )}
        </div>

        {/* Progress ring + stats */}
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <ProgressRing percentage={phase.progressPct} color={phase.color} />
          <div className="text-right">
            <p className="text-sm font-semibold text-foreground">{phase.progressPct}%</p>
            <p className="text-[10px] text-muted-foreground">
              {phase.completedCount}/{phase.taskCount}
            </p>
          </div>
        </div>

        <ChevronDownIcon
          size={14}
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
            <div className="mb-3 pl-1">
              <InlineEdit
                value={phase.description || ''}
                onSave={(description) => onPhaseUpdate(phase.id, { description })}
                multiline
                placeholder="Add phase description..."
                displayClassName="text-xs text-muted-foreground"
                allowEmpty
              />
            </div>
          ) : phase.description ? (
            <p className="text-xs text-muted-foreground mb-3 pl-1 line-clamp-2">{phase.description}</p>
          ) : null}

          {/* Tasks list */}
          <div className="space-y-0.5 pt-2 border-t border-border">
            {visibleTasks.map(task => {
              const isDone = task.status === 'done'
              return (
                <button
                  key={task.id}
                  onClick={() => onTaskClick(task)}
                  className={cn(
                    'w-full flex items-center gap-2.5 p-2 rounded-lg text-left transition-colors',
                    'hover:bg-muted/70',
                    isDone && 'opacity-60',
                  )}
                >
                  {/* Checkbox icon */}
                  <div
                    className={cn(
                      'w-3.5 h-3.5 rounded-sm border flex-shrink-0 flex items-center justify-center',
                      isDone
                        ? 'bg-green-500 border-green-500'
                        : 'border-border',
                    )}
                  >
                    {isDone && (
                      <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="4" strokeLinecap="round">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    )}
                  </div>

                  {/* Title */}
                  <span
                    className={cn(
                      'text-xs truncate flex-1',
                      isDone ? 'text-muted-foreground line-through' : 'text-foreground',
                    )}
                  >
                    {task.title}
                  </span>

                  {/* Priority dot */}
                  <div
                    className={cn(
                      'color-dot',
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
              className="mt-2 pl-1 text-xs text-primary hover:underline"
            >
              +{phase.tasks.length - 6} more tasks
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
      <div className="outline-section pb-8">
        <h2 className="outline-heading mb-5">
          Phase Breakdown
        </h2>

        <div className="space-y-3">
          {phases.map((phase, i) => (
            <PhaseCard
              key={phase.id}
              phase={phase}
              index={i}
              onTaskClick={onTaskClick}
              onPhaseUpdate={onPhaseUpdate}
            />
          ))}
        </div>
      </div>
    </div>
  )
}
