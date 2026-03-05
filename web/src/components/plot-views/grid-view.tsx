// =============================================================================
// GRID VIEW — "Power Spreadsheet"
// Table with cell-by-cell keyboard navigation, inline editing,
// multi-row selection with bulk actions, column resizing, sorting,
// and optional grouping (flat by default, groupable by any field).
// =============================================================================

import { useState, useMemo, useEffect, useCallback, useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Paperclip, Expand, ChevronRight } from 'lucide-react'
import { ChevronDownIcon, ChevronUpIcon } from '@/components/icons'
import { ArtifactPreviewModal } from './shared'
import { cn } from '@/lib/utils'
import { PRIORITY_ORDER, STATUS_ORDER, GRID_VIEW, GRID_COL_WIDTHS } from '@/constants'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import type { Task, PlotCollaborator, PropertyDefinition } from '@/types'

import {
  type LayoutProps,
  type TaskGroup,
  groupTasks,
  STATUS_OPTIONS,
  PRIORITY_OPTIONS,
  DoneCheckbox,
  CustomPropertyEditor,
  PropertyColumnHeader,
  AddPropertyPopover,
} from './shared'

// =============================================================================
// TYPES & CONSTANTS
// =============================================================================

type SortDir = 'asc' | 'desc'

interface CellPos {
  row: number
  col: number
}

interface ColumnDef {
  id: string
  label: string
  defaultWidth: number
  align: 'left' | 'center' | 'right'
  propertyDef?: PropertyDefinition
}

// Fixed column indices
const COL_SELECT = 0
const COL_DONE = 1
const COL_TITLE = 2

// Pixel widths from shared constants
const SYS_WIDTH: Record<string, number> = { ...GRID_COL_WIDTHS.system }
const TYPE_WIDTH: Record<string, number> = { ...GRID_COL_WIDTHS.type }

const MIN_COL_W = 60
const SELECT_W = 36
const DONE_W = 32
const TITLE_DEFAULT_W = GRID_VIEW.TITLE_DEFAULT_WIDTH
const TITLE_MIN_W = 180
const ROW_H = GRID_VIEW.ROW_HEIGHT
const HEADER_H = GRID_VIEW.HEADER_HEIGHT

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
// BULK ACTION BUTTONS
// =============================================================================

