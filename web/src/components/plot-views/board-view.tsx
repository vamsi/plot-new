// =============================================================================
// BOARD VIEW
// Kanban-style board with drag-and-drop support.
// Tasks are organized into columns by group (phase, status, priority, etc.)
// =============================================================================

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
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
import type { Task, PlotCollaborator, PropertyDefinition } from '@/types'

import type { PropertiesVisibility } from '@/components/plot'
import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  getProgressColorClass,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
  DoneCheckbox,
  CustomPropertyEditor,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'
import { useVirtualList } from '@/hooks/use-virtual-list'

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
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
}

function TaskCard({ task, onClick, onUpdate, onDelete, isDragging, isHighlighted, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange }: TaskCardProps) {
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
          {/* Custom property values (max 3) */}
          {propertyDefinitions && propertyDefinitions
            .filter(pd => !pd.is_system && properties?.[pd.id] !== false && task.properties?.[pd.id]?.value !== undefined)
            .slice(0, 3)
            .map(pd => (
              <CustomPropertyEditor
                key={pd.id}
                variant="compact"
                definition={pd}
                value={task.properties?.[pd.id]}
                onValueChange={data => onPropertyValueChange?.(task.id, pd.id, data)}
                collaborators={collaborators}
              />
            ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// SORTABLE TASK WRAPPER
// Adds drag-and-drop capabilities to TaskCard
// =============================================================================

function SortableTask({ task, onClick, onUpdate, onDelete, isHighlighted, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange }: Omit<TaskCardProps, 'isDragging'>) {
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
      <TaskCard task={task} onClick={onClick} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} isHighlighted={isHighlighted} collaborators={collaborators} properties={properties} compactMode={compactMode} propertyDefinitions={propertyDefinitions} onPropertyValueChange={onPropertyValueChange} />
    </div>
  )
}

// =============================================================================
// GROUP COLUMN
// Droppable column containing tasks for a single group
// =============================================================================

interface GroupColumnProps {
  group: TaskGroup
  onTaskClick: (taskId: string) => void
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => void
  onInlineCreate?: (group: TaskGroup, title: string) => Promise<void>
  onOpenCreateDialog?: (group: TaskGroup) => void
  onTaskDelete?: (taskId: string) => void
  highlightedCardId?: string | null
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  isNoneGroup?: boolean
}

function GroupColumn({ group, onTaskClick, onTaskUpdate, onInlineCreate, onOpenCreateDialog, onTaskDelete, highlightedCardId, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange, isNoneGroup }: GroupColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `group:${group.id}`,
    data: { type: 'group', groupId: group.id },
  })

  const { parentRef, virtualizer, virtualItems, totalSize } = useVirtualList({
    count: group.tasks.length,
    estimateSize: compactMode ? 56 : 98,
    overscan: 15,
  })

  const [isCreating, setIsCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const colorClass = getProgressColorClass(group.progress)

  const handleSubmit = async () => {
    const title = newTitle.trim()
    if (!title || isSubmitting || !onInlineCreate) return
    setIsSubmitting(true)
    try {
      await onInlineCreate(group, title)
      setNewTitle('')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      ref={setNodeRef}
      style={isNoneGroup ? undefined : { width: TASK.COLUMN_WIDTH }}
      className={cn(
        'flex-shrink-0 flex flex-col h-full rounded-lg transition-colors',
        isNoneGroup && 'flex-1 min-w-[300px]',
        isOver && 'bg-primary/5 ring-2 ring-primary/20'
      )}
    >
      {/* Column Header */}
      <div className="flex items-center gap-2 mb-4 px-1">
        {group.color && (
          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: group.color }} />
        )}
        <span className={cn('column-header', !group.color && colorClass)}>{group.label}</span>
        <span className="text-xs text-muted-foreground">{group.tasks.length}</span>
      </div>

      {/* Tasks */}
      <div ref={parentRef} className="flex-1 overflow-y-auto min-h-[100px]">
        <SortableContext items={group.tasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
          <div style={{ height: totalSize, position: 'relative' }}>
            {virtualItems.map(vItem => {
              const task = group.tasks[vItem.index]
              return (
                <div
                  key={task.id}
                  data-index={vItem.index}
                  ref={virtualizer.measureElement}
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    transform: `translateY(${vItem.start}px)`,
                  }}
                >
                  <div className="pb-2">
                    <SortableTask
                      task={task}
                      onClick={() => onTaskClick(task.id)}
                      onUpdate={updates => onTaskUpdate(task.id, updates)}
                      onDelete={onTaskDelete}
                      isHighlighted={highlightedCardId === task.id}
                      collaborators={collaborators}
                      properties={properties}
                      compactMode={compactMode}
                      propertyDefinitions={propertyDefinitions}
                      onPropertyValueChange={onPropertyValueChange}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </SortableContext>

        {/* Empty State */}
        {group.tasks.length === 0 && (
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
                onClick={() => onOpenCreateDialog(group)}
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
// HELPERS
// =============================================================================

/** Build CreateTaskFormData defaults from a TaskGroup */
function groupToDefaults(group: TaskGroup): Partial<CreateTaskFormData> {
  if (!group.fieldValue) return {}
  if (group.fieldKey === 'phase_id') return { phase_id: group.fieldValue }
  if (group.fieldKey === 'status') return { status: group.fieldValue as CreateTaskFormData['status'] }
  if (group.fieldKey === 'priority') return { priority: group.fieldValue as CreateTaskFormData['priority'] }
  if (group.fieldKey.startsWith('prop:')) {
    const propId = group.fieldKey.slice(5)
    return { customPropertyValues: { [propId]: { value_option_id: group.fieldValue } } }
  }
  return {}
}

/** Read the task's current value for the active groupBy field */
function getTaskFieldValue(task: Task, fieldKey: string): string | undefined {
  if (fieldKey === 'phase_id') return task.phase_id
  if (fieldKey === 'status') return task.status
  if (fieldKey === 'priority') return task.priority
  if (fieldKey.startsWith('prop:')) return task.properties?.[fieldKey.slice(5)]?.option?.id
  return undefined
}

// =============================================================================
// BOARD VIEW (Main Export)
// =============================================================================

export function BoardView({ phases, tasks, onTaskClick, highlightedCardId, onTaskUpdate: onTaskUpdateProp, onTaskCreate, onTaskCreateFull, onTaskDelete, collaborators, properties, compactMode, propertyDefinitions, viewSettings, onPropertyValueChange }: LayoutProps) {
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogDefaults, setDialogDefaults] = useState<Partial<CreateTaskFormData>>({})

  // Ref to capture the dragged task's original group value at drag-start.
  // Compared at drag-end to decide whether to persist to API.
  const dragStartValueRef = useRef<string | undefined>(undefined)

  const currentGroupBy = viewSettings?.groupBy ?? 'phase'

  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    phases,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, phases, propertyDefinitions])

  // Stable fieldKey derived from setting, not from groups (avoids re-deriving on every recompute)
  const fieldKey = useMemo(() => {
    if (currentGroupBy === 'status') return 'status'
    if (currentGroupBy === 'priority') return 'priority'
    if (currentGroupBy.startsWith('prop:')) return currentGroupBy
    return 'phase_id'
  }, [currentGroupBy])

  const handleOpenCreateDialog = (group: TaskGroup) => {
    setDialogDefaults(groupToDefaults(group))
    setDialogOpen(true)
  }

  const handleInlineCreate = async (group: TaskGroup, title: string) => {
    if (group.fieldKey === 'phase_id' && group.fieldValue && onTaskCreate) {
      await onTaskCreate(group.fieldValue, title)
      return
    }
    if (onTaskCreateFull) {
      await onTaskCreateFull({ title, ...groupToDefaults(group) })
    }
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

  /**
   * Move a task to a different group — LOCAL STATE ONLY, no API call.
   * Called during drag-over for instant visual feedback.
   */
  const moveTaskLocally = useCallback((taskId: string, targetFieldValue: string) => {
    setLocalTasks(prev => {
      const task = prev.find(t => t.id === taskId)
      if (!task) return prev

      // Already in this group? Skip.
      if (getTaskFieldValue(task, fieldKey) === targetFieldValue) return prev

      if (fieldKey === 'phase_id' || fieldKey === 'status' || fieldKey === 'priority') {
        return prev.map(c => c.id === taskId ? { ...c, [fieldKey]: targetFieldValue } : c)
      }

      if (fieldKey.startsWith('prop:')) {
        const propId = fieldKey.slice(5)
        const propDef = propertyDefinitions?.find(pd => pd.id === propId)
        const option = propDef?.options.find(o => o.id === targetFieldValue)
        if (!option) return prev
        return prev.map(c => {
          if (c.id !== taskId) return c
          return {
            ...c,
            properties: {
              ...c.properties,
              [propId]: {
                value: option.label,
                option: { id: option.id, value: option.value, label: option.label, color: option.color },
              },
            },
          }
        })
      }

      return prev
    })
  }, [fieldKey, propertyDefinitions])

  /**
   * Persist a group change to the API — called ONCE on drag-end.
   */
  const persistGroupChange = useCallback((taskId: string, newValue: string) => {
    if (fieldKey === 'phase_id' || fieldKey === 'status' || fieldKey === 'priority') {
      onTaskUpdateProp?.(taskId, { [fieldKey]: newValue })
    } else if (fieldKey.startsWith('prop:')) {
      const propId = fieldKey.slice(5)
      onPropertyValueChange?.(taskId, propId, { value_option_id: newValue })
    }
  }, [fieldKey, onTaskUpdateProp, onPropertyValueChange])

  const handleDragStart = (event: DragStartEvent) => {
    const taskId = event.active.id as string
    setActiveId(taskId)
    // Snapshot the task's current group value so we can diff on drag-end
    const task = localTasks.find(c => c.id === taskId)
    dragStartValueRef.current = task ? getTaskFieldValue(task, fieldKey) : undefined
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) return

    const overId = over.id as string

    // Find target group's fieldValue
    let targetValue: string | undefined
    if (overId.startsWith('group:')) {
      const gid = overId.slice(6)
      targetValue = groups.find(g => g.id === gid)?.fieldValue
    } else {
      // Over a task — infer from the task's current field value
      const overTask = localTasks.find(c => c.id === overId)
      if (overTask) targetValue = getTaskFieldValue(overTask, fieldKey)
    }

    if (targetValue) {
      moveTaskLocally(active.id as string, targetValue)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    const originalValue = dragStartValueRef.current
    dragStartValueRef.current = undefined
    setActiveId(null)

    if (!over) return

    const task = localTasks.find(c => c.id === active.id)
    if (!task) return

    // Persist group change to API if the value actually changed
    const currentValue = getTaskFieldValue(task, fieldKey)
    if (currentValue && currentValue !== originalValue) {
      persistGroupChange(task.id, currentValue)
    }

    const overId = over.id as string

    // Dropping on another task — reorder within the array
    if (!overId.startsWith('group:') && active.id !== over.id) {
      const activeIndex = localTasks.findIndex(c => c.id === active.id)
      const overIndex = localTasks.findIndex(c => c.id === over.id)

      if (activeIndex !== -1 && overIndex !== -1) {
        const newTasks = [...localTasks]
        const [removed] = newTasks.splice(activeIndex, 1)
        newTasks.splice(overIndex, 0, removed)
        setLocalTasks(newTasks)
      }
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────────

  const isNoneGrouping = currentGroupBy === 'none' || (groups.length === 1 && groups[0].id === '__all__')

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
            {groups.map(group => (
              <GroupColumn
                key={group.id}
                group={group}
                onTaskClick={onTaskClick}
                onTaskUpdate={handleTaskUpdate}
                onInlineCreate={(onTaskCreate || onTaskCreateFull) ? handleInlineCreate : undefined}
                onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
                onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
                highlightedCardId={highlightedCardId}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
                isNoneGroup={isNoneGrouping}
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
          defaults={dialogDefaults}
          onSubmit={handleDialogSubmit}
        />
      )}
    </DndContext>
  )
}
