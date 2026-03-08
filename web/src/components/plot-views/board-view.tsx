// =============================================================================
// BOARD VIEW
// Kanban-style board with drag-and-drop support.
// Tasks are organized into columns by group (status, priority, custom property, etc.)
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
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { PlusIcon } from '@/components/icons'
import { MoreHorizontal, Expand, Paperclip, MessageSquare, Sparkles } from 'lucide-react'
import { ArtifactPreviewModal } from './shared'
import { cn } from '@/lib/utils'
import { TASK } from '@/constants'
import type { Task, PlotCollaborator, PropertyDefinition } from '@/types'

import type { PropertiesVisibility } from '@/components/plot'
import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  getProgressColorClass,
  DoneCheckbox,
  CustomPropertyEditor,
  EmptyGroupState,
  ViewInfoBar,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'
import { useVirtualList } from './use-virtual-list'

// =============================================================================
// TASK CARD
// Individual task with inline-editable properties
// =============================================================================

interface TaskCardProps {
  task: Task
  onClick?: () => void
  onUpdate: (updates: Partial<Task>) => void
  onDelete?: (taskId: string) => void
  isDragging?: boolean
  isHighlighted?: boolean
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  onArtifactClick?: (taskId: string, taskTitle: string) => void
}

/** Max custom properties shown inline before collapsing into "+N more" popover (cards are narrower than list rows) */
const MAX_VISIBLE_CARD_PROPS = 3