function BulkStatusButton({ onSelect }: { onSelect: (v: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="text-xs px-2 py-1 rounded bg-card hover:bg-card-hover border border-border transition-colors">
          Set status
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-36">
        {STATUS_OPTIONS.map(o => (
          <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)}>
            <span className={cn('status-badge text-[10px]', o.badgeClass)}>{o.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function BulkPriorityButton({ onSelect }: { onSelect: (v: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="text-xs px-2 py-1 rounded bg-card hover:bg-card-hover border border-border transition-colors">
          Set priority
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-36">
        {PRIORITY_OPTIONS.map(o => (
          <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)}>
            <span className={cn('text-xs', o.className)}>{o.label}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// GRID ROW
// =============================================================================

interface GridRowProps {
  task: Task
  rowIdx: number
  isEven: boolean
  isSelected: boolean
  focusedCol: number | null
  editingTitle: string | null
  titleInputRef?: React.RefObject<HTMLInputElement | null>
  onEditingTitleChange: (v: string) => void
  onCommitTitle: () => void
  onCancelTitle: () => void
  onCellClick: (col: number) => void
  onCellDoubleClick: (col: number) => void
  onSelectToggle: (e: React.MouseEvent) => void
  onUpdate: (updates: Partial<Task>) => void
  onTaskClick: () => void
  collaborators?: PlotCollaborator[]
  propertyColumns: ColumnDef[]
  getColWidth: (id: string, def: number) => number
  onPropertyValueChange?: (taskId: string, propId: string, data: Record<string, unknown> | null) => void
  onArtifactClick?: (taskId: string, title: string) => void
  showCheckbox?: boolean
  aiFillingProperties?: Set<string>
}

function GridRow({
  task,
  rowIdx,
  isEven,
  isSelected,
  focusedCol,
  editingTitle,
  titleInputRef,
  onEditingTitleChange,
  onCommitTitle,
  onCancelTitle,
  onCellClick,
  onCellDoubleClick,
  onSelectToggle,
  onUpdate,
  onTaskClick,
  collaborators,
  propertyColumns,
  getColWidth,
  onPropertyValueChange,
  onArtifactClick,
  showCheckbox,
  aiFillingProperties,
}: GridRowProps) {
  const isDone = task.status === 'done'
  const isEditingTitle = editingTitle !== null

  const cellCn = (col: number, extra?: string) =>
    cn(
      'h-full flex items-center flex-shrink-0 overflow-hidden',
      col !== COL_SELECT && 'border-r border-border',
      focusedCol === col && 'ring-2 ring-primary/60 ring-inset bg-primary/5',
      extra,
    )

  return (
    <div
      className={cn(
        'flex items-center border-b border-border/40 group transition-colors',
        isEven ? 'bg-background' : 'bg-muted/20',
        isSelected && 'bg-primary/5',
        isDone && !isSelected && 'task-done',
        !isSelected && 'hover:bg-card-hover',
      )}
      style={{ height: ROW_H }}
    >
      {/* Select checkbox */}
      <div
        data-row={rowIdx} data-col={COL_SELECT}
        className={cellCn(COL_SELECT, 'justify-center cursor-pointer')}
        style={{ width: SELECT_W }}
        onClick={onSelectToggle}
      >
        <div className={cn(
          'w-3.5 h-3.5 rounded border transition-colors',
          isSelected
            ? 'bg-primary border-primary'
            : 'border-muted-foreground/30 opacity-0 group-hover:opacity-100',
        )}>
          {isSelected && (
            <svg viewBox="0 0 12 12" fill="none" className="w-full h-full text-white">
              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </div>
      </div>

      {/* Done checkbox */}
      {showCheckbox !== false && (
        <div
          data-row={rowIdx} data-col={COL_DONE}
          className={cellCn(COL_DONE, 'justify-center')}
          style={{ width: DONE_W }}
          onClick={() => onCellClick(COL_DONE)}
        >
          <DoneCheckbox size="compact" isDone={isDone} onToggle={() => onUpdate({ status: isDone ? 'todo' : 'done' })} />
        </div>
      )}

      {/* Title */}
      <div
        data-row={rowIdx} data-col={COL_TITLE}
        className={cellCn(COL_TITLE, 'px-3 gap-2')}
        style={{ width: getColWidth('__title__', TITLE_DEFAULT_W), minWidth: TITLE_MIN_W }}
        onClick={() => onCellClick(COL_TITLE)}
        onDoubleClick={() => onCellDoubleClick(COL_TITLE)}
      >
        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            value={editingTitle}
            onChange={e => onEditingTitleChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); onCommitTitle() }
              if (e.key === 'Escape') { e.preventDefault(); onCancelTitle() }
            }}
            onBlur={onCommitTitle}
            className="w-full text-sm bg-transparent outline-none border-b border-primary py-0.5"
            onClick={e => e.stopPropagation()}
            autoFocus
          />
        ) : (
          <>
            <span className={cn('task-title truncate', isDone && 'task-title-done')}>
              {task.title}
            </span>
            {(task.artifact_count ?? 0) > 0 && (
              <button
                onClick={(e) => { e.stopPropagation(); onArtifactClick?.(task.id, task.title) }}
                className="flex items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              >
                <Paperclip className="w-3 h-3 opacity-60" />
                <span className="text-[10px]">{task.artifact_count}</span>
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onTaskClick() }}
              className="opacity-0 group-hover:opacity-60 hover:!opacity-100 flex-shrink-0 ml-auto p-0.5"
              title="Open detail"
            >
              <Expand className="w-3 h-3 text-muted-foreground" />
            </button>
          </>
        )}
      </div>

      {/* Property columns */}
      {propertyColumns.map((col, i) => {
        const colIdx = 3 + i
        const w = getColWidth(col.id, col.defaultWidth)

        // All properties — system and custom — via CustomPropertyEditor
        return (
          <div
            key={col.id}
            data-row={rowIdx} data-col={colIdx}
            className={cellCn(colIdx, cn('px-2', col.align === 'center' && 'justify-center'))}
            style={{ width: w }}
            onClick={() => onCellClick(colIdx)}
          >
            {col.propertyDef && (
              aiFillingProperties?.has(col.propertyDef.id) && !task.properties?.[col.propertyDef.id] ? (
                <div className="relative w-full h-5 rounded mx-1 overflow-hidden bg-primary/[0.06]">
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
                  variant="cell"
                  definition={col.propertyDef}
                  task={task}
                  onTaskUpdate={updates => onUpdate(updates)}
                  value={task.properties?.[col.propertyDef.id]}
                  onValueChange={data => onPropertyValueChange?.(task.id, col.propertyDef!.id, data)}
                  collaborators={collaborators}
                />
              )
            )}
          </div>
        )
      })}
    </div>
  )
}

// =============================================================================
// GRID VIEW (Main Export)
// =============================================================================

export function GridView({
  plotId,
  tasks,
  onTaskClick,
  onTaskUpdate: onTaskUpdateProp,
  collaborators,
  properties,
  propertyDefinitions,
  onPropertyValueChange,
  viewSettings,
}: LayoutProps) {
  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------
  const [sortField, setSortField] = useState<string>('title')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [focusedCell, setFocusedCell] = useState<CellPos | null>(null)
  const [editingCell, setEditingCell] = useState<CellPos | null>(null)
  const [editingTitle, setEditingTitle] = useState('')
  const [selectedRows, setSelectedRows] = useState<Set<string>>(new Set())
  const [lastSelectedIdx, setLastSelectedIdx] = useState<number | null>(null)
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({})
  const [scrollEl, setScrollEl] = useState<HTMLElement | null>(null)
  const [artifactModalTask, setArtifactModalTask] = useState<{ id: string; title: string } | null>(null)
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const { updateProperty, deleteProperty, aiFillingProperties, startAIPropertyFill } = usePlotConfigStore()
  const gridRef = useRef<HTMLDivElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)
  const resizeRef = useRef<{ colId: string; startX: number; startW: number } | null>(null)

  // ---------------------------------------------------------------------------
  // Property columns
  // ---------------------------------------------------------------------------
  const propertyColumns = useMemo<ColumnDef[]>(() => {
    if (!propertyDefinitions) return []
    return propertyDefinitions
      .filter(pd => properties?.[pd.id] !== false)
      .sort((a, b) => a.order - b.order)
      .map(pd => {
        const sysW = pd.system_key ? SYS_WIDTH[pd.system_key] : undefined
        return {
          id: pd.system_key || `prop:${pd.id}`,
          label: pd.name,
          defaultWidth: sysW ?? (TYPE_WIDTH[pd.property_type] || 128),
          align: (pd.system_key && ['status', 'priority', 'due_date', 'assigned_to'].includes(pd.system_key)
            ? 'center' : 'left') as 'left' | 'center' | 'right',
          propertyDef: pd,
        }
      })
  }, [propertyDefinitions, properties])

  const showCheckbox = properties?.checkbox !== false
  const colCount = (showCheckbox ? 3 : 2) + propertyColumns.length

  // ---------------------------------------------------------------------------
  // Auto-fit title column to fill available width on first load
  // ---------------------------------------------------------------------------
  const [autoTitleWidth, setAutoTitleWidth] = useState<number>(TITLE_DEFAULT_W)

  useEffect(() => {
    const el = gridRef.current
    if (!el) return

    const measure = () => {
      const available = el.clientWidth
      if (available <= 0) return
      const fixedWidth = SELECT_W
        + (showCheckbox ? DONE_W : 0)
        + propertyColumns.reduce((sum, col) => sum + (columnWidths[col.id] ?? col.defaultWidth), 0)
        + (plotId ? 40 : 0) // add-property button
      setAutoTitleWidth(Math.max(TITLE_MIN_W, available - fixedWidth))
    }

    // Measure after layout
    requestAnimationFrame(measure)

    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [propertyColumns, showCheckbox, plotId, columnWidths])

  const getColWidth = useCallback((id: string, def: number) => {
    // Title: use user-resized width if set, otherwise auto-fit
    if (id === '__title__') return columnWidths[id] ?? autoTitleWidth
    return columnWidths[id] ?? def
  }, [columnWidths, autoTitleWidth])

  // ---------------------------------------------------------------------------
  // Sorting
  // ---------------------------------------------------------------------------
  const sortTaskList = useCallback((list: Task[]) => {
    return [...list].sort((a, b) => {
      let cmp = 0
      switch (sortField) {
        case 'title':
          cmp = a.title.localeCompare(b.title)
          break
        case 'status':
          cmp = (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99)
          break
        case 'priority':
          cmp = (a.priority ? (PRIORITY_ORDER[a.priority] ?? 99) : 999) - (b.priority ? (PRIORITY_ORDER[b.priority] ?? 99) : 999)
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
  }, [sortField, sortDir])

  const sortedTasks = useMemo(() => sortTaskList(tasks), [sortTaskList, tasks])

  // ---------------------------------------------------------------------------
  // Grouping
  // ---------------------------------------------------------------------------
  const currentGroupBy = viewSettings?.groupBy ?? 'none'
  const isGrouped = currentGroupBy !== 'none'

  const groups = useMemo(() => {
    if (!isGrouped) return null
    return groupTasks({ tasks, groupBy: currentGroupBy, propertyDefinitions })
  }, [tasks, currentGroupBy, propertyDefinitions, isGrouped])

  // Initialize expanded groups when groupBy changes
  useEffect(() => {
    if (groups) {
      setExpandedGroups(new Set(groups.map(g => g.id)))
    }
  }, [currentGroupBy]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleGroup = useCallback((groupId: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(groupId)) next.delete(groupId)
      else next.add(groupId)
      return next
    })
  }, [])

  // Unified flat task list for navigation (accounts for collapsed groups)
  const displayTasks = useMemo(() => {
    if (!isGrouped || !groups) return sortedTasks
    const rows: Task[] = []
    for (const group of groups) {
      if (expandedGroups.has(group.id)) {
        rows.push(...sortTaskList(group.tasks))
      }
    }
    return rows
  }, [isGrouped, groups, expandedGroups, sortedTasks, sortTaskList])

  // Pre-compute group rendering data with row indices
  const groupRenderData = useMemo(() => {
    if (!isGrouped || !groups) return null
    const data: { group: TaskGroup; tasks: Task[]; startIdx: number }[] = []
    let idx = 0
    for (const group of groups) {
      const sorted = sortTaskList(group.tasks)
      data.push({ group, tasks: sorted, startIdx: idx })
      if (expandedGroups.has(group.id)) {
        idx += sorted.length
      }
    }
    return data
  }, [isGrouped, groups, expandedGroups, sortTaskList])

  // Clear focus/edit when sort changes or tasks change
  useEffect(() => {
    setFocusedCell(null)
    setEditingCell(null)
    setEditingTitle('')
  }, [sortField, sortDir])

  // Clear selection when tasks change
  useEffect(() => {
    setSelectedRows(prev => {
      const ids = new Set(tasks.map(t => t.id))
      const next = new Set<string>()
      prev.forEach(id => { if (ids.has(id)) next.add(id) })
      return next.size === prev.size ? prev : next
    })
  }, [tasks])

  const stats = useMemo(() => ({
    done: tasks.filter(t => t.status === 'done').length,
  }), [tasks])

  // ---------------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------------
  const handleSort = (field: string) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir('asc') }
  }

  const handleCustomSort = useCallback((field: string, dir: SortDir) => {
    setSortField(field)
    setSortDir(dir)
  }, [])

  const handleUpdate = useCallback((taskId: string, updates: Partial<Task>) => {
    onTaskUpdateProp?.(taskId, updates)
  }, [onTaskUpdateProp])

  // ---------------------------------------------------------------------------
  // Inline title editing
  // ---------------------------------------------------------------------------
  const startTitleEdit = useCallback((row: number) => {
    const task = displayTasks[row]
    if (!task) return
    setEditingCell({ row, col: COL_TITLE })
    setEditingTitle(task.title)
  }, [displayTasks])

  const commitTitleEdit = useCallback(() => {
    if (!editingCell || editingCell.col !== COL_TITLE) return
    const task = displayTasks[editingCell.row]
    if (!task) return
    const trimmed = editingTitle.trim()
    if (trimmed && trimmed !== task.title) {
      handleUpdate(task.id, { title: trimmed })
    }
    setEditingCell(null)
    setEditingTitle('')
  }, [editingCell, editingTitle, displayTasks, handleUpdate])

  const cancelTitleEdit = useCallback(() => {
    setEditingCell(null)
    setEditingTitle('')
  }, [])

  // ---------------------------------------------------------------------------
  // Cell activation
  // ---------------------------------------------------------------------------
  const activateCell = useCallback((row: number, col: number) => {
    const task = displayTasks[row]
    if (!task) return

    if (col === COL_SELECT) {
      setSelectedRows(prev => {
        const next = new Set(prev)
        if (next.has(task.id)) next.delete(task.id)
        else next.add(task.id)
        return next
      })
      return
    }

    if (col === COL_DONE) {
      handleUpdate(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
      return
    }

    if (col === COL_TITLE) {
      startTitleEdit(row)
      return
    }

    // Property column — trigger the interactive element
    const cell = gridRef.current?.querySelector(`[data-row="${row}"][data-col="${col}"]`)
    const trigger = cell?.querySelector('button, input, [role="combobox"]') as HTMLElement
    trigger?.click()
  }, [displayTasks, handleUpdate, startTitleEdit])

  // ---------------------------------------------------------------------------
  // Row selection
  // ---------------------------------------------------------------------------
  const handleRowSelect = useCallback((rowIdx: number, taskId: string, shiftKey: boolean) => {
    setSelectedRows(prev => {
      const next = new Set(prev)
      if (shiftKey && lastSelectedIdx !== null) {
        const [start, end] = [Math.min(lastSelectedIdx, rowIdx), Math.max(lastSelectedIdx, rowIdx)]
        for (let i = start; i <= end; i++) next.add(displayTasks[i].id)
      } else {
        if (next.has(taskId)) next.delete(taskId)
        else next.add(taskId)
      }
      return next
    })
    setLastSelectedIdx(rowIdx)
  }, [lastSelectedIdx, displayTasks])

  const handleSelectAll = useCallback(() => {
    if (selectedRows.size === displayTasks.length) setSelectedRows(new Set())
    else setSelectedRows(new Set(displayTasks.map(t => t.id)))
  }, [selectedRows.size, displayTasks])

  // ---------------------------------------------------------------------------
  // Bulk actions
  // ---------------------------------------------------------------------------
  const bulkUpdate = useCallback((updates: Partial<Task>) => {
    selectedRows.forEach(id => handleUpdate(id, updates))
    setSelectedRows(new Set())
  }, [selectedRows, handleUpdate])

  // ---------------------------------------------------------------------------
  // Keyboard navigation
  // ---------------------------------------------------------------------------
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // Title editing mode — handle locally
    if (editingCell?.col === COL_TITLE) {
      if (e.key === 'Enter') { e.preventDefault(); commitTitleEdit() }
      else if (e.key === 'Escape') { e.preventDefault(); cancelTitleEdit() }
      else if (e.key === 'Tab') {
        e.preventDefault()
        commitTitleEdit()
        const nextCol = e.shiftKey ? COL_DONE : Math.min(COL_TITLE + 1, colCount - 1)
        setFocusedCell({ row: editingCell.row, col: nextCol })
      }
      return
    }

    // No focus — start navigating on arrow key
    if (!focusedCell) {
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        setFocusedCell({ row: 0, col: COL_TITLE })
      }
      return
    }

    const { row, col } = focusedCell
    const maxRow = displayTasks.length - 1
    const maxCol = colCount - 1

    switch (e.key) {
      case 'ArrowUp':
        e.preventDefault()
        setFocusedCell({ row: Math.max(0, row - 1), col })
        break
      case 'ArrowDown':
        e.preventDefault()
        setFocusedCell({ row: Math.min(maxRow, row + 1), col })
        break
      case 'ArrowLeft':
        e.preventDefault()
        setFocusedCell({ row, col: Math.max(0, col - 1) })
        break
      case 'ArrowRight':
        e.preventDefault()
        setFocusedCell({ row, col: Math.min(maxCol, col + 1) })
        break
      case 'Tab':
        e.preventDefault()
        if (e.shiftKey) {
          if (col > 0) setFocusedCell({ row, col: col - 1 })
          else if (row > 0) setFocusedCell({ row: row - 1, col: maxCol })
        } else {
          if (col < maxCol) setFocusedCell({ row, col: col + 1 })
          else if (row < maxRow) setFocusedCell({ row: row + 1, col: 0 })
        }
        break
      case 'Enter':
        e.preventDefault()
        if (e.metaKey || e.ctrlKey) {
          // Cmd+Enter → open task detail
          const task = displayTasks[row]
          if (task) onTaskClick(task.id)
        } else {
          activateCell(row, col)
        }
        break
      case 'Escape':
        e.preventDefault()
        setFocusedCell(null)
        break
      case ' ':
        if (col === COL_SELECT) {
          e.preventDefault()
          const task = displayTasks[row]
          if (task) handleRowSelect(row, task.id, e.shiftKey)
        }
        break
      case 'F2':
        e.preventDefault()
        activateCell(row, col)
        break
    }
  }, [focusedCell, editingCell, displayTasks, colCount, activateCell, handleRowSelect, commitTitleEdit, cancelTitleEdit, onTaskClick])

  // ---------------------------------------------------------------------------
  // Column resize
  // ---------------------------------------------------------------------------
  const handleResizeStart = useCallback((colId: string, e: React.MouseEvent) => {
    e.preventDefault()
    const propCol = propertyColumns.find(c => c.id === colId)
    const currentW = columnWidths[colId] ?? (colId === '__title__' ? TITLE_DEFAULT_W : propCol?.defaultWidth ?? 128)
    resizeRef.current = { colId, startX: e.clientX, startW: currentW }

    const onMove = (ev: MouseEvent) => {
      if (!resizeRef.current) return
      const delta = ev.clientX - resizeRef.current.startX
      const minW = colId === '__title__' ? TITLE_MIN_W : MIN_COL_W
      const newW = Math.max(minW, resizeRef.current.startW + delta)
      setColumnWidths(prev => ({ ...prev, [colId]: newW }))
    }

    const onUp = () => {
      resizeRef.current = null
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    document.addEventListener('mousemove', onMove)
    document.addEventListener('mouseup', onUp)
  }, [columnWidths, propertyColumns])

  // ---------------------------------------------------------------------------
  // Virtualization
  // ---------------------------------------------------------------------------
  const tableRefCallback = useCallback((node: HTMLDivElement | null) => {
    if (node) {
      const vp = node.closest('[data-slot="scroll-area-viewport"]') as HTMLElement
      if (vp) setScrollEl(vp)
    }
  }, [])

  const virtualizer = useVirtualizer({
    count: scrollEl && !isGrouped ? sortedTasks.length : 0,
    getScrollElement: () => scrollEl,
    estimateSize: () => ROW_H,
    overscan: 20,
  })

  // Scroll focused row into view
  useEffect(() => {
    if (!focusedCell) return
    if (!isGrouped) {
      virtualizer.scrollToIndex(focusedCell.row, { align: 'auto' })
    } else {
      const el = gridRef.current?.querySelector(`[data-row="${focusedCell.row}"]`)
      el?.scrollIntoView({ block: 'nearest' })
    }
  }, [focusedCell?.row, isGrouped]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Derived
  // ---------------------------------------------------------------------------
  const titleW = getColWidth('__title__', TITLE_DEFAULT_W)
  const allSelected = displayTasks.length > 0 && selectedRows.size === displayTasks.length
  const someSelected = selectedRows.size > 0

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <div
      className="h-full flex flex-col outline-none"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      ref={gridRef}
    >
      {/* Bulk Actions Bar */}
      {someSelected ? (
        <div className="px-5 py-2 border-b border-border bg-primary/5 flex items-center gap-3 flex-shrink-0">
          <span className="text-xs font-medium text-primary">{selectedRows.size} selected</span>
          <div className="h-4 w-px bg-border" />
          <BulkStatusButton onSelect={s => bulkUpdate({ status: s })} />
          <BulkPriorityButton onSelect={p => bulkUpdate({ priority: p })} />
          <button
            onClick={() => setSelectedRows(new Set())}
            className="text-xs text-muted-foreground hover:text-foreground ml-auto"
          >
            Clear
          </button>
        </div>
      ) : (
        <div className="px-5 py-3 border-b border-border flex items-center gap-4 flex-shrink-0">
          <span className="text-xs text-muted-foreground">{tasks.length} tasks</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-status-done">{stats.done} done</span>
        </div>
      )}

      {/* Table */}
      <ScrollArea className="flex-1 min-h-0">
        <div ref={tableRefCallback} className="min-w-[900px]">
          {/* Header */}
          <div className="flex items-center bg-card/90 backdrop-blur-sm border-b border-border/60 sticky top-0 z-10" style={{ height: HEADER_H }}>
            {/* Select All */}
            <div
              className="flex-shrink-0 h-full flex items-center justify-center cursor-pointer"
              style={{ width: SELECT_W }}
              onClick={handleSelectAll}
            >
              <div className={cn(
                'w-3.5 h-3.5 rounded border transition-colors',
                allSelected ? 'bg-primary border-primary' : someSelected ? 'bg-primary/30 border-primary' : 'border-muted-foreground/40 hover:border-primary'
              )}>
                {(allSelected || someSelected) && (
                  <svg viewBox="0 0 12 12" fill="none" className="w-full h-full text-white">
                    {allSelected
                      ? <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      : <path d="M3 6h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>}
                  </svg>
                )}
              </div>
            </div>

            {/* Done column spacer */}
            {showCheckbox && <div className="flex-shrink-0 border-r border-border" style={{ width: DONE_W }} />}

            {/* Title column header */}
            <div className="relative flex-shrink-0 border-r border-border" style={{ width: titleW, minWidth: TITLE_MIN_W }}>
              <button
                onClick={() => handleSort('title')}
                className={cn(
                  'group w-full px-3 h-full flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider',
                  'text-muted-foreground hover:text-foreground transition-colors',
                  sortField === 'title' && 'text-foreground'
                )}
                style={{ height: HEADER_H }}
              >
                Task
                <SortIcon active={sortField === 'title'} dir={sortDir} />
              </button>
              <div
                className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/40 transition-colors z-20"
                onMouseDown={e => handleResizeStart('__title__', e)}
              />
            </div>

            {/* Property column headers */}
            {propertyColumns.map(col => {
              const w = getColWidth(col.id, col.defaultWidth)
              const isSys = col.propertyDef?.is_system
              return (
                <div key={col.id} className="relative flex-shrink-0 border-r border-border" style={{ width: w }}>
                  {isSys ? (
                    <button
                      onClick={() => handleSort(col.id)}
                      className={cn(
                        'group w-full px-2 flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider',
                        'text-muted-foreground hover:text-foreground transition-colors',
                        col.align === 'center' && 'justify-center',
                        col.align === 'right' && 'justify-end',
                        sortField === col.id && 'text-foreground'
                      )}
                      style={{ height: HEADER_H }}
                    >
                      {col.label}
                      <SortIcon active={sortField === col.id} dir={sortDir} />
                    </button>
                  ) : (
                    <div style={{ height: HEADER_H }}>
                      <PropertyColumnHeader
                        definition={col.propertyDef!}
                        sortField={sortField}
                        onSort={handleCustomSort}
                        onRename={name => updateProperty(col.propertyDef!.id, { name })}
                        onHide={() => {}}
                        onDelete={() => deleteProperty(col.propertyDef!.id)}
                        onAIFill={plotId ? () => startAIPropertyFill(plotId, col.propertyDef!.id) : undefined}
                        isAIFilling={aiFillingProperties.has(col.propertyDef!.id)}
                      />
                    </div>
                  )}
                  {/* Resize handle */}
                  <div
                    className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/40 transition-colors z-20"
                    onMouseDown={e => handleResizeStart(col.id, e)}
                  />
                </div>
              )
            })}

            {/* Add property */}
            {plotId && (
              <div className="w-10 flex-shrink-0 h-full flex items-center justify-center">
                <AddPropertyPopover plotId={plotId} align="end" />
              </div>
            )}
          </div>

          {/* Rows — flat virtualized or grouped */}
          {isGrouped && groupRenderData ? (
            <div>
              {groupRenderData.map(({ group, tasks: groupSortedTasks, startIdx }) => {
                const isExpanded = expandedGroups.has(group.id)
                return (
                  <div key={group.id}>
                    {/* Group header */}
                    <div
                      className="flex items-center border-b border-border bg-muted/50 cursor-pointer hover:bg-muted/70 transition-colors sticky top-9 z-[5]"
                      style={{ height: ROW_H, backgroundColor: group.color ? `${group.color}0D` : undefined }}
                      onClick={() => toggleGroup(group.id)}
                    >
                      <div className="flex items-center gap-2 px-4 min-w-0 flex-1">
                        <ChevronRight
                          size={14}
                          className={cn(
                            'flex-shrink-0 text-muted-foreground transition-transform duration-150',
                            isExpanded && 'rotate-90',
                          )}
                        />
                        <span
                          className={cn(
                            'text-sm font-semibold truncate',
                            (group.meta?.textClass || group.meta?.className) as string | undefined,
                          )}
                          style={!group.meta?.textClass && !group.meta?.className && group.color ? { color: group.color } : undefined}
                        >{group.label}</span>
                        <span className="text-xs text-muted-foreground flex-shrink-0">{group.tasks.length}</span>
                        {group.progress > 0 && (
                          <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                            <div className="w-16 h-1 rounded-full bg-border overflow-hidden">
                              <div
                                className="h-full rounded-full bg-status-done transition-all"
                                style={{ width: `${group.progress}%` }}
                              />
                            </div>
                            <span className="text-[10px] text-muted-foreground">{group.progress}%</span>
                          </div>
                        )}
                      </div>
                    </div>
                    {/* Group rows */}
                    {isExpanded && groupSortedTasks.map((task, taskIdx) => {
                      const rowIdx = startIdx + taskIdx
                      const isFocusedRow = focusedCell?.row === rowIdx
                      return (
                        <GridRow
                          key={task.id}
                          task={task}
                          rowIdx={rowIdx}

                          isEven={taskIdx % 2 === 0}
                          isSelected={selectedRows.has(task.id)}
                          focusedCol={isFocusedRow ? (focusedCell?.col ?? null) : null}
                          editingTitle={editingCell?.row === rowIdx && editingCell.col === COL_TITLE ? editingTitle : null}
                          titleInputRef={editingCell?.row === rowIdx && editingCell.col === COL_TITLE ? titleInputRef : undefined}
                          onEditingTitleChange={setEditingTitle}
                          onCommitTitle={commitTitleEdit}
                          onCancelTitle={cancelTitleEdit}
                          onCellClick={col => setFocusedCell({ row: rowIdx, col })}
                          onCellDoubleClick={col => {
                            setFocusedCell({ row: rowIdx, col })
                            activateCell(rowIdx, col)
                          }}
                          onSelectToggle={e => handleRowSelect(rowIdx, task.id, e.shiftKey)}
                          onUpdate={updates => handleUpdate(task.id, updates)}
                          onTaskClick={() => onTaskClick(task.id)}
                          collaborators={collaborators}
                          propertyColumns={propertyColumns}
                          getColWidth={getColWidth}
                          onPropertyValueChange={onPropertyValueChange}
                          onArtifactClick={(id, title) => setArtifactModalTask({ id, title })}
                          showCheckbox={showCheckbox}
                          aiFillingProperties={aiFillingProperties}
                        />
                      )
                    })}
                  </div>
                )
              })}
            </div>
          ) : (
            <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
              {virtualizer.getVirtualItems().map(vItem => {
                const task = sortedTasks[vItem.index]
                const rowIdx = vItem.index
                const isFocusedRow = focusedCell?.row === rowIdx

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
                    <GridRow
                      task={task}
                      rowIdx={rowIdx}
                      isEven={rowIdx % 2 === 0}
                      isSelected={selectedRows.has(task.id)}
                      focusedCol={isFocusedRow ? (focusedCell?.col ?? null) : null}
                      editingTitle={editingCell?.row === rowIdx && editingCell.col === COL_TITLE ? editingTitle : null}
                      titleInputRef={editingCell?.row === rowIdx && editingCell.col === COL_TITLE ? titleInputRef : undefined}
                      onEditingTitleChange={setEditingTitle}
                      onCommitTitle={commitTitleEdit}
                      onCancelTitle={cancelTitleEdit}
                      onCellClick={col => setFocusedCell({ row: rowIdx, col })}
                      onCellDoubleClick={col => {
                        setFocusedCell({ row: rowIdx, col })
                        activateCell(rowIdx, col)
                      }}
                      onSelectToggle={e => handleRowSelect(rowIdx, task.id, e.shiftKey)}
                      onUpdate={updates => handleUpdate(task.id, updates)}
                      onTaskClick={() => onTaskClick(task.id)}
                      collaborators={collaborators}
                      propertyColumns={propertyColumns}
                      getColWidth={getColWidth}
                      onPropertyValueChange={onPropertyValueChange}
                      onArtifactClick={(id, title) => setArtifactModalTask({ id, title })}
                      showCheckbox={showCheckbox}
                      aiFillingProperties={aiFillingProperties}
                    />
                  </div>
                )
              })}
            </div>
          )}

          {/* Footer */}
          <div className="flex items-center bg-card/90 backdrop-blur-sm border-t border-border/60 sticky bottom-0" style={{ height: HEADER_H }}>
            <div className="flex-shrink-0" style={{ width: SELECT_W }} />
            {showCheckbox && <div className="flex-shrink-0 border-r border-border" style={{ width: DONE_W }} />}
            <div
              className="px-3 text-xs font-medium text-foreground flex-shrink-0 border-r border-border"
              style={{ width: titleW, minWidth: TITLE_MIN_W }}
            >
              {tasks.length} tasks
            </div>
            {propertyColumns.map(col => {
              const w = getColWidth(col.id, col.defaultWidth)
              const sysKey = col.propertyDef?.system_key
              if (sysKey === 'status') {
                return (
                  <div key={col.id} className="px-2 flex justify-center text-xs text-muted-foreground flex-shrink-0 border-r border-border" style={{ width: w }}>
                    {stats.done}/{tasks.length}
                  </div>
                )
              }
              return <div key={col.id} className="px-2 flex-shrink-0 border-r border-border" style={{ width: w }} />
            })}
            {plotId && <div className="w-10 flex-shrink-0" />}
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {/* Artifact Preview Modal */}
      {artifactModalTask && (
        <ArtifactPreviewModal
          open={!!artifactModalTask}
          onOpenChange={open => { if (!open) setArtifactModalTask(null) }}
          taskId={artifactModalTask.id}
          taskTitle={artifactModalTask.title}
        />
      )}
    </div>
  )
}
