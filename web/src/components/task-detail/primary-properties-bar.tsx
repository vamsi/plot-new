// =============================================================================
// PRIMARY PROPERTIES BAR
// Compact inline badges/chips for core task properties (Status, Priority,
// Phase, Due Date, Assignee). Always visible in a single row.
// =============================================================================

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { CheckIcon, CalendarIcon, UserIcon } from '@/components/icons'
import type { TaskDetail, PhaseConfig, PlotCollaborator } from '@/types'

// =============================================================================
// CONSTANTS
// =============================================================================

const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog', variant: 'secondary' as const },
  { value: 'in_progress', label: 'In Progress', variant: 'default' as const },
  { value: 'done', label: 'Done', variant: 'success' as const },
  { value: 'blocked', label: 'Blocked', variant: 'destructive' as const },
] as const

const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical', variant: 'destructive' as const },
  { value: 'high', label: 'High', variant: 'warning' as const },
  { value: 'medium', label: 'Medium', variant: 'default' as const },
  { value: 'low', label: 'Low', variant: 'secondary' as const },
] as const

// =============================================================================
// INLINE CHIPS
// =============================================================================

function StatusChip({ status, onSelect }: { status: string; onSelect: (v: string) => void }) {
  const opt = STATUS_OPTIONS.find(o => o.value === status) || STATUS_OPTIONS[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="focus:outline-hidden">
          <Badge variant={opt.variant} className="capitalize cursor-pointer hover:opacity-80 text-[11px] h-6">
            {opt.label}
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuLabel className="text-xs">Set status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {STATUS_OPTIONS.map(o => (
          <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)} className="flex items-center gap-2">
            <Badge variant={o.variant} className="capitalize">{o.label}</Badge>
            {status === o.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PriorityChip({ priority, onSelect }: { priority: string; onSelect: (v: string) => void }) {
  const opt = PRIORITY_OPTIONS.find(o => o.value === priority) || PRIORITY_OPTIONS[2]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="focus:outline-hidden">
          <Badge variant={opt.variant} className="capitalize cursor-pointer hover:opacity-80 text-[11px] h-6">
            {opt.label}
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuLabel className="text-xs">Set priority</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {PRIORITY_OPTIONS.map(o => (
          <DropdownMenuItem key={o.value} onClick={() => onSelect(o.value)} className="flex items-center gap-2">
            <Badge variant={o.variant} className="capitalize">{o.label}</Badge>
            {priority === o.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function PhaseChip({
  phaseId,
  phaseName,
  phaseColor,
  phases,
  onSelect,
}: {
  phaseId: string
  phaseName: string
  phaseColor: string
  phases: PhaseConfig[]
  onSelect: (id: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-1.5 text-xs text-foreground hover:text-primary transition-colors focus:outline-hidden h-6 px-2 rounded-md hover:bg-muted/50">
          <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: phaseColor }} />
          <span className="truncate max-w-[120px]">{phaseName}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Set phase</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {phases.map(phase => (
          <DropdownMenuItem key={phase.id} onClick={() => onSelect(phase.id)} className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: phase.color || '#6B7280' }} />
            <span className="flex-1">{phase.name}</span>
            {phaseId === phase.id && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function DueDateChip({ date, onSelect }: { date: string; onSelect: (v: string) => void }) {
  const [open, setOpen] = useState(false)

  const formattedDate = date
    ? new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : 'No date'

  const isOverdue = date && new Date(date) < new Date() && new Date(date).toDateString() !== new Date().toDateString()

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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className={`flex items-center gap-1.5 text-xs transition-colors focus:outline-hidden h-6 px-2 rounded-md hover:bg-muted/50 ${isOverdue ? 'text-destructive' : 'text-muted-foreground hover:text-foreground'}`}>
          <CalendarIcon size={12} />
          <span>{formattedDate}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-52 p-0">
        <div className="px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">Set due date</span>
        </div>
        <Separator />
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
      </PopoverContent>
    </Popover>
  )
}

function AssigneeChip({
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors focus:outline-hidden h-6 px-2 rounded-md hover:bg-muted/50">
          {assigned ? (
            <div className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-medium flex-shrink-0">
              {getInitial(assigned)}
            </div>
          ) : (
            <UserIcon size={12} />
          )}
          <span className="truncate max-w-[80px]">{assigned ? getDisplayName(assigned) : 'Unassigned'}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Assign to</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onSelect(null)} className="text-muted-foreground">
          Unassigned
        </DropdownMenuItem>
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
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface PrimaryPropertiesBarProps {
  task: TaskDetail
  phases: PhaseConfig[]
  collaborators?: PlotCollaborator[]
  onUpdate: (updates: Partial<TaskDetail>) => void
}

export function PrimaryPropertiesBar({ task, phases, collaborators, onUpdate }: PrimaryPropertiesBarProps) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap py-1.5">
      <StatusChip status={task.status} onSelect={status => onUpdate({ status })} />

      <PriorityChip priority={task.priority} onSelect={priority => onUpdate({ priority })} />

      {phases.length > 0 && (
        <>
          <Separator orientation="vertical" className="h-4 mx-0.5" />
          <PhaseChip
            phaseId={task.phase_id}
            phaseName={task.phaseName}
            phaseColor={task.phaseColor}
            phases={phases}
            onSelect={phase_id => {
              const phase = phases.find(p => p.id === phase_id)
              onUpdate({
                phase_id,
                phaseName: phase?.name || 'Unassigned',
                phaseColor: phase?.color || '#6B7280',
              })
            }}
          />
        </>
      )}

      <Separator orientation="vertical" className="h-4 mx-0.5" />
      <DueDateChip date={task.dueDate} onSelect={dueDate => onUpdate({ dueDate })} />

      <AssigneeChip
        collaborators={collaborators}
        onSelect={userId => onUpdate({ assignee: userId } as Partial<TaskDetail>)}
      />
    </div>
  )
}
