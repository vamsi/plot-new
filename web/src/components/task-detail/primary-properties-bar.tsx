// =============================================================================
// PRIMARY PROPERTIES BAR
// Grid of property blocks for core task properties: Status, Priority,
// Due Date, Start Date (optional), Assignee.
// Each block: label on top (muted), value below (interactive).
// =============================================================================

import { useState } from 'react'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { CheckIcon, CalendarIcon, UserIcon, PlusIcon } from '@/components/icons'
import { StatusIcon } from '@/components/outline/outline-shared'
import { cn } from '@/lib/utils'
import type { TaskDetail, PlotCollaborator } from '@/types'

// =============================================================================
// CONSTANTS
// =============================================================================

const STATUS_OPTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'Doing' },
  { value: 'review', label: 'Review' },
  { value: 'done', label: 'Done' },
] as const

const PRIORITY_OPTIONS = [
  { value: 'urgent', label: 'Urgent', color: 'text-red-500', dot: 'bg-red-500' },
  { value: 'high', label: 'High', color: 'text-orange-500', dot: 'bg-orange-500' },
  { value: 'medium', label: 'Medium', color: 'text-blue-500', dot: 'bg-blue-500' },
  { value: 'low', label: 'Low', color: 'text-muted-foreground', dot: 'bg-muted-foreground/60' },
] as const

// =============================================================================
// PROPERTY BLOCK — shared card wrapper
// =============================================================================

export function PropertyBlock({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-lg bg-muted/30 px-3 py-2.5 min-w-0', className)}>
      <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">{label}</div>
      {children}
    </div>
  )
}

// =============================================================================
// STATUS
// =============================================================================

