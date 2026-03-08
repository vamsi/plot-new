// =============================================================================
// LIST VIEW — Clean, Linear-inspired list
// Ultra-scannable rows with status border, grouped sections, zero clutter.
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
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from '@/components/ui/popover'
import { TASK_ROW_HEIGHT } from '@/constants'
import { ChevronRightIcon, PlusIcon } from '@/components/icons'
import { MoreHorizontal, Paperclip, MessageSquare, Expand, Sparkles } from 'lucide-react'
import { ArtifactPreviewModal } from './shared'
import { cn } from '@/lib/utils'
import type { Task, PlotCollaborator, PropertyDefinition } from '@/types'

import type { PropertiesVisibility } from '@/components/plot'
import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  getProgressColorClass,
  getStatusConfig,
  STATUS_OPTIONS,
  INLINE_PROPERTY_MAX_WIDTH,
  DoneCheckbox,
  PriorityEditor,
  DueDateEditor,
  AssigneeEditor,
  CustomPropertyEditor,
  EmptyGroupState,
  ViewInfoBar,
} from './shared'
import { CreateTaskDialog, type CreateTaskFormData } from './create-task-dialog'
import { useVirtualList } from './use-virtual-list'
import { usePlotConfigStore } from '@/stores/plot-config-store'

// =============================================================================
// TASK ROW
// Clean single-line row: status border | checkbox | title | chips | meta | menu
// =============================================================================

/** Max custom properties shown inline before collapsing into "+N" popover (list rows are wide) */
const MAX_VISIBLE_PROPS = 4

interface TaskRowProps {
  task: Task
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  onDelete?: (taskId: string) => void
  isDragging?: boolean
  collaborators?: PlotCollaborator[]
  properties?: PropertiesVisibility
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  onArtifactClick?: (taskId: string, taskTitle: string) => void
  aiFillingProperties?: Set<string>
}

