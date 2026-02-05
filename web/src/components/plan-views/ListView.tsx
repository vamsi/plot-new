// =============================================================================
// LIST VIEW
// Grouped list with collapsible phase sections and drag-and-drop support.
// =============================================================================

import { useState, useEffect } from 'react'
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
import { ChevronRightIcon, PlusIcon, DollarIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { Card } from '@/types'
import type { Phase } from '@/data'

import {
  type LayoutProps,
  formatBudget,
  calculateProgress,
  getProgressColorClass,
  getStatusConfig,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
} from './shared'

// =============================================================================
// TASK ROW
// Single row with compact inline-editable properties
// =============================================================================

interface TaskRowProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isDragging?: boolean
}

function TaskRow({ card, onClick, onUpdate, isDragging }: TaskRowProps) {
  const status = getStatusConfig(card.status)
  const isDone = card.status === 'done'

  return (
    <div
      onClick={onClick}
      className={cn(
        'flex items-center gap-4 px-4 py-3 cursor-pointer transition-all border-b border-border/30',
        'hover:bg-card-hover',
        isDragging && 'bg-card-hover shadow-sm',
        isDone && 'opacity-60'
      )}
    >
      {/* Status Badge */}
      <div className={cn('flex-shrink-0 px-2 py-0.5 rounded text-[10px] font-medium', status.badgeClass)}>
        {status.label}
      </div>

      {/* Title */}
      <div className="flex-1 min-w-0">
        <span className={cn('text-sm text-foreground', isDone && 'line-through text-muted-foreground')}>
          {card.title}
        </span>
      </div>

      {/* Properties */}
      <div className="flex items-center gap-4 flex-shrink-0">
        <AssigneeEditor
          variant="compact"
          assignedToId={card.assigned_to_id}
          onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
        />
        <DueDateEditor
          variant="compact"
          dueDate={card.due_date}
          status={card.status}
          onSelect={date => onUpdate({ due_date: date ?? undefined })}
        />
        <PriorityEditor
          variant="compact"
          priority={card.priority}
          onSelect={priority => onUpdate({ priority: priority as Card['priority'] })}
        />
        {/* Budget */}
        {card.budget ? (
          <div className="flex items-center gap-1.5 text-muted-foreground w-16 justify-end">
            <DollarIcon size={14} className="opacity-60" />
            <span className="text-xs font-mono">{formatBudget(card.budget)}</span>
          </div>
        ) : (
          <div className="w-16" />
        )}
      </div>
    </div>
  )
}

// =============================================================================
// SORTABLE ROW WRAPPER
// =============================================================================

function SortableRow({ card, onClick, onUpdate }: Omit<TaskRowProps, 'isDragging'>) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskRow card={card} onClick={onClick} onUpdate={onUpdate} isDragging={isDragging} />
    </div>
  )
}

// =============================================================================
// PHASE GROUP
// Collapsible section containing cards for a single phase
// =============================================================================

interface PhaseGroupProps {
  phase: Phase
  cards: Card[]
  isExpanded: boolean
  isOver: boolean
  onToggle: () => void
  onCardClick: (cardId: string) => void
  onCardUpdate: (cardId: string, updates: Partial<Card>) => void
}

function PhaseGroup({
  phase,
  cards,
  isExpanded,
  isOver,
  onToggle,
  onCardClick,
  onCardUpdate,
}: PhaseGroupProps) {
  const { setNodeRef } = useDroppable({
    id: `phase:${phase.id}`,
    data: { type: 'phase', phaseId: phase.id },
  })

  const progress = calculateProgress(cards)
  const colorClass = getProgressColorClass(progress)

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
        <span className="text-sm text-muted-foreground">{cards.length}</span>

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

      {/* Cards */}
      {isExpanded && (
        <div className="mt-1 ml-6 border-l border-border">
          <SortableContext items={cards.map(c => c.id)} strategy={verticalListSortingStrategy}>
            {cards.map(card => (
              <SortableRow
                key={card.id}
                card={card}
                onClick={() => onCardClick(card.id)}
                onUpdate={updates => onCardUpdate(card.id, updates)}
              />
            ))}
          </SortableContext>

          {/* Empty Drop Zone */}
          {cards.length === 0 && (
            <div className={cn(
              'flex items-center justify-center h-12 mx-4 my-2 border-2 border-dashed rounded text-xs text-muted-foreground',
              isOver ? 'border-primary bg-primary/5' : 'border-border/50'
            )}>
              Drop here to add to {phase.name}
            </div>
          )}

          {/* Add Button */}
          <button className="add-new-btn w-full px-4 py-2 ml-0.5">
            <PlusIcon size={14} />
            <span>Add new</span>
          </button>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// LIST VIEW (Main Export)
// =============================================================================

export function ListView({ phases, cards, onCardClick }: LayoutProps) {
  const [expandedPhases, setExpandedPhases] = useState<Set<string>>(() => new Set(phases.map(p => p.id)))
  const [localCards, setLocalCards] = useState(cards)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [overPhaseId, setOverPhaseId] = useState<string | null>(null)

  // Sync with parent when cards change
  useEffect(() => {
    setLocalCards(cards)
  }, [cards])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const activeCard = activeId ? localCards.find(c => c.id === activeId) : null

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

  const handleCardUpdate = (cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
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

      const card = localCards.find(c => c.id === active.id)
      if (card && card.phase !== targetPhase) {
        setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: targetPhase } : c))
      }
      return
    }

    // Over another card
    const overCard = localCards.find(c => c.id === overId)
    if (overCard) {
      setOverPhaseId(overCard.phase ?? null)
      const card = localCards.find(c => c.id === active.id)
      if (card && card.phase !== overCard.phase) {
        setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: overCard.phase } : c))
      }
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    setOverPhaseId(null)

    if (!over || active.id === over.id) return

    const overId = over.id as string
    const card = localCards.find(c => c.id === active.id)
    if (!card) return

    // Dropping on a phase
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: targetPhase } : c))
      return
    }

    // Reorder within/between phases
    const overCard = localCards.find(c => c.id === overId)
    const activeIndex = localCards.findIndex(c => c.id === active.id)
    const overIndex = localCards.findIndex(c => c.id === over.id)

    if (activeIndex !== -1 && overIndex !== -1) {
      const newCards = [...localCards]
      const [removed] = newCards.splice(activeIndex, 1)
      if (overCard) removed.phase = overCard.phase
      newCards.splice(overIndex, 0, removed)
      setLocalCards(newCards)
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
              cards={localCards.filter(c => c.phase === phase.id)}
              isExpanded={expandedPhases.has(phase.id)}
              isOver={overPhaseId === phase.id}
              onToggle={() => togglePhase(phase.id)}
              onCardClick={onCardClick}
              onCardUpdate={handleCardUpdate}
            />
          ))}
        </div>
      </ScrollArea>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeCard && (
          <div className="bg-card border border-border rounded-lg shadow-lg">
            <TaskRow card={activeCard} onClick={() => {}} onUpdate={() => {}} isDragging />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
