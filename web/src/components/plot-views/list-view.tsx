// =============================================================================
// LIST VIEW
// Grouped list with collapsible sections and drag-and-drop support.
// Tasks are organized into groups by phase, status, priority, or custom property.
// =============================================================================

import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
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
import type { Task, PlotCollaborator, PropertyDefinition } from '@/types'

import type { PropertiesVisibility } from '@/components/plot'
import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  getProgressColorClass,
  getStatusConfig,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
  DoneCheckbox,
  CustomPropertyEditor,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'
import { useVirtualList } from '@/hooks/use-virtual-list'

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
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
}

function TaskRow({ task, onClick, onUpdate, onDelete, isDragging, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange }: TaskRowProps) {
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
        {/* Custom property values */}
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

function SortableRow({ task, onClick, onUpdate, onDelete, collaborators, properties, compactMode, propertyDefinitions, onPropertyValueChange }: Omit<TaskRowProps, 'isDragging'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskRow task={task} onClick={onClick} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} collaborators={collaborators} properties={properties} compactMode={compactMode} propertyDefinitions={propertyDefinitions} onPropertyValueChange={onPropertyValueChange} />
    </div>
  )
}

// =============================================================================
// GROUP SECTION
// Collapsible section containing tasks for a single group
// =============================================================================

interface GroupSectionProps {
  group: TaskGroup
  isExpanded: boolean
  isOver: boolean
  onToggle: () => void
  onTaskClick: (taskId: string) => void
  onTaskUpdate: (taskId: string, updates: Partial<Task>) => void
  onInlineCreate?: (group: TaskGroup, title: string) => Promise<void>
  onOpenCreateDialog?: (group: TaskGroup) => void
  onTaskDelete?: (taskId: string) => void
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
}