function StatusBlock({ status, onSelect }: { status: string; onSelect: (v: string) => void }) {
  const opt = STATUS_OPTIONS.find(o => o.value === status) || STATUS_OPTIONS[0]
  return (
    <PropertyBlock label="Status">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 text-[13px] text-foreground hover:opacity-80 transition-opacity focus:outline-hidden w-full">
            <StatusIcon status={status} />
            <span className="truncate">{opt.label}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          {STATUS_OPTIONS.map(o => (
            <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)} className="flex items-center gap-2.5">
              <StatusIcon status={o.value} />
              <span className="flex-1">{o.label}</span>
              {status === o.value && <CheckIcon size={12} className="text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </PropertyBlock>
  )
}

// =============================================================================
// PRIORITY
// =============================================================================

function PriorityBlock({ priority, onSelect }: { priority: string | null; onSelect: (v: string) => void }) {
  const opt = priority ? PRIORITY_OPTIONS.find(o => o.value === priority) : null
  return (
    <PropertyBlock label="Priority">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 text-[13px] hover:opacity-80 transition-opacity focus:outline-hidden w-full">
            {opt ? (
              <>
                <span className={cn('w-2 h-2 rounded-full flex-shrink-0', opt.dot)} />
                <span className={cn('truncate', opt.color)}>{opt.label}</span>
              </>
            ) : (
              <span className="text-muted-foreground/40">None</span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          {PRIORITY_OPTIONS.map(o => (
            <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)} className="flex items-center gap-2.5">
              <span className={cn('w-2 h-2 rounded-full flex-shrink-0', o.dot)} />
              <span className={cn('flex-1', o.color)}>{o.label}</span>
              {priority === o.value && <CheckIcon size={12} className="text-primary" />}
            </DropdownMenuItem>
          ))}
          {priority && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => onSelect('')} className="text-muted-foreground">
                No priority
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </PropertyBlock>
  )
}

// =============================================================================
// DATE BLOCK — reused for due date and start date
// =============================================================================

function DateBlock({
  label,
  date,
  placeholder,
  onSelect,
  onClear,
}: {
  label: string
  date: string
  placeholder: string
  onSelect: (v: string) => void
  onClear?: () => void
}) {
  const [open, setOpen] = useState(false)

  const dateObj = date ? new Date(date) : null
  const formattedDate = dateObj
    ? dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null

  const isOverdue = dateObj && dateObj < new Date() && dateObj.toDateString() !== new Date().toDateString()

  const today = new Date()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const nextWeek = new Date(today)
  nextWeek.setDate(nextWeek.getDate() + 7)

  const toDateString = (d: Date) => d.toISOString().split('T')[0]

  const selectAndClose = (value: string) => {
    onSelect(value)
    setOpen(false)
  }

  return (
    <PropertyBlock label={label}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button className={cn(
            'flex items-center gap-2 text-[13px] hover:opacity-80 transition-opacity focus:outline-hidden w-full',
            isOverdue ? 'text-destructive' : formattedDate ? 'text-foreground' : 'text-muted-foreground/40'
          )}>
            <CalendarIcon size={14} className={isOverdue ? 'text-destructive' : 'text-muted-foreground/50'} />
            <span className="truncate">{formattedDate || placeholder}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-52 p-0">
          <div className="p-1">
            {[
              { label: 'Today', date: today },
              { label: 'Tomorrow', date: tomorrow },
              { label: 'Next week', date: nextWeek },
            ].map(s => (
              <button
                key={s.label}
                onClick={() => selectAndClose(toDateString(s.date))}
                className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors"
              >
                <span className="flex-1 text-left">{s.label}</span>
                <span className="text-xs text-muted-foreground">
                  {s.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
              </button>
            ))}
          </div>
          <Separator />
          <div className="p-2">
            <input
              type="date"
              value={date || ''}
              onChange={e => { if (e.target.value) selectAndClose(e.target.value) }}
              className="w-full h-8 px-2 rounded-md border border-border bg-transparent text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary cursor-pointer"
            />
          </div>
          {onClear && date && (
            <>
              <Separator />
              <div className="p-1">
                <button
                  onClick={() => { onClear(); setOpen(false) }}
                  className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors text-muted-foreground"
                >
                  Remove date
                </button>
              </div>
            </>
          )}
        </PopoverContent>
      </Popover>
    </PropertyBlock>
  )
}

// =============================================================================
// ASSIGNEE
// =============================================================================

function AssigneeBlock({
  collaborators,
  taskAssignee,
  onSelect,
}: {
  collaborators?: PlotCollaborator[]
  taskAssignee?: string
  onSelect: (userId: string | null) => void
}) {
  const resolved = collaborators?.filter(c => !c.is_pending) || []
  const assigned = resolved.find(c => c.user_id === taskAssignee)

  if (!resolved.length) return null

  const getDisplayName = (c: PlotCollaborator) => c.user?.full_name || c.email
  const getInitial = (c: PlotCollaborator) => (c.user?.full_name || c.email)?.[0]?.toUpperCase() || '?'

  return (
    <PropertyBlock label="Assignee">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex items-center gap-2 text-[13px] hover:opacity-80 transition-opacity focus:outline-hidden w-full">
            {assigned ? (
              <>
                <div className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-medium flex-shrink-0">
                  {getInitial(assigned)}
                </div>
                <span className="text-foreground truncate">{getDisplayName(assigned)}</span>
              </>
            ) : (
              <>
                <UserIcon size={14} className="text-muted-foreground/50" />
                <span className="text-muted-foreground/40">Unassigned</span>
              </>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <DropdownMenuItem onClick={() => onSelect(null)} className="text-muted-foreground">
            Unassigned
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {resolved.map(c => (
            <DropdownMenuItem key={c.user_id} onClick={() => onSelect(c.user_id)} className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-medium flex-shrink-0">
                {getInitial(c)}
              </div>
              <span className="flex-1 truncate">{getDisplayName(c)}</span>
              {taskAssignee === c.user_id && <CheckIcon size={12} className="ml-auto text-primary" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </PropertyBlock>
  )
}

// =============================================================================
// ADD START DATE — ghost block
// =============================================================================

function AddStartDateBlock({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg border border-dashed border-border/50 px-3 py-2.5 min-w-0 hover:border-border hover:bg-muted/20 transition-colors text-left"
    >
      <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Start date</div>
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground/40">
        <PlusIcon size={14} />
        <span>Add</span>
      </div>
    </button>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface PrimaryPropertiesBarProps {
  task: TaskDetail
  collaborators?: PlotCollaborator[]
  onUpdate: (updates: Partial<TaskDetail>) => void
  assignedToId?: string
  onAssigneeChange?: (userId: string | null) => void
  startDate?: string
  onStartDateChange?: (date: string) => void
}

export function PrimaryPropertiesBar({ task, collaborators, onUpdate, assignedToId, onAssigneeChange, startDate, onStartDateChange }: PrimaryPropertiesBarProps) {
  const [showStartDate, setShowStartDate] = useState(!!startDate)

  const hasCollaborators = (collaborators?.filter(c => !c.is_pending) || []).length > 0

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
      <StatusBlock status={task.status} onSelect={status => onUpdate({ status })} />

      <PriorityBlock priority={task.priority} onSelect={priority => onUpdate({ priority })} />

      <DateBlock
        label="Due date"
        date={task.dueDate}
        placeholder="None"
        onSelect={dueDate => onUpdate({ dueDate })}
      />

      {(showStartDate || startDate) ? (
        <DateBlock
          label="Start date"
          date={startDate || ''}
          placeholder="None"
          onSelect={date => onStartDateChange?.(date)}
          onClear={() => { onStartDateChange?.(''); setShowStartDate(false) }}
        />
      ) : (
        <AddStartDateBlock onClick={() => setShowStartDate(true)} />
      )}

      {hasCollaborators && (
        <AssigneeBlock
          collaborators={collaborators}
          taskAssignee={assignedToId}
          onSelect={userId => onAssigneeChange?.(userId)}
        />
      )}
    </div>
  )
}
