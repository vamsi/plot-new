// =============================================================================
// LIST VIEW
// Grouped list with collapsible phase sections and drag-and-drop support.
// =============================================================================

import { useState, useEffect, useCallback } from 'react'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
  type DragOverEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ChevronRightIcon, PlusIcon } from '@/components/icons'
import { MoreHorizontal, Expand, Paperclip } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Task, Phase, PlanCollaborator } from '@/types'

import type { PropertiesVisibility } from '@/components/plan'
import {
  type LayoutProps,
  calculateProgress,
  getProgressColorClass,
  getStatusConfig,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
  DoneCheckbox,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'

// =============================================================================
// TASK ROW
// Single row with compact inline-editable properties
// =============================================================================

interface TaskRowProps {
  task: Task
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  onDelete?: (taskId: string) => void
  isDragging?: boolean
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function TaskRow({ task, onClick, onUpdate, onDelete, isDragging, collaborators, properties, compactMode }: TaskRowProps) {
  const status = getStatusConfig(task.status)
  const isDone = task.is_done
  const [confirmDelete, setConfirmDelete] = useState(false)

  const handleDelete = useCallback(() => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    onDelete?.(task.id)
  }, [confirmDelete, onDelete, task.id])

  return (
    <div
      className={cn(
        'flex items-center gap-4 px-4 transition-all border-b border-border/30 group',
        'hover:bg-card-hover',
        compactMode ? 'py-1.5' : 'py-3',
        isDragging && 'bg-card-hover shadow-xs',
        isDone && 'opacity-60'
      )}
    >
      {/* Done Checkbox */}
      <DoneCheckbox size="compact" isDone={isDone} onToggle={() => onUpdate({ is_done: !isDone })} />

      {/* Status Badge */}
      <div className={cn('flex-shrink-0 px-2 py-0.5 rounded text-[10px] font-medium', status.badgeClass)}>
        {status.label}
      </div>

      {/* Title */}
      <div className="flex-1 min-w-0">
        <span
          onClick={onClick}
          className={cn(
            'text-sm text-foreground cursor-pointer hover:text-primary transition-colors',
            isDone && 'line-through text-muted-foreground'
          )}
        >
          {task.title}
        </span>
      </div>

      {/* Properties */}
      <div className="flex items-center gap-4 flex-shrink-0">
        {properties?.assignee !== false && (
          <AssigneeEditor
            variant="compact"
            assignedToId={task.assigned_to_id}
            onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
            collaborators={collaborators}
          />
        )}
        {properties?.due_date !== false && (
          <DueDateEditor
            variant="compact"
            dueDate={task.due_date}
            status={task.status}
            onSelect={date => onUpdate({ due_date: date ?? undefined })}
          />
        )}
        {properties?.priority !== false && (
          <PriorityEditor
            variant="compact"
            priority={task.priority}
            onSelect={priority => onUpdate({ priority: priority as Task['priority'] })}
          />
        )}
        {/* Attachment count */}
        {properties?.attachments !== false && (task.attachment_count ?? 0) > 0 && (
          <div className="flex items-center gap-1 text-muted-foreground">
            <Paperclip className="w-3.5 h-3.5 opacity-60" />
            <span className="text-xs">{task.attachment_count}</span>
          </div>
        )}
        {/* Delete Menu */}
        {onDelete && (
          <DropdownMenu onOpenChange={(open) => { if (!open) setConfirmDelete(false) }}>
            <DropdownMenuTrigger asChild>
              <button
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity flex-shrink-0"
              >
                <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault()
                  handleDelete()
                }}
                className={confirmDelete ? 'text-destructive font-medium' : 'text-destructive'}
              >
                {confirmDelete ? 'Confirm delete?' : 'Delete'}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// SORTABLE ROW WRAPPER
// =============================================================================

function SortableRow({ task, onClick, onUpdate, onDelete, collaborators, properties, compactMode }: Omit<TaskRowProps, 'isDragging'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskRow task={task} onClick={onClick} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} collaborators={collaborators} properties={properties} compactMode={compactMode} />
    </div>
  )
}

// =============================================================================
// PHASE GROUP
// Collapsible section containing tasks for a single phase
// =============================================================================

interface PhaseGroupProps {
  phase: Phase
  tasks: Task[]
  isExpanded: boolean
  isOver: boolean
  onToggle: () => void
  onTaskClick: (taskId: string) => void
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => void
  onTaskCreate?: (phase: string, title: string) => Promise<void>
  onOpenCreateDialog?: (phaseId: string) => void
  onTaskDelete?: (taskId: string) => void
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function PhaseGroup({
  phase,
  tasks,
  isExpanded,
  isOver,
  onToggle,
  onTaskClick,
  onTaskUpdate,
  onTaskCreate,
  onOpenCreateDialog,
  onTaskDelete,
  collaborators,
  properties,
  compactMode,
}: PhaseGroupProps) {
  const { setNodeRef } = useDroppable({
    id: `phase:${phase.id}`,
    data: { type: 'phase', phaseId: phase.id },
  })

  const [isCreating, setIsCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const progress = calculateProgress(tasks)
  const colorClass = getProgressColorClass(progress)

  const handleSubmit = async () => {
    const title = newTitle.trim()
    if (!title || isSubmitting || !onTaskCreate) return
    setIsSubmitting(true)
    try {
      await onTaskCreate(phase.id, title)
      setNewTitle('')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'mb-4 rounded-lg transition-colors',
        isOver && 'bg-primary/5 ring-2 ring-primary/20'
      )}
    >
      {/* Phase Header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-card-hover transition-colors rounded-lg"
      >
        <ChevronRightIcon
          size={16}
          className={cn('text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-90')}
        />
        <span className={cn('text-sm font-medium', colorClass)}>{phase.name}</span>
        <span className="text-sm text-muted-foreground">{tasks.length}</span>

        {/* Progress Bar */}
        <div className="flex-1 flex items-center gap-3 ml-4">
          <div className="flex-1 h-1 bg-border rounded-full overflow-hidden max-w-48">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progress}%`, backgroundColor: phase.color }}
            />
          </div>
          <span className="text-xs text-muted-foreground w-10">{progress}%</span>
        </div>
        <span className="text-xs text-muted-foreground">{phase.weeks}</span>
      </button>

      {/* Tasks */}
      {isExpanded && (
        <div className="mt-1 ml-6 border-l border-border">
          <SortableContext items={tasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
            {tasks.map(task => (
              <SortableRow
                key={task.id}
                task={task}
                onClick={() => onTaskClick(task.id)}
                onUpdate={updates => onTaskUpdate(task.id, updates)}
                onDelete={onTaskDelete}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
              />
            ))}
          </SortableContext>

          {/* Empty Drop Zone */}
          {tasks.length === 0 && (
            <div className={cn(
              'flex items-center justify-center h-12 mx-4 my-2 border-2 border-dashed rounded text-xs text-muted-foreground',
              isOver ? 'border-primary bg-primary/5' : 'border-border/50'
            )}>
              Drop here to add to {phase.name}
            </div>
          )}

          {/* Inline Create Form */}
          {isCreating ? (
            <div className="px-4 py-2 pb-4 ml-0.5">
              <input
                autoFocus
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSubmit()
                  if (e.key === 'Escape') { setIsCreating(false); setNewTitle('') }
                }}
                onBlur={() => { if (!newTitle.trim()) { setIsCreating(false); setNewTitle('') } }}
                placeholder="Task title..."
                disabled={isSubmitting}
                className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50"
              />
            </div>
          ) : (
            <div className="flex items-center gap-1 px-4 py-2 pb-4 ml-0.5">
              <button
                onClick={() => setIsCreating(true)}
                className="add-new-btn flex-1"
              >
                <PlusIcon size={14} />
                <span>Add new</span>
              </button>
              {onOpenCreateDialog && (
                <button
                  onClick={() => onOpenCreateDialog(phase.id)}
                  className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-card-hover transition-colors"
                  title="Create with details"
                >
                  <Expand className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// LIST VIEW (Main Export)
// =============================================================================

export function ListView({ phases, tasks, onTaskClick, onTaskUpdate: onTaskUpdateProp, onTaskCreate, onTaskCreateFull, onTaskDelete, collaborators, properties, compactMode }: LayoutProps) {
  const [expandedPhases, setExpandedPhases] = useState<Set<string>>(() => new Set(phases.map(p => p.id)))
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overPhaseId, setOverPhaseId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogPhase, setDialogPhase] = useState<string | undefined>(undefined)

  const handleOpenCreateDialog = (phaseId: string) => {
    setDialogPhase(phaseId)
    setDialogOpen(true)
  }

  const handleDialogSubmit = async (data: CreateTaskFormData) => {
    await onTaskCreateFull?.(data)
  }

  // Sync with parent when tasks change
  useEffect(() => {
    setLocalTasks(tasks)
  }, [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const activeTask = activeId ? localTasks.find(c => c.id === activeId) : null

  // ─────────────────────────────────────────────────────────────────────────────
  // Handlers
  // ─────────────────────────────────────────────────────────────────────────────

  const togglePhase = (phaseId: string) => {
    setExpandedPhases(prev => {
      const next = new Set(prev)
      if (next.has(phaseId)) next.delete(phaseId)
      else next.add(phaseId)
      return next
    })
  }

  const handleTaskUpdate = (taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) {
      setOverPhaseId(null)
      return
    }

    const overId = over.id as string

    // Over a phase
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      setOverPhaseId(targetPhase)

      const task = localTasks.find(c => c.id === active.id)
      if (task && task.phase_id !== targetPhase) {
        setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      }
      return
    }

    // Over another task
    const overTask = localTasks.find(c => c.id === overId)
    if (overTask) {
      setOverPhaseId(overTask.phase_id ?? null)
      const task = localTasks.find(c => c.id === active.id)
      if (task && task.phase_id !== overTask.phase_id) {
        setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: overTask.phase_id } : c))
      }
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    setOverPhaseId(null)

    if (!over || active.id === over.id) return

    const overId = over.id as string
    const task = localTasks.find(c => c.id === active.id)
    if (!task) return

    // Dropping on a phase
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      return
    }

    // Reorder within/between phases
    const overTask = localTasks.find(c => c.id === overId)
    const activeIndex = localTasks.findIndex(c => c.id === active.id)
    const overIndex = localTasks.findIndex(c => c.id === over.id)

    if (activeIndex !== -1 && overIndex !== -1) {
      const newTasks = [...localTasks]
      const [removed] = newTasks.splice(activeIndex, 1)
      if (overTask) removed.phase_id = overTask.phase_id
      newTasks.splice(overIndex, 0, removed)
      setLocalTasks(newTasks)
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <ScrollArea className="h-full">
        <div className="p-5">
          {phases.map(phase => (
            <PhaseGroup
              key={phase.id}
              phase={phase}
              tasks={localTasks.filter(c => c.phase_id === phase.id)}
              isExpanded={expandedPhases.has(phase.id)}
              isOver={overPhaseId === phase.id}
              onToggle={() => togglePhase(phase.id)}
              onTaskClick={onTaskClick}
              onTaskUpdate={handleTaskUpdate}
              onTaskCreate={onTaskCreate}
              onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
              onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
              collaborators={collaborators}
              properties={properties}
              compactMode={compactMode}
            />
          ))}
        </div>
      </ScrollArea>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <div className="bg-card border border-border rounded-lg shadow-lg">
            <TaskRow task={activeTask} onClick={() => {}} onUpdate={() => {}} isDragging />
          </div>
        )}
      </DragOverlay>

      {/* Create Task Dialog */}
      {onTaskCreateFull && (
        <CreateTaskDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          phases={phases}
          defaultPhase={dialogPhase}
          onSubmit={handleDialogSubmit}
        />
      )}
    </DndContext>
  )
}
