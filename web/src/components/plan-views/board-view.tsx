// =============================================================================
// BOARD VIEW
// Kanban-style board with drag-and-drop support.
// Cards are organized into columns by phase.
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
import { CARD } from '@/constants'
import type { Card, Phase, PlanCollaborator } from '@/types'

import type { PropertiesVisibility } from '@/components/plan'
import {
  type LayoutProps,
  getProgressColorClass,
  AssigneeEditor,
  DueDateEditor,
  PriorityEditor,
} from './shared'
import { CreateCardDialog, type CreateCardFormData } from './create-card-dialog'

// =============================================================================
// TASK CARD
// Individual card with inline-editable properties
// =============================================================================

interface TaskCardProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  onDelete?: (cardId: string) => void
  isDragging?: boolean
  isHighlighted?: boolean
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function TaskCard({ card, onClick, onUpdate, onDelete, isDragging, isHighlighted, collaborators, properties, compactMode }: TaskCardProps) {
  const isDone = card.is_done
  const [confirmDelete, setConfirmDelete] = useState(false)

  const handleDelete = useCallback(() => {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    onDelete?.(card.id)
  }, [confirmDelete, onDelete, card.id])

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
        <button
          onClick={() => onUpdate({ is_done: !isDone })}
          className={cn(
            'w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors',
            isDone ? 'bg-green-500 border-green-500' : 'border-muted-foreground/40 hover:border-primary'
          )}
        >
          {isDone && (
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-white">
              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          )}
        </button>
        <h4
          onClick={onClick}
          className={cn(
            'text-sm font-medium text-foreground leading-snug flex-1 cursor-pointer hover:text-primary transition-colors',
            isDone && 'line-through text-muted-foreground'
          )}
        >
          {card.title}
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
              assignedToId={card.assigned_to_id}
              onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
              collaborators={collaborators}
            />
          )}
          {properties?.due_date !== false && (
            <DueDateEditor
              dueDate={card.due_date}
              status={card.status}
              onSelect={date => onUpdate({ due_date: date ?? undefined })}
            />
          )}
          {properties?.priority !== false && (
            <PriorityEditor
              priority={card.priority}
              onSelect={priority => onUpdate({ priority: priority as Card['priority'] })}
            />
          )}
          {properties?.attachments !== false && (card.attachment_count ?? 0) > 0 && (
            <div className="flex items-center gap-1.5 text-muted-foreground py-0.5">
              <Paperclip className="w-3.5 h-3.5 opacity-60" />
              <span className="text-xs">{card.attachment_count}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// SORTABLE CARD WRAPPER
// Adds drag-and-drop capabilities to TaskCard
// =============================================================================

function SortableCard({ card, onClick, onUpdate, onDelete, isHighlighted, collaborators, properties, compactMode }: Omit<TaskCardProps, 'isDragging'>) {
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
      <TaskCard card={card} onClick={onClick} onUpdate={onUpdate} onDelete={onDelete} isDragging={isDragging} isHighlighted={isHighlighted} collaborators={collaborators} properties={properties} compactMode={compactMode} />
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
  onCardCreate?: (phase: string, title: string) => Promise<void>
  onOpenCreateDialog?: (phaseId: string) => void
  onCardDelete?: (cardId: string) => void
  highlightedCardId?: string | null
  collaborators?: PlanCollaborator[]
  properties?: PropertiesVisibility
  compactMode?: boolean
}

function PhaseColumn({ phase, cards, onCardClick, onCardUpdate, onCardCreate, onOpenCreateDialog, onCardDelete, highlightedCardId, collaborators, properties, compactMode }: PhaseColumnProps) {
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
    if (!title || isSubmitting || !onCardCreate) return
    setIsSubmitting(true)
    try {
      await onCardCreate(phase.id, title)
      setNewTitle('')
    } finally {
      setIsSubmitting(false)
    }
  }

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
                onDelete={onCardDelete}
                isHighlighted={highlightedCardId === card.id}
                collaborators={collaborators}
                properties={properties}
                compactMode={compactMode}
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
              placeholder="Card title..."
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

export function BoardView({ phases, cards, onCardClick, highlightedCardId, onCardUpdate: onCardUpdateProp, onCardCreate, onCardCreateFull, onCardDelete, collaborators, properties, compactMode }: LayoutProps) {
  const [localCards, setLocalCards] = useState(cards)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogPhase, setDialogPhase] = useState<string | undefined>(undefined)

  const handleOpenCreateDialog = (phaseId: string) => {
    setDialogPhase(phaseId)
    setDialogOpen(true)
  }

  const handleDialogSubmit = async (data: CreateCardFormData) => {
    await onCardCreateFull?.(data)
  }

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
    onCardUpdateProp?.(cardId, updates)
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
      if (card.phase_id !== targetPhase) {
        setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      }
      return
    }

    // Dropping over another card
    const overCard = localCards.find(c => c.id === overId)
    if (overCard && card.phase_id !== overCard.phase_id) {
      setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: overCard.phase_id } : c))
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
      setLocalCards(prev => prev.map(c => c.id === active.id ? { ...c, phase_id: targetPhase } : c))
      return
    }

    // Dropping on another card - reorder
    const overCard = localCards.find(c => c.id === overId)
    if (!overCard || card.id === overCard.id) return

    const activeIndex = localCards.findIndex(c => c.id === active.id)
    const overIndex = localCards.findIndex(c => c.id === over.id)

    const newCards = [...localCards]
    const [removed] = newCards.splice(activeIndex, 1)
    removed.phase_id = overCard.phase_id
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
                cards={localCards.filter(c => c.phase_id === phase.id)}
                onCardClick={onCardClick}
                onCardUpdate={handleCardUpdate}
                onCardCreate={onCardCreate}
                onOpenCreateDialog={onCardCreateFull ? handleOpenCreateDialog : undefined}
                onCardDelete={onCardDelete ? (cardId) => onCardDelete(cardId) : undefined}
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
        {activeCard && (
          <div style={{ width: CARD.COLUMN_WIDTH }}>
            <TaskCard card={activeCard} onClick={() => {}} onUpdate={() => {}} isDragging />
          </div>
        )}
      </DragOverlay>

      {/* Create Card Dialog */}
      {onCardCreateFull && (
        <CreateCardDialog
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