function TaskCard({ task, onClick, onUpdate, onDelete, isDragging, isHighlighted, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange, onArtifactClick }: TaskCardProps) {
  const isDone = task.status === 'done'
  const [confirmDelete, setConfirmDelete] = useState(false)

  const visibleProps = useMemo(() =>
    propertyDefinitions?.filter(pd => pd.system_key !== 'status' && properties?.[pd.id] !== false) ?? [],
    [propertyDefinitions, properties]
  )
  const inlineProps = visibleProps.slice(0, MAX_VISIBLE_CARD_PROPS)
  const overflowProps = visibleProps.slice(MAX_VISIBLE_CARD_PROPS)

  const handleDelete = useCallback(() => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    onDelete?.(task.id)
  }, [confirmDelete, onDelete, task.id])

  return (
    <div
      tabIndex={0}
      onClick={onClick}
      className={cn(
        'task-card transition-all duration-300 group focus-ring rounded-xl',
        onClick && 'cursor-pointer',
        'shadow-sm hover:shadow-md',
        isDragging && 'shadow-lg scale-[1.02] border-border-hover',
        isDone && 'task-done',
        isHighlighted && 'ring-2 ring-primary shadow-lg shadow-primary/30 scale-[1.02] z-10 animate-card-glow'
      )}
    >
      {/* Header: Checkbox + Title + Menu */}
      <div className={cn('flex items-start justify-between gap-2', !compactMode && 'mb-3')}>
        {properties?.checkbox !== false && (
          <div className="mt-0.5" onClick={e => e.stopPropagation()}>
            <DoneCheckbox size="default" isDone={isDone} onToggle={() => onUpdate({ status: isDone ? 'todo' : 'done' })} />
          </div>
        )}
        <h4
          className={cn(
            'task-title leading-snug flex-1 text-truncate-2',
            isDone && 'task-title-done'
          )}
        >
          {properties?.task_key && task.key && <span className="text-muted-foreground text-xs font-mono mr-1.5">{task.key}</span>}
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
          {inlineProps.map(pd => (
            <CustomPropertyEditor
              key={pd.id}
              variant="compact"
              definition={pd}
              task={task}
              onTaskUpdate={onUpdate}
              value={task.properties?.[pd.id]}
              onValueChange={data => onPropertyValueChange?.(task.id, pd.id, data)}
              collaborators={collaborators}
            />
          ))}
          {overflowProps.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  onClick={e => e.stopPropagation()}
                  className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                >
                  +{overflowProps.length} more
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="start"
                className="w-56 p-2 space-y-1.5"
                onClick={e => e.stopPropagation()}
              >
                {overflowProps.map(pd => (
                  <div key={pd.id} className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground truncate w-16 flex-shrink-0">{pd.name}</span>
                    <div className="flex-1 min-w-0">
                      <CustomPropertyEditor
                        variant="compact"
                        definition={pd}
                        task={task}
                        onTaskUpdate={onUpdate}
                        value={task.properties?.[pd.id]}
                        onValueChange={data => onPropertyValueChange?.(task.id, pd.id, data)}
                        collaborators={collaborators}
                      />
                    </div>
                  </div>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {properties?.artifacts !== false && (task.artifact_count ?? 0) > 0 && (
            <button
              onClick={(e) => { e.stopPropagation(); onArtifactClick?.(task.id, task.title) }}
              className="flex items-center gap-1.5 text-muted-foreground py-0.5 hover:text-foreground transition-colors"
            >
              <Paperclip className="w-3.5 h-3.5 opacity-60" />
              <span className="text-xs">{task.artifact_count}</span>
            </button>
          )}
          {(task.comment_count ?? 0) > 0 && (
            <span className="flex items-center gap-1 text-muted-foreground py-0.5">
              <MessageSquare className="w-3.5 h-3.5 opacity-60" />
              <span className="text-xs">{task.comment_count}</span>
            </span>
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

function SortableTask({ task, onClick, onUpdate, onDelete, isHighlighted, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange, onArtifactClick }: Omit<TaskCardProps, 'isDragging'> & { onClick: () => void }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id })

  const wasDragged = useRef(false)

  useEffect(() => {
    if (isDragging) wasDragged.current = true
  }, [isDragging])

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const handleClick = useCallback((e: React.MouseEvent) => {
    // Don't navigate if we just finished a drag
    if (wasDragged.current) {
      wasDragged.current = false
      return
    }
    // Don't navigate if click was on an interactive child
    const target = e.target as HTMLElement
    if (target.closest('button, a, input, textarea, select, [role="combobox"], [role="option"], [role="menuitem"], [role="listbox"], [data-radix-collection-item]')) return
    onClick()
  }, [onClick])

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} onClickCapture={handleClick} className="cursor-pointer">
      <TaskCard task={task} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} isHighlighted={isHighlighted} collaborators={collaborators} properties={properties} compactMode={compactMode} propertyDefinitions={propertyDefinitions} onPropertyValueChange={onPropertyValueChange} onArtifactClick={onArtifactClick} />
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
  highlightedTaskId?: string | null
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  isNoneGroup?: boolean
  onArtifactClick?: (taskId: string, taskTitle: string) => void
  onRefineGroup?: (group: TaskGroup) => void
}

function GroupColumn({ group, onTaskClick, onTaskUpdate, onInlineCreate, onOpenCreateDialog, onTaskDelete, highlightedTaskId, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange, isNoneGroup, onArtifactClick, onRefineGroup }: GroupColumnProps) {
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
      style={{
        ...(isNoneGroup ? {} : { width: TASK.COLUMN_WIDTH }),
        ...(group.color && !isOver ? {
          backgroundColor: `${group.color}0A`,
          borderColor: `${group.color}25`,
        } : {}),
      }}
      className={cn(
        'group/col flex-shrink-0 flex flex-col h-full rounded-xl transition-colors border border-border/40 p-3',
        !group.color && 'bg-card/80 backdrop-blur-sm',
        isNoneGroup && 'flex-1 min-w-[300px]',
        isOver && 'bg-primary/5 ring-2 ring-primary/20 border-primary/30'
      )}
    >
      {/* Column Header */}
      <div className="flex items-center gap-2 mb-3 min-w-0">
        <span
          className={cn(
            'text-sm font-semibold tracking-tight truncate min-w-0',
            (group.meta?.textClass || group.meta?.className || (!group.color && colorClass)) as string | undefined,
          )}
          style={!group.meta?.textClass && !group.meta?.className && group.color ? { color: group.color } : undefined}
        >{group.label}</span>
        <span className="text-[11px] text-foreground/70 tabular-nums bg-muted/50 rounded-full px-1.5 py-0.5 min-w-[20px] text-center flex-shrink-0">{group.tasks.length}</span>
        {onRefineGroup && (
          <button
            onClick={() => onRefineGroup(group)}
            className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors opacity-0 group-hover/col:opacity-100 flex-shrink-0 ml-auto"
            title="Refine with AI"
          >
            <Sparkles className="size-3.5" />
          </button>
        )}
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
                      isHighlighted={highlightedTaskId === task.id}
                      collaborators={collaborators}
                      properties={properties}
                      compactMode={compactMode}
                      propertyDefinitions={propertyDefinitions}
                      onPropertyValueChange={onPropertyValueChange}
                      onArtifactClick={onArtifactClick}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </SortableContext>

        {/* Empty State */}
        {group.tasks.length === 0 && (
          <EmptyGroupState label={group.label} isOver={isOver} variant="column" />
        )}

        {/* Inline Create Form */}
        {isCreating ? (
          <div className="mt-3 pb-1">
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
              className="inline-input"
            />
          </div>
        ) : (
          <div className="flex items-center gap-1 mt-3 pb-1">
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
                className="icon-btn-muted"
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
  if (fieldKey === 'status') return task.status
  if (fieldKey === 'priority') return task.priority ?? undefined
  if (fieldKey.startsWith('prop:')) return task.properties?.[fieldKey.slice(5)]?.option?.id
  return undefined
}

// =============================================================================
// BOARD VIEW (Main Export)
// =============================================================================

export function BoardView({ tasks, onTaskClick, highlightedTaskId, onTaskUpdate: onTaskUpdateProp, onTaskCreate: _onTaskCreate, onTaskCreateFull, onTaskDelete, collaborators, properties, compactMode, propertyDefinitions, viewSettings, onPropertyValueChange, onRefineGroup }: LayoutProps) {
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogDefaults, setDialogDefaults] = useState<Partial<CreateTaskFormData>>({})
  const [artifactModalTask, setArtifactModalTask] = useState<{ id: string; title: string } | null>(null)

  // Ref to capture the dragged task's original group value at drag-start.
  // Compared at drag-end to decide whether to persist to API.
  const dragStartValueRef = useRef<string | undefined>(undefined)

  const currentGroupBy = viewSettings?.groupBy ?? 'status'

  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, propertyDefinitions])

  // Stable fieldKey derived from setting, not from groups (avoids re-deriving on every recompute)
  const fieldKey = useMemo(() => {
    if (currentGroupBy === 'status') return 'status'
    if (currentGroupBy === 'priority') return 'priority'
    if (currentGroupBy.startsWith('prop:')) return currentGroupBy
    return 'none'
  }, [currentGroupBy])

  const localTaskMap = useMemo(() => new Map(localTasks.map(t => [t.id, t])), [localTasks])
  const propDefMap = useMemo(() => new Map(propertyDefinitions?.map(pd => [pd.id, pd]) ?? []), [propertyDefinitions])
  const groupMap = useMemo(() => new Map(groups.map(g => [g.id, g])), [groups])

  const handleOpenCreateDialog = (group: TaskGroup) => {
    setDialogDefaults(groupToDefaults(group))
    setDialogOpen(true)
  }

  const handleInlineCreate = async (group: TaskGroup, title: string) => {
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

  const activeTask = activeId ? localTaskMap.get(activeId) ?? null : null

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
      const currentVal = getTaskFieldValue(task, fieldKey) ?? ''
      if (currentVal === targetFieldValue) return prev

      if (fieldKey === 'status' || fieldKey === 'priority') {
        // Empty string means "clear" (e.g. dragging to "No Priority")
        const newValue = targetFieldValue || null
        return prev.map(c => c.id === taskId ? { ...c, [fieldKey]: newValue } : c)
      }

      if (fieldKey.startsWith('prop:')) {
        const propId = fieldKey.slice(5)
        const propDef = propDefMap.get(propId)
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
  }, [fieldKey, propDefMap])

  /**
   * Persist a group change to the API — called ONCE on drag-end.
   */
  const persistGroupChange = useCallback((taskId: string, newValue: string) => {
    if (fieldKey === 'status' || fieldKey === 'priority') {
      // Empty string means "clear" (e.g. dragging to "No Priority")
      onTaskUpdateProp?.(taskId, { [fieldKey]: newValue || null })
    } else if (fieldKey.startsWith('prop:')) {
      const propId = fieldKey.slice(5)
      onPropertyValueChange?.(taskId, propId, { value_option_id: newValue })
    }
  }, [fieldKey, onTaskUpdateProp, onPropertyValueChange])

  const handleDragStart = (event: DragStartEvent) => {
    const taskId = event.active.id as string
    setActiveId(taskId)
    // Snapshot the task's current group value so we can diff on drag-end
    const task = localTaskMap.get(taskId)
    dragStartValueRef.current = task ? getTaskFieldValue(task, fieldKey) : undefined
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) return

    const overId = over.id as string

    // Find target group's fieldValue (undefined means "no value" group like "No Priority")
    let targetValue: string | undefined
    if (overId.startsWith('group:')) {
      const gid = overId.slice(6)
      const targetGroup = groupMap.get(gid)
      // Use empty string for groups with no fieldValue (e.g. "No Priority")
      targetValue = targetGroup ? (targetGroup.fieldValue ?? '') : undefined
    } else {
      // Over a task — infer from the task's current field value
      const overTask = localTaskMap.get(overId)
      if (overTask) targetValue = getTaskFieldValue(overTask, fieldKey) ?? ''
    }

    if (targetValue !== undefined) {
      moveTaskLocally(active.id as string, targetValue)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    const originalValue = dragStartValueRef.current
    dragStartValueRef.current = undefined
    setActiveId(null)

    if (!over) return

    const task = localTaskMap.get(active.id as string)
    if (!task) return

    // Persist group change to API if the value actually changed
    const currentValue = getTaskFieldValue(task, fieldKey) ?? ''
    if (currentValue !== (originalValue ?? '')) {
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

  const doneCount = useMemo(() => localTasks.filter(t => t.status === 'done').length, [localTasks])

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="h-full flex flex-col">
        <ViewInfoBar taskCount={localTasks.length} doneCount={doneCount} />
        <ScrollArea className="flex-1 min-h-0">
        <div className="p-4 pb-8">
          <div className="flex gap-4">
            {groups.map(group => (
              <GroupColumn
                key={group.id}
                group={group}
                onTaskClick={onTaskClick}
                onTaskUpdate={handleTaskUpdate}
                onInlineCreate={onTaskCreateFull ? handleInlineCreate : undefined}
                onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
                onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
                highlightedTaskId={highlightedTaskId}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
                isNoneGroup={isNoneGrouping}
                onArtifactClick={(taskId, taskTitle) => setArtifactModalTask({ id: taskId, title: taskTitle })}
                onRefineGroup={onRefineGroup}
              />
            ))}
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <div style={isNoneGrouping ? undefined : { width: TASK.COLUMN_WIDTH }}>
            <TaskCard
              task={activeTask}
              onUpdate={() => {}}
              isDragging
              collaborators={collaborators}
              properties={properties}
              compactMode={compactMode}
              propertyDefinitions={propertyDefinitions}
            />
          </div>
        )}
      </DragOverlay>

      {/* Create Task Dialog */}
      {onTaskCreateFull && (
        <CreateTaskDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          defaults={dialogDefaults}
          onSubmit={handleDialogSubmit}
        />
      )}

      {/* Artifact Preview Modal */}
      <ArtifactPreviewModal
        open={!!artifactModalTask}
        onOpenChange={(open) => { if (!open) setArtifactModalTask(null) }}
        taskId={artifactModalTask?.id ?? ''}
        taskTitle={artifactModalTask?.title ?? ''}
      />
    </DndContext>
  )
}
