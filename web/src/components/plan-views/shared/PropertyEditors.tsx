// =============================================================================
// SHARED PROPERTY EDITORS
// Inline-editable property components used across all layout views.
// These provide a consistent editing experience for card properties.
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
import { cn } from '@/lib/utils'
import { TEAM_MEMBERS } from '@/data'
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
}

export function AssigneeEditor({ assignedToId, onSelect, variant = 'full' }: AssigneeEditorProps) {
  const assignee = assignedToId ? TEAM_MEMBERS.find(a => a.id === assignedToId) : null

  const renderTrigger = () => {
    if (variant === 'avatar') {
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="w-5 h-5 rounded-full flex items-center justify-center hover:ring-2 hover:ring-primary/30 transition-all"
        >
          {assignee ? (
            <div className={cn('w-5 h-5 rounded-full bg-gradient-to-br flex items-center justify-center', assignee.color)}>
              <span className="text-[9px] text-white font-medium">{assignee.initials}</span>
            </div>
          ) : (
            <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
              <UserIcon size={10} className="text-muted-foreground" />
            </div>
          )}
        </button>
      )
    }

    if (variant === 'compact') {
      return (
        <button
          onClick={e => e.stopPropagation()}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
        >
          <UserIcon size={14} className="opacity-60" />
          <span className="text-xs">{assignee?.initials ?? '—'}</span>
        </button>
      )
    }

    // Full variant
    return (
      <button
        onClick={e => e.stopPropagation()}
        className="property-row hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full"
      >
        <UserIcon size={14} className="property-icon" />
        {assignee ? (
          <>
            <div className={cn('w-5 h-5 rounded-full bg-gradient-to-br flex items-center justify-center', assignee.color)}>
              <span className="text-[10px] text-white font-medium">{assignee.initials}</span>
            </div>
            <span className="text-sm">{assignee.name}</span>
          </>
        ) : (
          <>
            <div className="w-5 h-5 rounded-full bg-muted flex items-center justify-center">
              <UserIcon size={10} className="text-muted-foreground" />
            </div>
            <span className="text-sm text-muted-foreground">Unassigned</span>
          </>
        )}
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Assign to</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {TEAM_MEMBERS.map(person => (
          <DropdownMenuItem
            key={person.id}
            onClick={e => { e.stopPropagation(); onSelect(person.id) }}
            className="flex items-center gap-2"
          >
            <div className={cn('w-5 h-5 rounded-full bg-gradient-to-br flex items-center justify-center', person.color)}>
              <span className="text-[10px] text-white font-medium">{person.initials}</span>
            </div>
            <span className="text-sm">{person.name}</span>
            {assignedToId === person.id && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={e => { e.stopPropagation(); onSelect(null) }}
          className="text-muted-foreground"
        >
          Remove assignee
        </DropdownMenuItem>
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
          <span className={cn('text-xs', overdue && 'text-status-blocked font-medium')}>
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
        <span className={cn('text-sm', overdue ? 'text-status-blocked font-medium' : '')}>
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
  priority: string
  onSelect: (priority: string) => void
  /** Display mode: 'full' shows icon + label, 'compact' shows smaller */
  variant?: 'full' | 'compact'
}

export function PriorityEditor({ priority, onSelect, variant = 'full' }: PriorityEditorProps) {
  const config = getPriorityConfig(priority)

  const renderTrigger = () => {
    if (variant === 'compact') {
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
        {PRIORITY_OPTIONS.map(option => (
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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// STATUS EDITOR
// =============================================================================

interface StatusEditorProps {
  status: string
  onSelect: (status: string) => void
}

export function StatusEditor({ status, onSelect }: StatusEditorProps) {
  const config = getStatusConfig(status)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          onClick={e => e.stopPropagation()}
          className="px-2 py-0.5 rounded text-[10px] font-medium transition-colors hover:brightness-110"
        >
          <span className={cn('px-2 py-0.5 rounded', config.badgeClass)}>{config.label}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-36">
        <DropdownMenuLabel className="text-xs">Set status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {STATUS_OPTIONS.map(option => (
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
