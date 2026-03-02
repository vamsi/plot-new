// =============================================================================
// SHARED PROPERTY EDITORS
// Inline-editable property components used across all layout views.
// These provide a consistent editing experience for task properties.
// =============================================================================

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { UserIcon, CalendarIcon, FlagIcon, CheckIcon } from '@/components/icons'
import type { PlotCollaborator } from '@/types'
import { cn } from '@/lib/utils'
import {
  STATUS_OPTIONS,
  PRIORITY_OPTIONS,
  getDatePresets,
  getStatusConfig,
  getPriorityConfig,
} from './constants'
import { formatShortDate, toISODateString, isOverdue } from './utils'

// =============================================================================
// ASSIGNEE EDITOR
// =============================================================================

interface AssigneeEditorProps {
  assignedToId?: string
  onSelect: (id: string | null) => void
  /** Display mode: 'full' shows name, 'compact' shows initials only, 'avatar' shows just the avatar */
  variant?: 'full' | 'compact' | 'avatar'
  /** Plot collaborators available for assignment */
  collaborators?: PlotCollaborator[]
}

export function AssigneeEditor({ assignedToId, onSelect, variant = 'full', collaborators = [] }: AssigneeEditorProps) {
  // Only resolved collaborators (with user accounts) can be assigned to tasks
  const resolvedCollaborators = collaborators.filter(c => !c.is_pending)
  const hasAssignee = !!assignedToId
  const assignedCollab = resolvedCollaborators.find(c => c.user_id === assignedToId)

  const getInitials = (name?: string, email?: string) => {
    if (name) return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    return (email || '?')[0].toUpperCase()
  }

  const renderTrigger = () => {
    if (variant === 'avatar') {
      if (assignedCollab) {
        return (
          <button
            onClick={e => e.stopPropagation()}
            className="w-5 h-5 rounded-full flex items-center justify-center hover:ring-2 hover:ring-primary/30 transition-all"
            title={assignedCollab.user?.full_name || assignedCollab.user?.email}
          >
            <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
              <span className="text-[8px] font-medium text-primary">
                {getInitials(assignedCollab.user?.full_name, assignedCollab.user?.email)}
              </span>
            </div>
          </button>
        )
      }
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="w-5 h-5 rounded-full flex items-center justify-center hover:ring-2 hover:ring-primary/30 transition-all"
        >
          <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
            <UserIcon size={10} className="text-muted-foreground" />
          </div>
        </button>
      )
    }

    if (variant === 'compact') {
      if (assignedCollab) {
        return (
          <button
            onClick={e => e.stopPropagation()}
            className="flex items-center gap-1.5 text-foreground hover:text-primary transition-colors"
          >
            <div className="w-4 h-4 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
              <span className="text-[7px] font-medium text-primary">
                {getInitials(assignedCollab.user?.full_name, assignedCollab.user?.email)}
              </span>
            </div>
            <span className="text-xs truncate max-w-[60px]">
              {assignedCollab.user?.full_name?.split(' ')[0] || assignedCollab.user?.email?.split('@')[0]}
            </span>
          </button>
        )
      }
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
        >
          <UserIcon size={14} className="opacity-60" />
          <span className="text-xs">—</span>
        </button>
      )
    }

    // Full variant
    if (assignedCollab) {
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
        >
          <UserIcon size={14} className="property-icon" />
          <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center">
            <span className="text-[8px] font-medium text-primary">
              {getInitials(assignedCollab.user?.full_name, assignedCollab.user?.email)}
            </span>
          </div>
          <span className="text-sm text-foreground">
            {assignedCollab.user?.full_name || assignedCollab.user?.email}
          </span>
        </button>
      )
    }

    return (
      <button
        onClick={e => e.stopPropagation()}
        className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
      >
        <UserIcon size={14} className="property-icon" />
        <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
          <UserIcon size={10} className="text-muted-foreground" />
        </div>
        <span className="text-sm text-muted-foreground">Unassigned</span>
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Assign to</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {resolvedCollaborators.length === 0 ? (
          <DropdownMenuItem disabled className="text-xs text-muted-foreground italic">
            No collaborators yet
          </DropdownMenuItem>
        ) : (
          resolvedCollaborators.map(collab => (
            <DropdownMenuItem
              key={collab.id}
              onClick={e => { e.stopPropagation(); onSelect(collab.user_id) }}
              className="flex items-center gap-2"
            >
              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                <span className="text-[8px] font-medium text-primary">
                  {getInitials(collab.user?.full_name, collab.user?.email)}
                </span>
              </div>
              <span className="text-sm truncate">
                {collab.user?.full_name || collab.user?.email}
              </span>
              {assignedToId === collab.user_id && (
                <CheckIcon size={12} className="ml-auto text-primary flex-shrink-0" />
              )}
            </DropdownMenuItem>
          ))
        )}
        {hasAssignee && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={e => { e.stopPropagation(); onSelect(null) }}
              className="text-muted-foreground"
            >
              Remove assignee
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// DUE DATE EDITOR
// =============================================================================

interface DueDateEditorProps {
  dueDate?: string
  status?: string
  onSelect: (date: string | null) => void
  /** Display mode: 'full' shows icon + date, 'compact' shows smaller text */
  variant?: 'full' | 'compact'
}

export function DueDateEditor({ dueDate, status = 'todo', onSelect, variant = 'full' }: DueDateEditorProps) {
  const formattedDate = dueDate ? formatShortDate(dueDate) : null
  const overdue = isOverdue(dueDate, status)
  const presets = getDatePresets()

  const renderTrigger = () => {
    if (variant === 'compact') {
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors w-20"
        >
          <CalendarIcon size={14} className="opacity-60" />
          <span className={cn('text-xs', overdue && 'text-destructive font-medium')}>
            {formattedDate || '—'}
          </span>
        </button>
      )
    }

    // Full variant
    return (
      <button
        onClick={e => e.stopPropagation()}
        className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
      >
        <CalendarIcon size={14} className="property-icon" />
        <span className={cn('text-sm', overdue ? 'text-destructive font-medium' : '')}>
          {formattedDate || <span className="text-muted-foreground">No date</span>}
        </span>
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuLabel className="text-xs">Set due date</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={e => { e.stopPropagation(); onSelect(toISODateString(presets.today)) }}>
          Today
        </DropdownMenuItem>
        <DropdownMenuItem onClick={e => { e.stopPropagation(); onSelect(toISODateString(presets.tomorrow)) }}>
          Tomorrow
        </DropdownMenuItem>
        <DropdownMenuItem onClick={e => { e.stopPropagation(); onSelect(toISODateString(presets.nextWeek)) }}>
          Next week
        </DropdownMenuItem>
        <DropdownMenuItem onClick={e => { e.stopPropagation(); onSelect(toISODateString(presets.nextMonth)) }}>
          Next month
        </DropdownMenuItem>
        {dueDate && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={e => { e.stopPropagation(); onSelect(null) }}
              className="text-muted-foreground"
            >
              Remove date
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// PRIORITY EDITOR
// =============================================================================

interface PriorityEditorProps {
  priority: string | null
  onSelect: (priority: string) => void
  /** Display mode: 'full' shows icon + label, 'compact' shows smaller */
  variant?: 'full' | 'compact'
  /** Custom priority options (from system property). Falls back to PRIORITY_OPTIONS. */
  options?: typeof PRIORITY_OPTIONS
}

export function PriorityEditor({ priority, onSelect, variant = 'full', options }: PriorityEditorProps) {
  const resolvedOptions = options || PRIORITY_OPTIONS
  const config = priority ? (resolvedOptions.find(o => o.value === priority) ?? getPriorityConfig(priority)) : null

  const renderTrigger = () => {
    if (variant === 'compact') {
      if (!config) {
        return (
          <button
            onClick={e => e.stopPropagation()}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors w-20"
          >
            <FlagIcon size={14} className="opacity-40" />
            <span className="text-xs text-muted-foreground">—</span>
          </button>
        )
      }
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors w-20"
        >
          <FlagIcon size={14} className={cn('opacity-60', config.className)} />
          <span className={cn('text-xs', config.className)}>{config.label}</span>
        </button>
      )
    }

    // Full variant
    if (!config) {
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
        >
          <FlagIcon size={14} className="property-icon" />
          <span className="text-sm text-muted-foreground">No priority</span>
        </button>
      )
    }
    return (
      <button
        onClick={e => e.stopPropagation()}
        className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
      >
        <FlagIcon size={14} className={cn('property-icon', config.className)} />
        <span className={cn('text-sm', config.className)}>{config.label}</span>
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-36">
        <DropdownMenuLabel className="text-xs">Set priority</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {resolvedOptions.map(option => (
          <DropdownMenuItem
            key={option.value}
            onClick={e => { e.stopPropagation(); onSelect(option.value) }}
            className="flex items-center gap-2"
          >
            <FlagIcon size={12} className={option.className} />
            <span className={option.className}>{option.label}</span>
            {priority === option.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
        {priority && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={e => { e.stopPropagation(); onSelect('') }}
              className="text-muted-foreground"
            >
              No priority
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// DONE CHECKBOX
// Shared done-toggle used across Board, List, and Grid views
// =============================================================================

interface DoneCheckboxProps {
  isDone: boolean
  onToggle: () => void
  /** 'default' = w-5 (Board), 'compact' = w-4 (List/Grid) */
  size?: 'default' | 'compact'
}

export function DoneCheckbox({ isDone, onToggle, size = 'default' }: DoneCheckboxProps) {
  const isCompact = size === 'compact'
  const outer = isCompact ? 'w-4 h-4' : 'w-5 h-5'
  const svgSize = isCompact ? 8 : 10

  return (
    <button
      onClick={(e) => { e.stopPropagation(); onToggle() }}
      className={cn(
        outer,
        'rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors',
        isDone ? 'bg-status-done border-status-done' : 'border-muted-foreground/40 hover:border-primary'
      )}
    >
      {isDone && (
        <svg width={svgSize} height={svgSize} viewBox="0 0 12 12" fill="none" className="text-white">
          <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      )}
    </button>
  )
}

// =============================================================================
// STATUS EDITOR
// =============================================================================

interface StatusEditorProps {
  status: string
  onSelect: (status: string) => void
  /** Custom status options (from system property). Falls back to STATUS_OPTIONS. */
  options?: typeof STATUS_OPTIONS
}

export function StatusEditor({ status, onSelect, options }: StatusEditorProps) {
  const resolvedOptions = options || STATUS_OPTIONS
  const config = resolvedOptions.find(o => o.value === status) ?? getStatusConfig(status)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          onClick={e => e.stopPropagation()}
          className="transition-colors hover:brightness-110"
        >
          <span className={cn('px-2 py-0.5 rounded text-[10px] font-medium', config.badgeClass)}>{config.label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-36">
        <DropdownMenuLabel className="text-xs">Set status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {resolvedOptions.map(option => (
          <DropdownMenuItem
            key={option.value}
            onClick={e => { e.stopPropagation(); onSelect(option.value) }}
            className="flex items-center gap-2"
          >
            <span className={cn('px-2 py-0.5 rounded text-[10px] font-medium', option.badgeClass)}>
              {option.label}
            </span>
            {status === option.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
