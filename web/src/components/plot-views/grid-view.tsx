// =============================================================================
// GRID VIEW
// Spreadsheet-style table with sortable columns, inline editing, and
// collapsible group headers (phase, status, priority, or custom property).
// =============================================================================

import { useState, useMemo, useEffect, useCallback } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import { ChevronDownIcon, ChevronUpIcon, GripIcon, ChevronRightIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { PRIORITY_ORDER, STATUS_ORDER } from '@/constants'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { Task, Phase, PlotCollaborator, PropertyDefinition } from '@/types'

import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  getProgressColorClass,
  getStatusConfig,
  getPriorityConfig,
  PROPERTY_TYPE_CONFIG,
  DoneCheckbox,
  CustomPropertyEditor,
  PropertyColumnHeader,
  AddPropertyPopover,
} from './shared'

// =============================================================================
// TYPES & CONSTANTS
// =============================================================================

type SortDir = 'asc' | 'desc'

const CHECKBOX_W = 'w-7 flex-shrink-0'

interface ColumnDef {
  id: string
  label: string
  width: string
  align: 'left' | 'center' | 'right'
  propertyDef?: PropertyDefinition
}

/** The title column is always first and structural — not driven by propertyDefinitions */
const TITLE_COLUMN: ColumnDef = { id: 'title', label: 'Task', width: 'min-w-[200px] flex-1', align: 'left' }

/** Width/alignment config for system property columns in the grid */
const SYSTEM_COLUMN_CONFIG: Record<string, { width: string; align: 'left' | 'center' | 'right' }> = {
  phase: { width: 'w-44 flex-shrink-0', align: 'left' },
  status: { width: 'w-28 flex-shrink-0', align: 'center' },
  priority: { width: 'w-24 flex-shrink-0', align: 'center' },
  due_date: { width: 'w-28 flex-shrink-0', align: 'center' },
  assigned_to: { width: 'w-28 flex-shrink-0', align: 'center' },
}

// =============================================================================
// SORT ICON
// =============================================================================

function SortIcon({ active, dir }: { active: boolean; dir: SortDir }) {
  if (!active) {
    return (
      <div className="w-3 h-3 flex flex-col items-center justify-center opacity-0 group-hover:opacity-40">
        <ChevronUpIcon size={8} />
        <ChevronDownIcon size={8} className="-mt-1" />
      </div>
    )
  }
  return dir === 'asc'
    ? <ChevronUpIcon size={10} className="text-primary" />
    : <ChevronDownIcon size={10} className="text-primary" />
}

// =============================================================================
// SORTABLE ROW
// =============================================================================

