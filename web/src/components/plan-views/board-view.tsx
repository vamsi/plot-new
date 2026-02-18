// =============================================================================
// BOARD VIEW
// Kanban-style board with drag-and-drop support.
// Tasks are organized into columns by phase.
// =============================================================================

import { useState, useEffect, useCallback } from 'react'
import {
  DndContext,
  DragOverlay,
  closestCorners,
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
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { PlusIcon } from '@/components/icons'
import { MoreHorizontal, Expand, Paperclip } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TASK } from '@/constants'
import type { Task, Phase, PlanCollaborator } from '@/types'

import type { PropertiesVisibility } from '@/components/plan'
import {
  type LayoutProps,
  getProgressColorClass,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
  DoneCheckbox,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'

// =============================================================================
// TASK CARD
// Individual task with inline-editable properties
// =============================================================================

interface TaskCardProps {
  task: Task
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  onDelete?: (taskId: string) => void
  isDragging?: boolean
  isHighlighted?: boolean
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function TaskCard({ task, onClick, onUpdate, onDelete, isDragging, isHighlighted, collaborators, properties, compactMode }: TaskCardProps) {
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
        'task-card transition-all duration-300 group',
        isDragging && 'shadow-lg scale-[1.02] border-border-hover',
        isDone && 'opacity-60',
        isHighlighted && 'ring-2 ring-primary shadow-lg shadow-primary/30 scale-[1.02] z-10 animate-pulse'
      )}
    >
      {/* Header: Checkbox + Title + Menu */}
      <div className={cn('flex items-start justify-between gap-2', !compactMode && 'mb-3')}>
        <div className="mt-0.5">
          <DoneCheckbox size="default" isDone={isDone} onToggle={() => onUpdate({ is_done: !isDone })} />
        </div>
        <h4
          onClick={onClick}
          className={cn(
            'text-sm font-medium text-foreground leading-snug flex-1 cursor-pointer hover:text-primary transition-colors',
            isDone && 'line-through text-muted-foreground'
          )}
        >
          {task.title}
        </h4>
        {onDelete && (
          <DropdownMenu onOpenChange={(open) => { if (!open) setConfirmDelete(false) }}>
            <DropdownMenuTrigger asChild>
              <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity flex-shrink-0">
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

      {/* Properties (hidden in compact mode) */}
      {!compactMode && (
        <div className="space-y-1">
          {properties?.assignee !== false && (
            <AssigneeEditor
              assignedToId={task.assigned_to_id}
              onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
              collaborators={collaborators}
            />
          )}
          {properties?.due_date !== false && (
            <DueDateEditor
              dueDate={task.due_date}
              status={task.status}
              onSelect={date => onUpdate({ due_date: date ?? undefined })}
            />
          )}
          {properties?.priority !== false && (
            <PriorityEditor
              priority={task.priority}
              onSelect={priority => onUpdate({ priority: priority as Task['priority'] })}
            />
          )}
          {properties?.attachments !== false && (task.attachment_count ?? 0) > 0 && (
            <div className="flex items-center gap-1.5 text-muted-foreground py-0.5">
              <Paperclip className="w-3.5 h-3.5 opacity-60" />
              <span className="text-xs">{task.attachment_count}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// SORTABLE TASK WRAPPER
// Adds drag-and-drop capabilities to TaskCard
// =============================================================================

function SortableTask({ task, onClick, onUpdate, onDelete, isHighlighted, collaborators, properties, compactMode }: Omit<TaskCardProps, 'isDragging'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskCard task={task} onClick={onClick} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} isHighlighted={isHighlighted} collaborators={collaborators} properties={properties} compactMode={compactMode} />
    </div>
  )
}

// =============================================================================
// PHASE COLUMN
// Droppable column containing tasks for a single phase
// =============================================================================

interface PhaseColumnProps {
  phase: Phase
  tasks: Task[]
  onTaskClick: (taskId: string) => void
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => void
  onTaskCreate?: (phase: string, title: string) => Promise<void>
  onOpenCreateDialog?: (phaseId: string) => void
  onTaskDelete?: (taskId: string) => void
  highlightedCardId?: string | null
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function PhaseColumn({ phase, tasks, onTaskClick, onTaskUpdate, onTaskCreate, onOpenCreateDialog, onTaskDelete, highlightedCardId, collaborators, properties, compactMode }: PhaseColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `phase:${phase.id}`,
    data: { type: 'phase', phaseId: phase.id },
  })

  const [isCreating, setIsCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const colorClass = getProgressColorClass(phase.progress)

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
      style={{ width: TASK.COLUMN_WIDTH }}
      className={cn(
        'flex-shrink-0 flex flex-col h-full rounded-lg transition-colors',
        isOver && 'bg-primary/5 ring-2 ring-primary/20'
      )}
    >
      {/* Column Header */}
      <div className="flex items-center gap-2 mb-4 px-1">
        <span className={cn('column-header', colorClass)}>{phase.name}</span>
      </div>

      {/* Tasks */}
      <div className="flex-1 overflow-y-auto min-h-[100px]">
        <SortableContext items={tasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {tasks.map(task => (
              <SortableTask
                key={task.id}
                task={task}
                onClick={() => onTaskClick(task.id)}
                onUpdate={updates => onTaskUpdate(task.id, updates)}
                onDelete={onTaskDelete}
                isHighlighted={highlightedCardId === task.id}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
              />
            ))}
          </div>
        </SortableContext>

        {/* Empty State */}
        {tasks.length === 0 && (
          <div className={cn(
            'flex items-center justify-center h-20 border-2 border-dashed rounded-lg text-sm text-muted-foreground',
            isOver ? 'border-primary bg-primary/5' : 'border-border/50'
          )}>
            Drop here
          </div>
        )}

        {/* Inline Create Form */}
        {isCreating ? (
          <div className="mt-3 px-1 pb-4">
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
          <div className="flex items-center gap-1 mt-3 px-1 pb-4">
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
    </div>
  )
}

// =============================================================================
// BOARD VIEW (Main Export)
// =============================================================================

export function BoardView({ phases, tasks, onTaskClick, highlightedCardId, onTaskUpdate: onTaskUpdateProp, onTaskCreate, onTaskCreateFull, onTaskDelete, collaborators, properties, compactMode }: LayoutProps) {
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogPhase, setDialogPhase] = useState<string | undefined>(undefined)

  const handleOpenCreateDialog = (phaseId: string) => {
    setDialogPhase(phaseId)
    setDialogOpen(true)
  }

  const handleDialogSubmit = async (data: CreateTaskFormData) => {
    await onTaskCreateFull?.(data)
  }

  // Sync with parent when tasks change (filtering, etc.)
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

  const handleTaskUpdate = (taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) return

    const task = localTasks.find(c => c.id === active.id)
    if (!task) return

    const overId = over.id as string

    // Dropping over a phase column
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      if (task.phase_id !== targetPhase) {
        setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      }
      return
    }

    // Dropping over another task
    const overTask = localTasks.find(c => c.id === overId)
    if (overTask && task.phase_id !== overTask.phase_id) {
      setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: overTask.phase_id } : c))
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) return

    const task = localTasks.find(c => c.id === active.id)
    if (!task) return

    const overId = over.id as string

    // Dropping on a phase column
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      setLocalTasks(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      return
    }

    // Dropping on another task - reorder
    const overTask = localTasks.find(c => c.id === overId)
    if (!overTask || task.id === overTask.id) return

    const activeIndex = localTasks.findIndex(c => c.id === active.id)
    const overIndex = localTasks.findIndex(c => c.id === over.id)

    const newTasks = [...localTasks]
    const [removed] = newTasks.splice(activeIndex, 1)
    removed.phase_id = overTask.phase_id
    newTasks.splice(overIndex, 0, removed)

    setLocalTasks(newTasks)
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <ScrollArea className="h-full">
        <div className="p-5 pb-8">
          <div className="flex gap-6">
            {phases.map(phase => (
              <PhaseColumn
                key={phase.id}
                phase={phase}
                tasks={localTasks.filter(c => c.phase_id === phase.id)}
                onTaskClick={onTaskClick}
                onTaskUpdate={handleTaskUpdate}
                onTaskCreate={onTaskCreate}
                onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
                onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
                highlightedCardId={highlightedCardId}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
              />
            ))}
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <div style={{ width: TASK.COLUMN_WIDTH }}>
            <TaskCard task={activeTask} onClick={() => {}} onUpdate={() => {}} isDragging />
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
