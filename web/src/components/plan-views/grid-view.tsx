// =============================================================================
// GRID VIEW
// Spreadsheet-style table with sortable columns and inline editing.
// =============================================================================

import { useState, useMemo, useEffect } from 'react'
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
import { ChevronDownIcon, ChevronUpIcon, GripIcon, DollarIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { PRIORITY_ORDER, STATUS_ORDER } from '@/constants'
import type { Card, Phase, PlanCollaborator } from '@/types'

import {
  type LayoutProps,
  formatBudget,
  getStatusConfig,
  getPriorityConfig,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
  StatusEditor,
  DoneCheckbox,
} from './shared'

// =============================================================================
// TYPES & CONSTANTS
// =============================================================================

type SortField = 'title' | 'phase' | 'status' | 'priority' | 'budget' | 'due_date'
type SortDir = 'asc' | 'desc'

const CHECKBOX_W = 'w-7 flex-shrink-0'

const COLUMNS = [
  { id: 'title' as const, label: 'Task', width: 'min-w-[200px] flex-1', align: 'left' as const },
  { id: 'phase' as const, label: 'Phase', width: 'w-44 flex-shrink-0', align: 'left' as const },
  { id: 'status' as const, label: 'Status', width: 'w-28 flex-shrink-0', align: 'center' as const },
  { id: 'priority' as const, label: 'Priority', width: 'w-24 flex-shrink-0', align: 'center' as const },
  { id: 'due_date' as const, label: 'Due', width: 'w-28 flex-shrink-0', align: 'center' as const },
  { id: 'budget' as const, label: 'Budget', width: 'w-20 flex-shrink-0', align: 'right' as const },
]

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
  card: Card
  phase?: Phase
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isEven: boolean
  collaborators?: PlanCollaborator[]
}

