// =============================================================================
// TIMELINE LEFT PANEL — Group headers, task rows, resize divider
// =============================================================================

import { cn } from '@/lib/utils'
import { FlagIcon } from '@/components/icons'
import type { Task, PlotCollaborator } from '@/types'
import type { PropertiesVisibility } from '@/components/plot'
import type { DragState } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import type { TaskGroup } from '../shared'
import {
  getProgressColorClass,
  getStatusConfig,
  getPriorityConfig,
  DoneCheckbox,
  AssigneeEditor,
} from '../shared'

// =============================================================================
// LEFT TASK ROW
// =============================================================================

interface LeftRowProps {
  task: Task
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  isActive: boolean
  properties?: PropertiesVisibility
  collaborators?: PlotCollaborator[]
}

function LeftTaskRow({ task, onClick, onUpdate, isActive, properties, collaborators }: LeftRowProps) {
  const isDone = task.status === 'done'
  const status = getStatusConfig(task.status)
  const priority = getPriorityConfig(task.priority)

  return (
    <div
      tabIndex={0}
      style={{ height: TIMELINE_CONFIG.rowHeight }}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 px-3 border-b border-border/30 hover:bg-card-hover cursor-pointer group focus-ring',
        isActive && 'bg-primary/5',
        isDone && 'task-done',
      )}
    >
      {properties?.checkbox !== false && (
        <DoneCheckbox
          size="compact"
          isDone={isDone}
          onToggle={() => onUpdate({ status: isDone ? 'todo' : 'done' })}
        />
      )}

      <div className={cn('status-badge', status.badgeClass)}>
        {status.label}
      </div>

      <span
        className={cn(
          'task-title truncate flex-1 min-w-0',
          isDone && 'task-title-done',
        )}
      >
        {task.title}
      </span>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        {properties?.priority !== false && priority && (
          <span className={cn('flex-shrink-0', priority.className)} title={priority.label}>
            <FlagIcon size={10} />
          </span>
        )}
        {properties?.assignee !== false && (
          <AssigneeEditor
            variant="avatar"
            assignedToId={task.assigned_to_id}
            onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
            collaborators={collaborators}
          />
        )}
      </div>
    </div>
  )
}

// =============================================================================
// LEFT PANEL
// =============================================================================

interface TimelineLeftPanelProps {
  groups: TaskGroup[]
  leftWidth: number
  isResizing: boolean
  dragState: DragState | null
  properties?: PropertiesVisibility
  collaborators?: PlotCollaborator[]
  onTaskClick: (taskId: string) => void
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => void
  onDividerMouseDown: (e: React.MouseEvent) => void
}

export function TimelineLeftPanel({
  groups,
  leftWidth,
  isResizing,
  dragState,
  properties,
  collaborators,
  onTaskClick,
  onTaskUpdate,
  onDividerMouseDown,
}: TimelineLeftPanelProps) {
  const isNoneGrouping = groups.length === 1 && groups[0].id === '__all__'

  return (
    <div
      className="flex-shrink-0 bg-background sticky left-0 z-20 relative"
      style={{ width: leftWidth }}
    >
      {/* Sticky header */}
      <div
        className="sticky top-0 z-20 border-b border-border border-r border-r-border bg-card flex items-end px-4 pb-1.5"
        style={{ height: TIMELINE_CONFIG.headerHeight }}
      >
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Tasks</span>
      </div>

      {/* Groups */}
      <div className="border-r border-border">
        {isNoneGrouping ? (
          // Flat — no group headers, just task rows
          groups[0].tasks.map(task => (
            <LeftTaskRow
              key={task.id}
              task={task}
              onClick={() => !dragState && onTaskClick(task.id)}
              onUpdate={updates => onTaskUpdate(task.id, updates)}
              isActive={dragState?.taskId === task.id}
              properties={properties}
              collaborators={collaborators}
            />
          ))
        ) : (
          groups.map(group => {
            const colorClass = getProgressColorClass(group.progress)
            return (
              <div key={group.id}>
                {/* Group header */}
                <div
                  style={{
                    height: TIMELINE_CONFIG.rowHeight,
                    backgroundColor: group.color ? `${group.color}0D` : undefined,
                  }}
                  className="flex items-center gap-2 px-4 border-b border-border bg-card"
                >
                  <span
                    className={cn(
                      'group-label truncate font-semibold',
                      (group.meta?.textClass || group.meta?.className || (!group.color && colorClass)) as string | undefined,
                    )}
                    style={!group.meta?.textClass && !group.meta?.className && group.color ? { color: group.color } : undefined}
                  >{group.label}</span>
                  <span className="text-[10px] text-foreground/70 tabular-nums bg-muted/50 rounded-full px-1.5 py-0.5 flex-shrink-0">{group.tasks.length}</span>
                  <div className="flex-1 flex items-center gap-2 ml-1">
                    <div className="progress-track max-w-20 h-1.5 rounded-full">
                      <div
                        className="progress-fill h-full rounded-full transition-all duration-300"
                        style={{ width: `${group.progress}%`, backgroundColor: group.color || undefined }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground tabular-nums font-medium">{group.progress}%</span>
                  </div>
                </div>

                {/* Task rows */}
                {group.tasks.map(task => (
                  <LeftTaskRow
                    key={task.id}
                    task={task}
                    onClick={() => !dragState && onTaskClick(task.id)}
                    onUpdate={updates => onTaskUpdate(task.id, updates)}
                    isActive={dragState?.taskId === task.id}
                    properties={properties}
                    collaborators={collaborators}
                  />
                ))}
              </div>
            )
          })
        )}
      </div>

      {/* Resize divider */}
      <div
        className={cn(
          'absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-30 transition-colors',
          'hover:bg-primary/40',
          isResizing && 'bg-primary/40',
        )}
        onMouseDown={onDividerMouseDown}
      />
    </div>
  )
}
