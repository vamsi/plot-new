// =============================================================================
// TIMELINE LEFT PANEL — Phase groups, task rows, resize divider
// =============================================================================

import { cn } from '@/lib/utils'
import { FlagIcon } from '@/components/icons'
import type { Card, Phase, PlanCollaborator } from '@/types'
import type { PropertiesVisibility } from '@/components/plan'
import type { DragState } from './timeline-types'
import { TIMELINE_CONFIG } from './timeline-types'
import {
  calculateProgress,
  getProgressColorClass,
  getStatusConfig,
  getPriorityConfig,
  DoneCheckbox,
  AssigneeEditor,
} from '../shared'

// =============================================================================
// LEFT TASK ROW
// =============================================================================

interface LeftRowProps {
  card: Card
  onClick: () => void
  onUpdate: (updates: Partial<Card>) => void
  isActive: boolean
  properties?: PropertiesVisibility
  collaborators?: PlanCollaborator[]
}

function LeftTaskRow({ card, onClick, onUpdate, isActive, properties, collaborators }: LeftRowProps) {
  const isDone = card.is_done
  const status = getStatusConfig(card.status)
  const priority = getPriorityConfig(card.priority)

  return (
    <div
      style={{ height: TIMELINE_CONFIG.rowHeight }}
      onClick={onClick}
      className={cn(
        'flex items-center gap-2 px-3 border-b border-border/30 hover:bg-card-hover cursor-pointer group',
        isActive && 'bg-primary/5',
      )}
    >
      <DoneCheckbox
        size="compact"
        isDone={isDone}
        onToggle={() => onUpdate({ is_done: !isDone })}
      />

      <div className={cn('flex-shrink-0 px-1.5 py-0.5 rounded text-[9px] font-medium leading-none', status.badgeClass)}>
        {status.label}
      </div>

      <span
        className={cn(
          'text-xs truncate flex-1 min-w-0',
          isDone ? 'text-muted-foreground line-through' : 'text-muted-foreground group-hover:text-foreground',
        )}
      >
        {card.title}
      </span>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        {properties?.priority !== false && (
          <span className={cn('flex-shrink-0', priority.className)} title={priority.label}>
            <FlagIcon size={10} />
          </span>
        )}
        {properties?.assignee !== false && (
          <AssigneeEditor
            variant="avatar"
            assignedToId={card.assigned_to_id}
            onSelect={id => onUpdate({ assigned_to_id: id ?? undefined })}
            collaborators={collaborators}
          />
        )}
      </div>
    </div>
  )
}

// =============================================================================
// LEFT PANEL
// =============================================================================

interface TimelineLeftPanelProps {
  phases: Phase[]
  localCards: Card[]
  leftWidth: number
  isResizing: boolean
  dragState: DragState | null
  properties?: PropertiesVisibility
  collaborators?: PlanCollaborator[]
  onCardClick: (cardId: string) => void
  onCardUpdate: (cardId: string, updates: Partial<Card>) => void
  onDividerMouseDown: (e: React.MouseEvent) => void
}

export function TimelineLeftPanel({
  phases,
  localCards,
  leftWidth,
  isResizing,
  dragState,
  properties,
  collaborators,
  onCardClick,
  onCardUpdate,
  onDividerMouseDown,
}: TimelineLeftPanelProps) {
  return (
    <div
      className="flex-shrink-0 bg-background sticky left-0 z-20 relative"
      style={{ width: leftWidth }}
    >
      {/* Sticky header */}
      <div
        className="sticky top-0 z-20 border-b border-border border-r border-r-border bg-card flex items-end px-4 pb-1.5"
        style={{ height: TIMELINE_CONFIG.headerHeight }}
      >
        <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">Tasks</span>
      </div>

      {/* Phase groups */}
      <div className="border-r border-border">
        {phases.map(phase => {
          const phaseCards = localCards.filter(c => c.phase_id === phase.id)
          const progress = calculateProgress(phaseCards)
          const colorClass = getProgressColorClass(progress)

          return (
            <div key={phase.id}>
              <div
                style={{ height: TIMELINE_CONFIG.rowHeight }}
                className="flex items-center gap-2 px-4 border-b border-border bg-card"
              >
                <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: phase.color }} />
                <span className={cn('text-xs font-medium truncate', colorClass)}>{phase.name}</span>
                <span className="text-[10px] text-muted-foreground ml-auto flex-shrink-0">{phaseCards.length}</span>
              </div>

              {phaseCards.map(card => (
                <LeftTaskRow
                  key={card.id}
                  card={card}
                  onClick={() => !dragState && onCardClick(card.id)}
                  onUpdate={updates => onCardUpdate(card.id, updates)}
                  isActive={dragState?.cardId === card.id}
                  properties={properties}
                  collaborators={collaborators}
                />
              ))}
            </div>
          )
        })}
      </div>

      {/* Resize divider */}
      <div
        className={cn(
          'absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-30 transition-colors',
          'hover:bg-primary/40',
          isResizing && 'bg-primary/40',
        )}
        onMouseDown={onDividerMouseDown}
      />
    </div>
  )
}