function SortableRow({ card, phase, onClick, onUpdate, isEven, collaborators }: RowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
    isOver,
  } = useSortable({ id: card.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const isDone = card.is_done

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        'flex items-center h-10 border-b border-border/20 group',
        isEven ? 'bg-background' : 'bg-card/30',
        isDragging && 'opacity-40 z-10',
        isOver && !isDragging && 'bg-primary/10 border-t-2 border-t-primary',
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

      {/* Title + Assignee */}
      <div
        className={cn('px-3 flex items-center gap-2 h-full cursor-pointer', COLUMNS[0].width)}
        onClick={onClick}
      >
        <AssigneeEditor
          variant="avatar"
          assignedToId={card.assigned_to_id}
          onSelect={(id) => onUpdate({ assigned_to_id: id ?? undefined })}
          collaborators={collaborators}
        />
        <span className={cn(
          'text-sm truncate',
          isDone ? 'text-muted-foreground line-through' : 'text-foreground'
        )}>
          {card.title}
        </span>
      </div>

      {/* Phase */}
      <div className={cn('px-3 h-full flex items-center cursor-pointer', COLUMNS[1].width)} onClick={onClick}>
        {phase ? (
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: phase.color }} />
            <span className="text-xs text-muted-foreground truncate">{phase.name}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>

      {/* Status */}
      <div className={cn('px-3 h-full flex items-center justify-center', COLUMNS[2].width)}>
        <StatusEditor
          status={card.status}
          onSelect={(status) => onUpdate({ status: status as Card['status'] })}
        />
      </div>

      {/* Priority */}
      <div className={cn('px-3 h-full flex items-center justify-center', COLUMNS[3].width)}>
        <PriorityEditor
          variant="compact"
          priority={card.priority}
          onSelect={(priority) => onUpdate({ priority: priority as Card['priority'] })}
        />
      </div>

      {/* Due Date */}
      <div className={cn('px-3 h-full flex items-center justify-center', COLUMNS[4].width)}>
        <DueDateEditor
          variant="compact"
          dueDate={card.due_date}
          status={card.status}
          onSelect={(date) => onUpdate({ due_date: date ?? undefined })}
        />
      </div>

      {/* Budget */}
      <div className={cn('px-3 h-full flex items-center justify-end cursor-pointer', COLUMNS[5].width)} onClick={onClick}>
        {card.budget ? (
          <span className="text-xs font-mono text-muted-foreground flex items-center gap-1">
            <DollarIcon size={10} className="opacity-50" />
            {formatBudget(card.budget)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground/50">—</span>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// ROW OVERLAY (drag preview)
// =============================================================================

function RowOverlay({ card, phase }: { card: Card; phase?: Phase }) {
  const status = getStatusConfig(card.status)
  const priority = getPriorityConfig(card.priority)

  return (
    <div className="flex items-center h-10 bg-card border border-border rounded shadow-lg">
      <div className="w-8 flex-shrink-0 flex items-center justify-center">
        <GripIcon size={12} className="text-muted-foreground" />
      </div>
      <div className={CHECKBOX_W}>
        <DoneCheckbox size="compact" isDone={card.is_done} onToggle={() => {}} />
      </div>
      <div className={cn('px-3 flex items-center gap-2', COLUMNS[0].width)}>
        <span className="text-sm text-foreground truncate">{card.title}</span>
      </div>
      <div className={cn('px-3', COLUMNS[1].width)}>
        {phase && (
          <div className="flex items-center gap-1.5">
            <div className="w-2 h-2 rounded-full" style={{ backgroundColor: phase.color }} />
            <span className="text-xs text-muted-foreground">{phase.name}</span>
          </div>
        )}
      </div>
      <div className={cn('px-3 flex justify-center', COLUMNS[2].width)}>
        <span className={cn('px-2 py-0.5 rounded text-[10px] font-medium', status.badgeClass)}>{status.label}</span>
      </div>
      <div className={cn('px-3 flex justify-center', COLUMNS[3].width)}>
        <span className={cn('text-xs', priority.className)}>{priority.label}</span>
      </div>
      <div className={cn('px-3 flex justify-center', COLUMNS[4].width)}>
        {card.due_date && (
          <span className="text-xs text-muted-foreground">
            {new Date(card.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          </span>
        )}
      </div>
      <div className={cn('px-3 text-right', COLUMNS[5].width)}>
        {card.budget && <span className="text-xs font-mono text-muted-foreground">{formatBudget(card.budget)}</span>}
      </div>
    </div>
  )
}

// =============================================================================
// GRID VIEW
// =============================================================================

export function GridView({ phases, cards, onCardClick, onCardUpdate: onCardUpdateProp, collaborators }: LayoutProps) {
  const [sortField, setSortField] = useState<SortField>('phase')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [localCards, setLocalCards] = useState(cards)
  const [activeId, setActiveId] = useState<string | null>(null)

  useEffect(() => {
    setLocalCards(cards)
  }, [cards])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // Sort cards
  const sortedCards = useMemo(() => {
    return [...localCards].sort((a, b) => {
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
        case 'budget':
          cmp = (a.budget || 0) - (b.budget || 0)
          break
        case 'due_date':
          cmp = (a.due_date ? new Date(a.due_date).getTime() : Infinity) -
                (b.due_date ? new Date(b.due_date).getTime() : Infinity)
          break
      }
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [localCards, phases, sortField, sortDir])

  const getPhase = (id?: string) => id ? phases.find(p => p.id === id) : undefined
  const activeCard = activeId ? localCards.find(c => c.id === activeId) : null

  const stats = useMemo(() => ({
    total: cards.reduce((sum, c) => sum + (c.budget || 0), 0),
    done: cards.filter(c => c.is_done).length,
  }), [cards])

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDir('asc')
    }
  }

  const handleUpdate = (cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
    onCardUpdateProp?.(cardId, updates)
  }

  const handleDragStart = (e: DragStartEvent) => {
    setActiveId(e.active.id as string)
  }

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    setActiveId(null)

    if (over && active.id !== over.id) {
      const oldIndex = sortedCards.findIndex(c => c.id === active.id)
      const newIndex = sortedCards.findIndex(c => c.id === over.id)
      if (oldIndex !== -1 && newIndex !== -1) {
        setLocalCards(arrayMove(sortedCards, oldIndex, newIndex))
      }
    }
  }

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
          <span className="text-xs text-muted-foreground">{cards.length} tasks</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs text-status-done">{stats.done} done</span>
          <span className="ml-auto text-xs font-mono text-muted-foreground">{formatBudget(stats.total)} total</span>
        </div>

        {/* Table */}
        <ScrollArea className="flex-1 min-h-0">
          <div className="min-w-[900px]">
            {/* Header */}
            <div className="flex items-center h-9 bg-card border-b border-border sticky top-0 z-10">
              <div className="w-8 flex-shrink-0" />
              <div className={CHECKBOX_W} />
              {COLUMNS.map(col => (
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
              ))}
            </div>

            {/* Rows */}
            <SortableContext items={sortedCards.map(c => c.id)} strategy={verticalListSortingStrategy}>
              {sortedCards.map((card, i) => (
                <SortableRow
                  key={card.id}
                  card={card}
                  phase={getPhase(card.phase_id)}
                  onClick={() => onCardClick(card.id)}
                  onUpdate={updates => handleUpdate(card.id, updates)}
                  isEven={i % 2 === 0}
                  collaborators={collaborators}
                />
              ))}
            </SortableContext>

            {/* Footer */}
            <div className="flex items-center h-9 bg-card border-t border-border sticky bottom-0">
              <div className="w-8 flex-shrink-0" />
              <div className={CHECKBOX_W} />
              <div className={cn('px-3 text-xs font-medium text-foreground', COLUMNS[0].width)}>{cards.length} tasks</div>
              <div className={cn('px-3 text-xs text-muted-foreground', COLUMNS[1].width)}>{phases.length} phases</div>
              <div className={cn('px-3 flex justify-center text-xs text-muted-foreground', COLUMNS[2].width)}>
                {stats.done}/{cards.length}
              </div>
              <div className={cn('px-3', COLUMNS[3].width)} />
              <div className={cn('px-3', COLUMNS[4].width)} />
              <div className={cn('px-3 text-right text-xs font-mono text-muted-foreground', COLUMNS[5].width)}>
                {formatBudget(stats.total)}
              </div>
            </div>
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeCard && <RowOverlay card={activeCard} phase={getPhase(activeCard.phase_id)} />}
      </DragOverlay>
    </DndContext>
  )
}
