// =============================================================================
// OUTLINE METRICS DASHBOARD
// 4-column responsive grid of key plan statistics
// Editable when callback props are provided (budget, dates)
// =============================================================================

import { useState } from 'react'
import { Progress } from '@/components/ui/progress'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'

// =============================================================================
// METRIC CARD
// =============================================================================

interface MetricCardProps {
  label: string
  value: string
  progress?: number
  accent?: string
  children?: React.ReactNode
}

function MetricCard({ label, value, progress, accent, children }: MetricCardProps) {
  return (
    <div className="border border-border rounded-xl p-4 bg-card">
      <span className="text-xs text-muted-foreground uppercase tracking-wide font-medium">
        {label}
      </span>
      <div className="mt-2 flex items-baseline gap-1">
        {children || (
          <span className={cn('text-2xl font-semibold', accent || 'text-foreground')}>
            {value}
          </span>
        )}
      </div>
      {progress != null && (
        <Progress value={progress} className="h-1.5 mt-3" />
      )}
    </div>
  )
}

// =============================================================================
// EDITABLE VALUE (shared trigger style for budget / duration popovers)
// =============================================================================

function EditableValue({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-2xl font-semibold text-foreground group-hover:text-primary transition-colors">
      {children}
    </span>
  )
}

// =============================================================================
// BUDGET EDITOR POPOVER
// =============================================================================

function BudgetEditor({
  totalBudget,
  currency,
  totalBudgetFormatted,
  onBudgetChange,
}: {
  totalBudget: number | null
  currency: string
  totalBudgetFormatted: string
  onBudgetChange: (budget: number) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')

  const handleOpen = (o: boolean) => {
    if (o) setDraft(String(totalBudget ?? ''))
    setOpen(o)
  }

  const save = () => {
    const num = parseFloat(draft)
    if (!isNaN(num) && num >= 0) {
      onBudgetChange(num)
    }
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={handleOpen}>
      <PopoverTrigger asChild>
        <button className="text-left cursor-pointer group">
          <EditableValue>
            {totalBudget != null ? totalBudgetFormatted : 'Set budget'}
          </EditableValue>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-48 p-3">
        <label className="text-xs text-muted-foreground mb-1.5 block">Budget ({currency})</label>
        <input
          type="number"
          min="0"
          step="100"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } }}
          className="w-full h-8 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          autoFocus
        />
        <button
          onClick={save}
          className="mt-2 w-full h-7 text-xs font-medium bg-primary text-primary-foreground rounded hover:bg-primary/90 transition-colors"
        >
          Save
        </button>
      </PopoverContent>
    </Popover>
  )
}

// =============================================================================
// DATE EDITOR POPOVER
// =============================================================================

function DateEditor({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  durationLabel,
}: {
  startDate: string | null
  endDate: string | null
  onStartDateChange: (date: string) => void
  onEndDateChange: (date: string) => void
  durationLabel: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-left cursor-pointer group">
          <EditableValue>{durationLabel || 'Set dates'}</EditableValue>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-3 space-y-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Start date</label>
          <input
            type="date"
            value={startDate ?? ''}
            onChange={(e) => onStartDateChange(e.target.value)}
            className="w-full h-8 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">End date</label>
          <input
            type="date"
            value={endDate ?? ''}
            onChange={(e) => onEndDateChange(e.target.value)}
            className="w-full h-8 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineMetricsProps {
  completionPct: number
  completedTasks: number
  totalTasks: number
  durationLabel: string
  totalHours: number
  riskCount: number
  totalBudgetFormatted: string
  animated?: boolean
  // Edit props (optional — absent means read-only)
  totalBudget?: number | null
  currency?: string
  startDate?: string | null
  endDate?: string | null
  onBudgetChange?: (budget: number) => void
  onStartDateChange?: (date: string) => void
  onEndDateChange?: (date: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineMetrics({
  completionPct,
  completedTasks,
  totalTasks,
  durationLabel,
  totalHours,
  riskCount,
  totalBudgetFormatted,
  animated = true,
  totalBudget,
  currency = 'USD',
  startDate,
  endDate,
  onBudgetChange,
  onStartDateChange,
  onEndDateChange,
}: OutlineMetricsProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  const riskAccent =
    riskCount === 0 ? 'text-green-600' :
    riskCount <= 2 ? 'text-yellow-600' :
    'text-destructive'

  const canEditDates = !!(onStartDateChange && onEndDateChange)

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-100',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="max-w-4xl mx-auto px-5 pb-10">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Completion — always read-only (derived) */}
          <MetricCard
            label="Completion"
            value={`${completionPct}%`}
            progress={completionPct}
          />

          {/* Duration — editable dates via popover, or plain label */}
          <MetricCard label="Duration" value={durationLabel}>
            {canEditDates && (
              <DateEditor
                startDate={startDate ?? null}
                endDate={endDate ?? null}
                onStartDateChange={onStartDateChange!}
                onEndDateChange={onEndDateChange!}
                durationLabel={durationLabel}
              />
            )}
          </MetricCard>

          {/* Budget — editable via popover when callback provided */}
          {onBudgetChange ? (
            <MetricCard label="Budget" value={totalBudgetFormatted}>
              <BudgetEditor
                totalBudget={totalBudget ?? null}
                currency={currency}
                totalBudgetFormatted={totalBudgetFormatted}
                onBudgetChange={onBudgetChange}
              />
            </MetricCard>
          ) : totalHours > 0 ? (
            <MetricCard label="Est. Hours" value={`${Math.round(totalHours)}`} />
          ) : totalBudgetFormatted ? (
            <MetricCard label="Budget" value={totalBudgetFormatted} />
          ) : (
            <MetricCard
              label="Tasks"
              value={`${completedTasks}/${totalTasks}`}
              progress={completionPct}
            />
          )}

          {/* Risks — always read-only (derived) */}
          <MetricCard
            label="Risks"
            value={riskCount === 0 ? 'None' : `${riskCount} found`}
            accent={riskAccent}
          />
        </div>
      </div>
    </div>
  )
}