interface RowProps {
  task: Task
  phase?: Phase
  onClick: () => void
  onUpdate: (updates: Partial<Task>) => void
  isEven: boolean
  collaborators?: PlotCollaborator[]
  /** All property columns (system + custom), derived from propertyDefinitions */
  propertyColumns: ColumnDef[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
}

function SortableRow({ task, phase, onClick, onUpdate, isEven, collaborators, propertyColumns, onPropertyValueChange }: RowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const isDone = task.is_done

  return (
    <div
      ref={setNodeRef}
      style={style}
      tabIndex={0}
      className={cn(
        'flex items-center h-10 border-b border-border/20 group focus-ring',
        isEven ? 'bg-background' : 'bg-card/50',
        isDragging && 'opacity-40 z-10',
        isOver && !isDragging && 'bg-primary/10 border-t-2 border-t-primary',
        isDone && !isDragging && 'task-done',
        !isDragging && 'hover:bg-card-hover'
      )}
    >
      {/* Drag Handle */}
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        className={cn(
          'w-8 flex-shrink-0 h-full flex items-center justify-center cursor-grab active:cursor-grabbing',
          'opacity-0 group-hover:opacity-50 hover:opacity-100!',
          isDragging && 'opacity-100'
        )}
      >
        <GripIcon size={12} className="text-muted-foreground" />
      </div>

      {/* Done Checkbox */}
      <div className={CHECKBOX_W}>
        <DoneCheckbox
          size="compact"
          isDone={isDone}
          onToggle={() => onUpdate({ is_done: !isDone })}
        />
      </div>

      {/* Title */}
      <div
        className={cn('px-3 flex items-center gap-2 h-full cursor-pointer', TITLE_COLUMN.width)}
        onClick={onClick}
      >
        <span className={cn(
          'task-title truncate',
          isDone && 'task-title-done'
        )}>
          {task.title}
        </span>
      </div>

      {/* Property columns — unified loop over system + custom */}
      {propertyColumns.map(col => {
        // Phase is special — render with color dot + name
        if (col.propertyDef?.system_key === 'phase') {
          return (
            <div key={col.id} className={cn('px-3 h-full flex items-center cursor-pointer', col.width)} onClick={onClick}>
              {phase ? (
                <div className="flex items-center gap-1.5">
                  <div className="color-dot" style={{ backgroundColor: phase.color }} />
                  <span className="text-xs text-muted-foreground truncate">{phase.name}</span>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </div>
          )
        }

        // All other properties — system and custom — via CustomPropertyEditor
        return (
          <div key={col.id} className={cn('px-3 h-full flex items-center', col.width, col.align === 'center' && 'justify-center')}>
            {col.propertyDef && (
              <CustomPropertyEditor
                variant="cell"
                definition={col.propertyDef}
                task={task}
                onTaskUpdate={updates => onUpdate(updates)}
                value={task.properties?.[col.propertyDef.id]}
                onValueChange={data => onPropertyValueChange?.(task.id, col.propertyDef!.id, data)}
                collaborators={collaborators}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// ROW OVERLAY (drag preview)
// =============================================================================

function RowOverlay({ task, phase, propertyColumns }: { task: Task; phase?: Phase; propertyColumns: ColumnDef[] }) {
  const status = getStatusConfig(task.status)
  const priority = getPriorityConfig(task.priority)

  return (
    <div className="flex items-center h-10 drag-overlay">
      <div className="w-8 flex-shrink-0 flex items-center justify-center">
        <GripIcon size={12} className="text-muted-foreground" />
      </div>
      <div className={CHECKBOX_W}>
        <DoneCheckbox size="compact" isDone={task.is_done} onToggle={() => {}} />
      </div>
      <div className={cn('px-3 flex items-center gap-2', TITLE_COLUMN.width)}>
        <span className="task-title truncate">{task.title}</span>
      </div>
      {propertyColumns.map(col => {
        const sysKey = col.propertyDef?.system_key
        if (sysKey === 'phase') {
          return (
            <div key={col.id} className={cn('px-3', col.width)}>
              {phase && (
                <div className="flex items-center gap-1.5">
                  <div className="color-dot" style={{ backgroundColor: phase.color }} />
                  <span className="text-xs text-muted-foreground">{phase.name}</span>
                </div>
              )}
            </div>
          )
        }
        if (sysKey === 'status') {
          return (
            <div key={col.id} className={cn('px-3 flex justify-center', col.width)}>
              <span className={cn('status-badge', status.badgeClass)}>{status.label}</span>
            </div>
          )
        }
        if (sysKey === 'priority') {
          return (
            <div key={col.id} className={cn('px-3 flex justify-center', col.width)}>
              <span className={cn('text-xs', priority.className)}>{priority.label}</span>
            </div>
          )
        }
        if (sysKey === 'due_date') {
          return (
            <div key={col.id} className={cn('px-3 flex justify-center', col.width)}>
              {task.due_date && (
                <span className="text-xs text-muted-foreground">
                  {new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
              )}
            </div>
          )
        }
        if (sysKey === 'assigned_to') {
          return (
            <div key={col.id} className={cn('px-3 flex justify-center', col.width)}>
              {/* Assignee shown as placeholder in drag overlay */}
            </div>
          )
        }
        // Custom properties — just show the value text in overlay
        return (
          <div key={col.id} className={cn('px-3', col.width)}>
            {col.propertyDef && task.properties?.[col.propertyDef.id]?.value !== undefined && (
              <span className="text-xs text-muted-foreground truncate">
                {String(task.properties[col.propertyDef.id].value)}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// GROUP HEADER ROW (for collapsible groups in Grid)
// =============================================================================

interface GroupHeaderProps {
  group: TaskGroup
  isExpanded: boolean
  onToggle: () => void
  colSpan: number  // total columns for spanning
}

function GroupHeader({ group, isExpanded, onToggle }: GroupHeaderProps) {
  const colorClass = getProgressColorClass(group.progress)

  return (
    <button
      onClick={onToggle}
      className="w-full flex items-center gap-3 h-9 px-3 bg-card/50 border-b border-border hover:bg-card-hover transition-colors"
    >
      <ChevronRightIcon
        size={14}
        className={cn('text-muted-foreground transition-transform duration-200', isExpanded && 'rotate-90')}
      />
      {group.color && (
        <div className="color-dot-lg" style={{ backgroundColor: group.color }} />
      )}
      <span className={cn('group-label', !group.color && colorClass)}>{group.label}</span>
      <span className="text-xs text-muted-foreground">{group.tasks.length}</span>
      <div className="flex-1 flex items-center gap-2 ml-2">
        <div className="progress-track max-w-48">
          <div
            className="progress-fill"
            style={{ width: `${group.progress}%`, backgroundColor: group.color || undefined }}
          />
        </div>
        <span className="text-[10px] text-muted-foreground">{group.progress}%</span>
      </div>
    </button>
  )
}

// =============================================================================
// GRID VIEW
// =============================================================================

export function GridView({ plotId, phases, tasks, onTaskClick, onTaskUpdate: onTaskUpdateProp, collaborators, properties, propertyDefinitions, viewSettings, onPropertyValueChange }: LayoutProps) {
  const [sortField, setSortField] = useState<string>('phase')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [localTasks, setLocalTasks] = useState(tasks)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null)
  const { updateProperty, deleteProperty } = usePlotConfigStore()

  const currentGroupBy = viewSettings?.groupBy ?? 'phase'

  useEffect(() => {
    setLocalTasks(tasks)
  }, [tasks])

  // Build ALL property columns (system + custom) from propertyDefinitions
  const propertyColumns = useMemo<ColumnDef[]>(() => {
    if (!propertyDefinitions) return []
    return propertyDefinitions
      .filter(pd => properties?.[pd.id] !== false)
      .sort((a, b) => a.order - b.order)
      .map(pd => {
        const sysConfig = pd.system_key ? SYSTEM_COLUMN_CONFIG[pd.system_key] : undefined
        return {
          id: pd.system_key ? pd.system_key : `prop:${pd.id}`,
          label: pd.name,
          width: sysConfig?.width ?? (PROPERTY_TYPE_CONFIG[pd.property_type]?.width || 'w-32') + ' flex-shrink-0',
          align: sysConfig?.align ?? 'left' as const,
          propertyDef: pd,
        }
      })
  }, [propertyDefinitions, properties])

  // Compute groups
  const groups = useMemo(() => groupTasks({
    tasks: localTasks,
    groupBy: currentGroupBy,
    phases,
    propertyDefinitions,
  }), [localTasks, currentGroupBy, phases, propertyDefinitions])

  const isNoneGrouping = currentGroupBy === 'none' || (groups.length === 1 && groups[0].id === '__all__')

  // Expanded groups state
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(groups.map(g => g.id)))
  useEffect(() => {
    setExpandedGroups(new Set(groups.map(g => g.id)))
  }, [currentGroupBy]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleGroup = (groupId: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // Sort tasks within each group
  const sortTaskList = useCallback((taskList: Task[]) => {
    return [...taskList].sort((a, b) => {
      let cmp = 0
      switch (sortField) {
        case 'title':
          cmp = a.title.localeCompare(b.title)
          break
        case 'phase':
          cmp = phases.findIndex(p => p.id === a.phase_id) - phases.findIndex(p => p.id === b.phase_id)
          break
        case 'status':
          cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99)
          break
        case 'priority':
          cmp = (PRIORITY_ORDER[a.priority] ?? 99) - (PRIORITY_ORDER[b.priority] ?? 99)
          break
        case 'due_date':
          cmp = (a.due_date ? new Date(a.due_date).getTime() : Infinity) -
                (b.due_date ? new Date(b.due_date).getTime() : Infinity)
          break
        default:
          break
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [phases, sortField, sortDir])

  const getPhase = (id?: string) => id ? phases.find(p => p.id === id) : undefined
  const activeTask = activeId ? localTasks.find(c => c.id === activeId) : null

  const stats = useMemo(() => ({
    done: tasks.filter(c => c.is_done).length,
  }), [tasks])

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const handleCustomSort = useCallback((field: string, direction: 'asc' | 'desc') => {
    setSortField(field)
    setSortDir(direction)
  }, [])

  const handleUpdate = (taskId: string, updates: Partial<Task>) => {
    setLocalTasks(prev => prev.map(c => c.id === taskId ? { ...c, ...updates } : c))
    onTaskUpdateProp?.(taskId, updates)
  }

  const handleDragStart = (e: DragStartEvent) => {
    setActiveId(e.active.id as string)
  }

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    setActiveId(null)

    if (over && active.id !== over.id) {
      // Find which group's sorted tasks contain these items
      for (const group of groups) {
        const sorted = sortTaskList(group.tasks)
        const oldIndex = sorted.findIndex(c => c.id === active.id)
        const newIndex = sorted.findIndex(c => c.id === over.id)
        if (oldIndex !== -1 && newIndex !== -1) {
          const reordered = arrayMove(sorted, oldIndex, newIndex)
          // Rebuild full task list preserving other groups
          setLocalTasks(prev => {
            const groupTaskIds = new Set(group.tasks.map(t => t.id))
            const others = prev.filter(t => !groupTaskIds.has(t.id))
            return [...others, ...reordered]
          })
          break
        }
      }
    }
  }

  // Total column count for group header span
  const totalColumns = 1 + propertyColumns.length + 2 // 1 title + property cols + drag handle + checkbox

  // Virtualization for flat list
  const tableRefCallback = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      const vp = node.closest('[data-slot="scroll-area-viewport"]') as HTMLElement
      if (vp) setScrollEl(vp)
    }
  }, [])

  const sortedFlatTasks = useMemo(() =>
    isNoneGrouping ? sortTaskList(localTasks) : [],
    [isNoneGrouping, sortTaskList, localTasks]
  )

  const HEADER_H = 36 // h-9 sticky header
  const flatVirtualizer = useVirtualizer({
    count: scrollEl ? sortedFlatTasks.length : 0,
    getScrollElement: () => scrollEl,
    estimateSize: () => 40, // h-10
    overscan: 20,
    scrollMargin: HEADER_H,
  })

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="h-full flex flex-col">
        {/* Stats */}
        <div className="px-5 py-3 border-b border-border flex items-center gap-4 flex-shrink-0">
          <span className="text-xs text-muted-foreground">{tasks.length} tasks</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-status-done">{stats.done} done</span>
        </div>

        {/* Table */}
        <ScrollArea className="flex-1 min-h-0">
          <div ref={tableRefCallback} className="min-w-[900px]">
            {/* Header */}
            <div className="flex items-center h-9 bg-card border-b border-border sticky top-0 z-10">
              <div className="w-8 flex-shrink-0" />
              <div className={CHECKBOX_W} />
              {/* Title column header */}
              <button
                onClick={() => handleSort('title')}
                className={cn(
                  'group px-3 h-full flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider',
                  'text-muted-foreground hover:text-foreground transition-colors',
                  TITLE_COLUMN.width,
                  sortField === 'title' && 'text-foreground'
                )}
              >
                {TITLE_COLUMN.label}
                <SortIcon active={sortField === 'title'} dir={sortDir} />
              </button>
              {/* Property column headers — system + custom */}
              {propertyColumns.map(col => {
                // System property columns with known sort keys use simple sort buttons
                if (col.propertyDef?.is_system) {
                  return (
                    <button
                      key={col.id}
                      onClick={() => handleSort(col.id)}
                      className={cn(
                        'group px-3 h-full flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider',
                        'text-muted-foreground hover:text-foreground transition-colors',
                        col.width,
                        col.align === 'right' && 'justify-end',
                        col.align === 'center' && 'justify-center',
                        sortField === col.id && 'text-foreground'
                      )}
                    >
                      {col.label}
                      <SortIcon active={sortField === col.id} dir={sortDir} />
                    </button>
                  )
                }
                // Custom property columns use PropertyColumnHeader (rename/delete)
                return (
                  <div key={col.id} className={cn('h-full', col.width)}>
                    <PropertyColumnHeader
                      definition={col.propertyDef!}
                      sortField={sortField}
                      onSort={handleCustomSort}
                      onRename={name => updateProperty(col.propertyDef!.id, { name })}
                      onHide={() => {
                        // Hiding is handled by view toolbar PropertiesVisibility; no-op here
                      }}
                      onDelete={() => deleteProperty(col.propertyDef!.id)}
                    />
                  </div>
                )
              })}
              {/* Add property "+" button */}
              {plotId && (
                <div className="w-10 flex-shrink-0 h-full flex items-center justify-center">
                  <AddPropertyPopover
                    plotId={plotId}
                    existingProperties={propertyDefinitions ?? []}
                    align="end"
                  />
                </div>
              )}
            </div>

            {/* Rows — grouped or flat */}
            {isNoneGrouping ? (
              // Flat: virtualized SortableContext for all tasks
              <SortableContext items={sortedFlatTasks.map(c => c.id)} strategy={verticalListSortingStrategy}>
                <div style={{ height: flatVirtualizer.getTotalSize(), position: 'relative' }}>
                  {flatVirtualizer.getVirtualItems().map(vItem => {
                    const task = sortedFlatTasks[vItem.index]
                    return (
                      <div
                        key={task.id}
                        data-index={vItem.index}
                        ref={flatVirtualizer.measureElement}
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
                          phase={getPhase(task.phase_id)}
                          onClick={() => onTaskClick(task.id)}
                          onUpdate={updates => handleUpdate(task.id, updates)}
                          isEven={vItem.index % 2 === 0}
                          collaborators={collaborators}
                          propertyColumns={propertyColumns}
                          onPropertyValueChange={onPropertyValueChange}
                        />
                      </div>
                    )
                  })}
                </div>
              </SortableContext>
            ) : (
              // Grouped: group headers + per-group SortableContexts
              groups.map(group => {
                const sorted = sortTaskList(group.tasks)
                const isExpanded = expandedGroups.has(group.id)
                return (
                  <div key={group.id}>
                    <GroupHeader
                      group={group}
                      isExpanded={isExpanded}
                      onToggle={() => toggleGroup(group.id)}
                      colSpan={totalColumns}
                    />
                    <div className={cn(
                      'grid transition-[grid-template-rows] duration-200',
                      isExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                    )}>
                      <div className="overflow-hidden">
                        <SortableContext items={isExpanded ? sorted.map(c => c.id) : []} strategy={verticalListSortingStrategy}>
                          {isExpanded && sorted.map((task, i) => (
                            <SortableRow
                              key={task.id}
                              task={task}
                              phase={getPhase(task.phase_id)}
                              onClick={() => onTaskClick(task.id)}
                              onUpdate={updates => handleUpdate(task.id, updates)}
                              isEven={i % 2 === 0}
                              collaborators={collaborators}
                              propertyColumns={propertyColumns}
                              onPropertyValueChange={onPropertyValueChange}
                            />
                          ))}
                        </SortableContext>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {/* Footer */}
            <div className="flex items-center h-9 bg-card border-t border-border sticky bottom-0">
              <div className="w-8 flex-shrink-0" />
              <div className={CHECKBOX_W} />
              <div className={cn('px-3 text-xs font-medium text-foreground', TITLE_COLUMN.width)}>{tasks.length} tasks</div>
              {/* Footer cells for property columns */}
              {propertyColumns.map(col => {
                const sysKey = col.propertyDef?.system_key
                if (sysKey === 'phase') {
                  return <div key={col.id} className={cn('px-3 text-xs text-muted-foreground', col.width)}>{phases.length} phases</div>
                }
                if (sysKey === 'status') {
                  return (
                    <div key={col.id} className={cn('px-3 flex justify-center text-xs text-muted-foreground', col.width)}>
                      {stats.done}/{tasks.length}
                    </div>
                  )
                }
                return <div key={col.id} className={cn('px-3', col.width)} />
              })}
              {plotId && <div className="w-10 flex-shrink-0" />}
            </div>
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeTask && <RowOverlay task={activeTask} phase={getPhase(activeTask.phase_id)} propertyColumns={propertyColumns} />}
      </DragOverlay>
    </DndContext>
  )
}
