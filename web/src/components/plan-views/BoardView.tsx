// =============================================================================
// BOARD VIEW
// Kanban-style board with drag-and-drop support.
// Cards are organized into columns by phase.
// =============================================================================

import { useState, useEffect } from 'react'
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
import { DollarIcon, PlusIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { CARD } from '@/constants'
import type { Card } from '@/types'
import type { Phase } from '@/data'

import {
  type LayoutProps,
  formatBudget,
  getProgressColorClass,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
} from './shared'

// =============================================================================
// TASK CARD
// Individual card with inline-editable properties
// =============================================================================

interface TaskCardProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isDragging?: boolean
  isHighlighted?: boolean
}

function TaskCard({ card, onClick, onUpdate, isDragging, isHighlighted }: TaskCardProps) {
  const isDone = card.status === 'done'

  return (
    <div
      onClick={onClick}
      className={cn(
        'task-card cursor-pointer transition-all duration-300',
        isDragging && 'shadow-lg scale-[1.02] border-border-hover',
        isDone && 'opacity-60',
        isHighlighted && 'ring-2 ring-primary shadow-lg shadow-primary/30 scale-[1.02] z-10 animate-pulse'
      )}
    >
      {/* Header: Title + Budget */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <h4 className={cn(
          'text-sm font-medium text-foreground leading-snug flex-1',
          isDone && 'line-through text-muted-foreground'
        )}>
          {card.title}
        </h4>
        {card.budget && (
          <span className="budget-badge flex-shrink-0">
            <DollarIcon size={12} />
            <span>{formatBudget(card.budget)}</span>
          </span>
        )}
      </div>

      {/* Properties */}
      <div className="space-y-1">
        <AssigneeEditor
          assignedToId={card.assigned_to_id}
          onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
        />
        <DueDateEditor
          dueDate={card.due_date}
          status={card.status}
          onSelect={date => onUpdate({ due_date: date ?? undefined })}
        />
        <PriorityEditor
          priority={card.priority}
          onSelect={priority => onUpdate({ priority: priority as Card['priority'] })}
        />
      </div>
    </div>
  )
}

// =============================================================================
// SORTABLE CARD WRAPPER
// Adds drag-and-drop capabilities to TaskCard
// =============================================================================

function SortableCard({ card, onClick, onUpdate, isHighlighted }: Omit<TaskCardProps, 'isDragging'>) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: card.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners}>
      <TaskCard card={card} onClick={onClick} onUpdate={onUpdate} isDragging={isDragging} isHighlighted={isHighlighted} />
    </div>
  )
}

// =============================================================================
// PHASE COLUMN
// Droppable column containing cards for a single phase
// =============================================================================

interface PhaseColumnProps {
  phase: Phase
  cards: Card[]
  onCardClick: (cardId: string) => void
  onCardUpdate: (cardId: string, updates: Partial<Card>) => void
  highlightedCardId?: string | null
}

function PhaseColumn({ phase, cards, onCardClick, onCardUpdate, highlightedCardId }: PhaseColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `phase:${phase.id}`,
    data: { type: 'phase', phaseId: phase.id },
  })

  const colorClass = getProgressColorClass(phase.progress)

  return (
    <div
      ref={setNodeRef}
      style={{ width: CARD.COLUMN_WIDTH }}
      className={cn(
        'flex-shrink-0 flex flex-col h-full rounded-lg transition-colors',
        isOver && 'bg-primary/5 ring-2 ring-primary/20'
      )}
    >
      {/* Column Header */}
      <div className="flex items-center gap-2 mb-4 px-1">
        <span className={cn('column-header', colorClass)}>{phase.name}</span>
        <span className="text-sm text-muted-foreground">{cards.length}</span>
      </div>

      {/* Cards */}
      <div className="flex-1 overflow-y-auto min-h-[100px]">
        <SortableContext items={cards.map(c => c.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {cards.map(card => (
              <SortableCard
                key={card.id}
                card={card}
                onClick={() => onCardClick(card.id)}
                onUpdate={updates => onCardUpdate(card.id, updates)}
                isHighlighted={highlightedCardId === card.id}
              />
            ))}
          </div>
        </SortableContext>

        {/* Empty State */}
        {cards.length === 0 && (
          <div className={cn(
            'flex items-center justify-center h-20 border-2 border-dashed rounded-lg text-sm text-muted-foreground',
            isOver ? 'border-primary bg-primary/5' : 'border-border/50'
          )}>
            Drop here
          </div>
        )}

        {/* Add Button */}
        <button className="add-new-btn w-full mt-3 px-1">
          <PlusIcon size={14} />
          <span>Add new</span>
        </button>
      </div>
    </div>
  )
}

// =============================================================================
// BOARD VIEW (Main Export)
// =============================================================================

export function BoardView({ phases, cards, onCardClick, highlightedCardId }: LayoutProps) {
  const [localCards, setLocalCards] = useState(cards)
  const [activeId, setActiveId] = useState<string | null>(null)

  // Sync with parent when cards change (filtering, etc.)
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

  const handleCardUpdate = (cardId: string, updates: Partial<Card>) => {
    setLocalCards(prev => prev.map(c => c.id === cardId ? { ...c, ...updates } : c))
  }

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event
    if (!over) return

    const card = localCards.find(c => c.id === active.id)
    if (!card) return

    const overId = over.id as string

    // Dropping over a phase column
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      if (card.phase !== targetPhase) {
        setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: targetPhase } : c))
      }
      return
    }

    // Dropping over another card
    const overCard = localCards.find(c => c.id === overId)
    if (overCard && card.phase !== overCard.phase) {
      setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: overCard.phase } : c))
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)

    if (!over) return

    const card = localCards.find(c => c.id === active.id)
    if (!card) return

    const overId = over.id as string

    // Dropping on a phase column
    if (overId.startsWith('phase:')) {
      const targetPhase = overId.replace('phase:', '')
      setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase: targetPhase } : c))
      return
    }

    // Dropping on another card - reorder
    const overCard = localCards.find(c => c.id === overId)
    if (!overCard || card.id === overCard.id) return

    const activeIndex = localCards.findIndex(c => c.id === active.id)
    const overIndex = localCards.findIndex(c => c.id === over.id)

    const newCards = [...localCards]
    const [removed] = newCards.splice(activeIndex, 1)
    removed.phase = overCard.phase
    newCards.splice(overIndex, 0, removed)

    setLocalCards(newCards)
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
                cards={localCards.filter(c => c.phase === phase.id)}
                onCardClick={onCardClick}
                onCardUpdate={handleCardUpdate}
                highlightedCardId={highlightedCardId}
              />
            ))}
          </div>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {/* Drag Overlay */}
      <DragOverlay>
        {activeCard && (
          <div style={{ width: CARD.COLUMN_WIDTH }}>
            <TaskCard card={activeCard} onClick={() => {}} onUpdate={() => {}} isDragging />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