function TaskRow({
  task,
  onClick,
  onUpdate,
  onDelete,
  isDragging,
  collaborators,
  properties,
  propertyDefinitions,
  onPropertyValueChange,
  onArtifactClick,
  aiFillingProperties,
}: TaskRowProps) {
  const isDone = task.status === 'done'
  const [confirmDelete, setConfirmDelete] = useState(false)
  const artifactCount = task.artifact_count ?? 0

  const handleDelete = useCallback(() => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    onDelete?.(task.id)
  }, [confirmDelete, onDelete, task.id])

  // Custom property definitions (non-system, visible, with values)
  const visibleCustomProps = useMemo(() =>
    propertyDefinitions?.filter(pd =>
      !pd.system_key &&
      properties?.[pd.id] !== false
    ) ?? [],
    [propertyDefinitions, properties]
  )

  const statusConfig = getStatusConfig(task.status)

  const inlineProps = visibleCustomProps.slice(0, MAX_VISIBLE_PROPS)
  const overflowProps = visibleCustomProps.slice(MAX_VISIBLE_PROPS)

  return (
    <div
      style={{ height: TASK_ROW_HEIGHT }}
      className={cn(
        'flex items-center gap-2 px-3 border-b border-border/30 group transition-all',
        'hover:bg-card-hover',
        isDone && 'task-done',
        isDragging && 'bg-card-hover shadow-xs',
      )}
    >
      {/* Done Checkbox */}
      {properties?.checkbox !== false && (
        <DoneCheckbox size="compact" isDone={isDone} onToggle={() => onUpdate({ status: isDone ? 'todo' : 'done' })} />
      )}

      {/* Title — click opens detail */}
      <span
        onClick={onClick}
        className={cn(
          'task-title flex-1 min-w-0 truncate cursor-pointer hover:text-primary transition-colors',
          isDone && 'task-title-done'
        )}
      >
        {properties?.task_key && task.key && <span className="text-muted-foreground text-xs font-mono mr-1.5">{task.key}</span>}
        {task.title}
      </span>

      {/* Custom property editors — editable inline chips */}
      {inlineProps.map(pd => (
        <div key={pd.id} className={cn("flex-shrink-0 hidden sm:block", INLINE_PROPERTY_MAX_WIDTH)} onClick={e => e.stopPropagation()}>
          {aiFillingProperties?.has(pd.id) && !task.properties?.[pd.id] ? (
            <div className="relative w-16 h-5 rounded overflow-hidden bg-primary/[0.06]">
              <div
                className="absolute inset-0"
                style={{
                  background: 'linear-gradient(90deg, transparent 0%, rgba(99,102,241,0.12) 40%, rgba(139,92,246,0.18) 50%, rgba(99,102,241,0.12) 60%, transparent 100%)',
                  animation: 'cellShimmer 1.6s ease-in-out infinite',
                }}
              />
            </div>
          ) : (
            <CustomPropertyEditor
              variant="compact"
              definition={pd}
              task={task}
              onTaskUpdate={onUpdate}
              value={task.properties?.[pd.id]}
              onValueChange={data => onPropertyValueChange?.(task.id, pd.id, data)}
              collaborators={collaborators}
            />
          )}
        </div>
      ))}

      {/* Overflow "+N" popover */}
      {overflowProps.length > 0 && (
        <Popover>
          <PopoverTrigger asChild>
            <button
              onClick={e => e.stopPropagation()}
              className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:bg-accent hover:text-foreground transition-colors flex-shrink-0 hidden sm:inline-flex"
            >
              +{overflowProps.length}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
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

      {/* Meta zone — right-aligned, no-shrink */}
      <div className="flex items-center gap-1.5 flex-shrink-0 ml-auto">
        {/* Status badge */}
        {properties?.status !== false && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                onClick={e => e.stopPropagation()}
                className="flex-shrink-0 rounded hover:brightness-95 transition-colors"
              >
                <span className={cn('status-badge text-[9px]', statusConfig.badgeClass)}>{statusConfig.label}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-36">
              {STATUS_OPTIONS.map(opt => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={e => { e.stopPropagation(); onUpdate({ status: opt.value }) }}
                  className="flex items-center gap-2"
                >
                  <span className={cn('status-badge text-[9px]', opt.badgeClass)}>{opt.label}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Priority */}
        {properties?.priority !== false && (
          <div onClick={e => e.stopPropagation()} className="flex-shrink-0">
            <PriorityEditor
              priority={task.priority}
              onSelect={(priority) => onUpdate({ priority })}
              variant="compact"
            />
          </div>
        )}

        {/* Due date */}
        {properties?.due_date !== false && (
          <div onClick={e => e.stopPropagation()} className="flex-shrink-0">
            <DueDateEditor
              dueDate={task.due_date}
              status={task.status}
              onSelect={(date) => onUpdate({ due_date: date ?? undefined })}
              variant="compact"
            />
          </div>
        )}

        {/* Assignee avatar */}
        {properties?.assignee !== false && (
          <div onClick={e => e.stopPropagation()} className="flex-shrink-0">
            <AssigneeEditor
              assignedToId={task.assigned_to_id}
              onSelect={(id) => onUpdate({ assigned_to_id: id ?? undefined })}
              variant="avatar"
              collaborators={collaborators}
            />
          </div>
        )}

        {/* Artifact count */}
        {properties?.artifacts !== false && artifactCount > 0 && (
          <button
            onClick={(e) => { e.stopPropagation(); onArtifactClick?.(task.id, task.title) }}
            className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
          >
            <Paperclip className="w-3 h-3 opacity-60" />
            <span className="text-[10px]">{artifactCount}</span>
          </button>
        )}
        {(task.comment_count ?? 0) > 0 && (
          <span className="flex items-center gap-0.5 text-muted-foreground flex-shrink-0">
            <MessageSquare className="w-3 h-3 opacity-60" />
            <span className="text-[10px]">{task.comment_count}</span>
          </span>
        )}

        {/* More menu — hover-only */}
        {onDelete && (
          <DropdownMenu onOpenChange={(open) => { if (!open) setConfirmDelete(false) }}>
            <DropdownMenuTrigger asChild>
              <button
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity flex-shrink-0"
              >
                <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={(e) => { e.preventDefault(); handleDelete() }}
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

function SortableRow(props: Omit<TaskRowProps, 'isDragging'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskRow {...props} isDragging={isDragging} />
    </div>
  )
}

// =============================================================================
// GROUP SECTION
// Collapsible section with clean header: chevron + dot + label + count/progress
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
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  onArtifactClick?: (taskId: string, taskTitle: string) => void
  onRefineGroup?: (group: TaskGroup) => void
  aiFillingProperties?: Set<string>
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
  propertyDefinitions,
  onPropertyValueChange,
  onArtifactClick,
  onRefineGroup,
  aiFillingProperties,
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
        'mb-4 rounded-xl transition-colors border border-border/40 bg-card/80 backdrop-blur-sm overflow-hidden shadow-sm',
        isOver && 'bg-primary/5 ring-2 ring-primary/20 border-primary/30'
      )}
    >
      {/* Group Header */}
      <div className="group/section flex items-center gap-0">
        <button
          onClick={onToggle}
          className="flex-1 flex items-center gap-3 px-3 py-2 hover:bg-card-hover transition-colors rounded-lg"
        >
          <ChevronRightIcon
            size={16}
            className={cn('text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-90')}
          />
          <span
            className={cn(
              'text-sm font-semibold tracking-tight',
              (group.meta?.textClass || group.meta?.className || (!group.color && colorClass)) as string | undefined,
            )}
            style={!group.meta?.textClass && !group.meta?.className && group.color ? { color: group.color } : undefined}
          >{group.label}</span>

          {/* Right-aligned: count + progress bar + percentage */}
          <div className="flex-1 flex items-center justify-end gap-3">
            <span className="text-[11px] text-muted-foreground tabular-nums bg-muted/50 rounded-full px-1.5 py-0.5">{group.tasks.length} task{group.tasks.length !== 1 ? 's' : ''}</span>
            <div className="flex items-center gap-2">
              <div className="progress-track w-24 h-1.5 rounded-full">
                <div
                  className="progress-fill h-full rounded-full transition-all duration-300"
                  style={{ width: `${group.progress}%`, backgroundColor: group.color || undefined }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground tabular-nums w-7 text-right font-medium">{group.progress}%</span>
            </div>
          </div>
          {typeof group.meta?.weeks === 'string' && (
            <span className="text-xs text-muted-foreground">{group.meta.weeks}</span>
          )}
        </button>
        {onRefineGroup && (
          <button
            onClick={(e) => { e.stopPropagation(); onRefineGroup(group) }}
            className="p-1.5 mr-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors opacity-0 group-hover/section:opacity-100"
            title="Refine with AI"
          >
            <Sparkles className="size-3.5" />
          </button>
        )}
      </div>

      {/* Separator */}
      {isExpanded && <div className="h-px bg-border/40 mx-4" />}

      {/* Tasks */}
      <div className={cn(
        'grid transition-[grid-template-rows] duration-200',
        isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
      )}>
        <div className="overflow-hidden">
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
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
                onArtifactClick={onArtifactClick}
                aiFillingProperties={aiFillingProperties}
              />
            ))}
          </SortableContext>

          {/* Empty Drop Zone */}
          {group.tasks.length === 0 && (
            <EmptyGroupState label={group.label} isOver={isOver} variant="row" />
          )}

          {/* Inline Create Form */}
          {isCreating ? (
            <div className="px-3 py-1.5 pb-2">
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
            <div className="flex items-center gap-1 px-3 py-1.5 pb-2">
              <button
                onClick={() => setIsCreating(true)}
                className="add-new-btn flex-1"
              >
                <PlusIcon size={14} />
                <span>Add task</span>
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
    </div>
  )
}

// =============================================================================
// HELPERS
// =============================================================================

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

function getTaskFieldValue(task: Task, fieldKey: string): string | undefined {
  if (fieldKey === 'status') return task.status
  if (fieldKey === 'priority') return task.priority ?? undefined
  if (fieldKey.startsWith('prop:')) return task.properties?.[fieldKey.slice(5)]?.option?.id
  return undefined
}

// =============================================================================
// LIST VIEW (Main Export)
// =============================================================================

export function ListView({
  tasks,
  onTaskClick,
  onTaskUpdate: onTaskUpdateProp,
  onTaskCreateFull,
  onTaskDelete,
  collaborators,
  properties,
  propertyDefinitions,
  viewSettings,
  onPropertyValueChange,
  onRefineGroup,
}: LayoutProps) {
  const currentGroupBy = viewSettings?.groupBy ?? 'status'
  const { aiFillingProperties } = usePlotConfigStore()

  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overGroupId, setOverGroupId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogDefaults, setDialogDefaults] = useState<Partial<CreateTaskFormData>>({})
  const [artifactModalTask, setArtifactModalTask] = useState<{ id: string; title: string } | null>(null)

  const dragStartValueRef = useRef<string | undefined>(undefined)

  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, propertyDefinitions])

  const fieldKey = useMemo(() => {
    if (currentGroupBy === 'status') return 'status'
    if (currentGroupBy === 'priority') return 'priority'
    if (currentGroupBy.startsWith('prop:')) return currentGroupBy
    return 'none'
  }, [currentGroupBy])

  const localTaskMap = useMemo(() => new Map(localTasks.map(t => [t.id, t])), [localTasks])
  const propDefMap = useMemo(() => new Map(propertyDefinitions?.map(pd => [pd.id, pd]) ?? []), [propertyDefinitions])
  const groupMap = useMemo(() => new Map(groups.map(g => [g.id, g])), [groups])

  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(groups.map(g => g.id)))
  useEffect(() => {
    setExpandedGroups(new Set(groups.map(g => g.id)))
  }, [currentGroupBy]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const moveTaskLocally = useCallback((taskId: string, targetFieldValue: string) => {
    setLocalTasks(prev => {
      const task = prev.find(t => t.id === taskId)
      if (!task) return prev
      if (getTaskFieldValue(task, fieldKey) === targetFieldValue) return prev

      if (fieldKey === 'status' || fieldKey === 'priority') {
        return prev.map(c => c.id === taskId ? { ...c, [fieldKey]: targetFieldValue } : c)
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

  const persistGroupChange = useCallback((taskId: string, newValue: string) => {
    if (fieldKey === 'status' || fieldKey === 'priority') {
      onTaskUpdateProp?.(taskId, { [fieldKey]: newValue })
    } else if (fieldKey.startsWith('prop:')) {
      const propId = fieldKey.slice(5)
      onPropertyValueChange?.(taskId, propId, { value_option_id: newValue })
    }
  }, [fieldKey, onTaskUpdateProp, onPropertyValueChange])

  const handleDragStart = (event: DragStartEvent) => {
    const taskId = event.active.id as string
    setActiveId(taskId)
    const task = localTaskMap.get(taskId)
    dragStartValueRef.current = task ? getTaskFieldValue(task, fieldKey) : undefined
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) {
      setOverGroupId(null)
      return
    }

    const overId = over.id as string

    let targetValue: string | undefined
    let targetGid: string | undefined
    if (overId.startsWith('group:')) {
      targetGid = overId.slice(6)
      targetValue = groupMap.get(targetGid)?.fieldValue
    } else {
      const overTask = localTaskMap.get(overId)
      if (overTask) {
        targetValue = getTaskFieldValue(overTask, fieldKey)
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

    const task = localTaskMap.get(active.id as string)
    if (!task) return

    const currentValue = getTaskFieldValue(task, fieldKey)
    if (currentValue && currentValue !== originalValue) {
      persistGroupChange(task.id, currentValue)
    }

    const overId = over.id as string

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
    estimateSize: TASK_ROW_HEIGHT,
    overscan: 20,
  })

  const doneCount = useMemo(() => localTasks.filter(t => t.status === 'done').length, [localTasks])

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className="h-full flex flex-col">
        <ViewInfoBar taskCount={localTasks.length} doneCount={doneCount} />
      {isNoneGrouping ? (
        <div ref={parentRef} className="flex-1 min-h-0 overflow-auto">
          <div className="p-4 pb-8">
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
                        propertyDefinitions={propertyDefinitions}
                        onPropertyValueChange={onPropertyValueChange}
                        onArtifactClick={(taskId, taskTitle) => setArtifactModalTask({ id: taskId, title: taskTitle })}
                        aiFillingProperties={aiFillingProperties}
                      />
                    </div>
                  )
                })}
              </div>
            </SortableContext>
          </div>
        </div>
      ) : (
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4 pb-8">
            {groups.map(group => (
              <GroupSection
                key={group.id}
                group={group}
                isExpanded={expandedGroups.has(group.id)}
                isOver={overGroupId === group.id}
                onToggle={() => toggleGroup(group.id)}
                onTaskClick={onTaskClick}
                onTaskUpdate={handleTaskUpdate}
                onInlineCreate={onTaskCreateFull ? handleInlineCreate : undefined}
                onOpenCreateDialog={onTaskCreateFull ? handleOpenCreateDialog : undefined}
                onTaskDelete={onTaskDelete ? (taskId) => onTaskDelete(taskId) : undefined}
                collaborators={collaborators}
                properties={properties}
                propertyDefinitions={propertyDefinitions}
                onPropertyValueChange={onPropertyValueChange}
                onArtifactClick={(taskId, taskTitle) => setArtifactModalTask({ id: taskId, title: taskTitle })}
                onRefineGroup={onRefineGroup}
                aiFillingProperties={aiFillingProperties}
              />
            ))}
          </div>
        </ScrollArea>
        )}
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && (
          <div className="drag-overlay">
            <TaskRow task={activeTask} onClick={() => {}} onUpdate={() => {}} isDragging />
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