function GroupSection({
  group,
  isExpanded,
  isOver,
  onToggle,
  onTaskClick,
  onTaskUpdate,
  onInlineCreate,
  onOpenCreateDialog,
  onTaskDelete,
  collaborators,
  properties,
  compactMode,
  propertyDefinitions,
  onPropertyValueChange,
}: GroupSectionProps) {
  const { setNodeRef } = useDroppable({
    id: `group:${group.id}`,
    data: { type: 'group', groupId: group.id },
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
      className={cn(
        'mb-4 rounded-lg transition-colors',
        isOver && 'bg-primary/5 ring-2 ring-primary/20'
      )}
    >
      {/* Group Header */}
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-card-hover transition-colors rounded-lg"
      >
        <ChevronRightIcon
          size={16}
          className={cn('text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-90')}
        />
        {group.color && (
          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: group.color }} />
        )}
        <span className={cn('text-sm font-medium', !group.color && colorClass)}>{group.label}</span>
        <span className="text-sm text-muted-foreground">{group.tasks.length}</span>

        {/* Progress Bar */}
        <div className="flex-1 flex items-center gap-3 ml-4">
          <div className="flex-1 h-1 bg-border rounded-full overflow-hidden max-w-48">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${group.progress}%`, backgroundColor: group.color || undefined }}
            />
          </div>
          <span className="text-xs text-muted-foreground w-10">{group.progress}%</span>
        </div>
        {typeof group.meta?.weeks === 'string' && (
          <span className="text-xs text-muted-foreground">{group.meta.weeks}</span>
        )}
      </button>

      {/* Tasks */}
      {isExpanded && (
        <div className="mt-1 ml-6 border-l border-border">
          <SortableContext items={group.tasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
            {group.tasks.map(task => (
              <SortableRow
                key={task.id}
                task={task}
                onClick={() => onTaskClick(task.id)}
                onUpdate={updates => onTaskUpdate(task.id, updates)}
                onDelete={onTaskDelete}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
              />
            ))}
          </SortableContext>

          {/* Empty Drop Zone */}
          {group.tasks.length === 0 && (
            <div className={cn(
              'flex items-center justify-center h-12 mx-4 my-2 border-2 border-dashed rounded text-xs text-muted-foreground',
              isOver ? 'border-primary bg-primary/5' : 'border-border/50'
            )}>
              Drop here to add to {group.label}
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
      )}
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
// LIST VIEW (Main Export)
// =============================================================================

export function ListView({ phases, tasks, onTaskClick, onTaskUpdate: onTaskUpdateProp, onTaskCreate, onTaskCreateFull, onTaskDelete, collaborators, properties, compactMode, propertyDefinitions, viewSettings, onPropertyValueChange }: LayoutProps) {
  const currentGroupBy = viewSettings?.groupBy ?? 'phase'

  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overGroupId, setOverGroupId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogDefaults, setDialogDefaults] = useState<Partial<CreateTaskFormData>>({})

  // Ref to snapshot the dragged task's group value at drag-start
  const dragStartValueRef = useRef<string | undefined>(undefined)

  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    phases,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, phases, propertyDefinitions])

  // Stable fieldKey derived from setting (not from groups)
  const fieldKey = useMemo(() => {
    if (currentGroupBy === 'status') return 'status'
    if (currentGroupBy === 'priority') return 'priority'
    if (currentGroupBy.startsWith('prop:')) return currentGroupBy
    return 'phase_id'
  }, [currentGroupBy])

  // Expanded groups state — re-initialize when groupBy changes
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(groups.map(g => g.id)))
  useEffect(() => {
    setExpandedGroups(new Set(groups.map(g => g.id)))
  }, [currentGroupBy]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const handleTaskUpdate = (taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }

  /** Move a task to a different group — LOCAL STATE ONLY, no API call. */
  const moveTaskLocally = useCallback((taskId: string, targetFieldValue: string) => {
    setLocalTasks(prev => {
      const task = prev.find(t => t.id === taskId)
      if (!task) return prev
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

  /** Persist a group change to the API — called ONCE on drag-end. */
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
    const task = localTasks.find(c => c.id === taskId)
    dragStartValueRef.current = task ? getTaskFieldValue(task, fieldKey) : undefined
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) {
      setOverGroupId(null)
      return
    }

    const overId = over.id as string

    // Find target group's fieldValue
    let targetValue: string | undefined
    let targetGid: string | undefined
    if (overId.startsWith('group:')) {
      targetGid = overId.slice(6)
      targetValue = groups.find(g => g.id === targetGid)?.fieldValue
    } else {
      const overTask = localTasks.find(c => c.id === overId)
      if (overTask) {
        targetValue = getTaskFieldValue(overTask, fieldKey)
        // Find group id for highlight
        targetGid = groups.find(g => g.fieldValue === targetValue)?.id
      }
    }

    setOverGroupId(targetGid ?? null)
    if (targetValue) {
      moveTaskLocally(active.id as string, targetValue)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    const originalValue = dragStartValueRef.current
    dragStartValueRef.current = undefined
    setActiveId(null)
    setOverGroupId(null)

    if (!over || active.id === over.id) return

    const task = localTasks.find(c => c.id === active.id)
    if (!task) return

    // Persist group change to API if value changed
    const currentValue = getTaskFieldValue(task, fieldKey)
    if (currentValue && currentValue !== originalValue) {
      persistGroupChange(task.id, currentValue)
    }

    const overId = over.id as string

    // Dropping on a task — reorder
    if (!overId.startsWith('group:')) {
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

  const flatTasks = isNoneGrouping ? (groups[0]?.tasks ?? []) : []
  const { parentRef, virtualizer, virtualItems, totalSize } = useVirtualList({
    count: flatTasks.length,
    estimateSize: compactMode ? 44 : 52,
    overscan: 20,
  })

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      {isNoneGrouping ? (
        <div ref={parentRef} className="h-full overflow-auto">
          <div className="p-5">
            <SortableContext items={flatTasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
              <div style={{ height: totalSize, position: 'relative' }}>
                {virtualItems.map(vItem => {
                  const task = flatTasks[vItem.index]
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
                      <SortableRow
                        task={task}
                        onClick={() => onTaskClick(task.id)}
                        onUpdate={updates => handleTaskUpdate(task.id, updates)}
                        onDelete={onTaskDelete}
                        collaborators={collaborators}
                        properties={properties}
                        compactMode={compactMode}
                        propertyDefinitions={propertyDefinitions}
                        onPropertyValueChange={onPropertyValueChange}
                      />
                    </div>
                  )
                })}
              </div>
            </SortableContext>
          </div>
        </div>
      ) : (
        <ScrollArea className="h-full">
          <div className="p-5">
            {groups.map(group => (
              <GroupSection
                key={group.id}
                group={group}
                isExpanded={expandedGroups.has(group.id)}
                isOver={overGroupId === group.id}
                onToggle={() => toggleGroup(group.id)}
                onTaskClick={onTaskClick}
                onTaskUpdate={handleTaskUpdate}
                onInlineCreate={(onTaskCreate || onTaskCreateFull) ? handleInlineCreate : undefined}
                onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
                onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
              />
            ))}
          </div>
        </ScrollArea>
      )}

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
          defaults={dialogDefaults}
          onSubmit={handleDialogSubmit}
        />
      )}
    </DndContext>
  )
}
