// =============================================================================
// DATE EDITOR
// =============================================================================

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { BaseEditorProps } from '../types'
import { getDatePresets } from '../constants'
import { formatShortDate, toISODateString } from '../utils'

export function DateEditor({ value, onValueChange, variant }: BaseEditorProps) {
  const dateStr = value?.date || (typeof value?.value === 'string' ? value.value : '')
  const formattedDate = dateStr ? formatShortDate(dateStr) : null
  const presets = getDatePresets()

  const renderTrigger = () => {
    if (variant === 'compact' || variant === 'cell') {
      return (
        <button className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors">
          <span className={cn('text-xs', !formattedDate && 'text-muted-foreground/50')}>
            {formattedDate || '—'}
          </span>
        </button>
      )
    }
    return (
      <button className="text-sm hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full text-left">
        {formattedDate || <span className="text-muted-foreground">Empty</span>}
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Set date</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onValueChange({ value_date: toISODateString(presets.today) })}>
          Today
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onValueChange({ value_date: toISODateString(presets.tomorrow) })}>
          Tomorrow
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onValueChange({ value_date: toISODateString(presets.nextWeek) })}>
          Next week
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onValueChange({ value_date: toISODateString(presets.nextMonth) })}>
          Next month
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5">
          <input
            type="date"
            value={dateStr || ''}
            onChange={e => {
              if (e.target.value) {
                onValueChange({ value_date: e.target.value })
              }
            }}
            onClick={e => e.stopPropagation()}
            className="w-full text-xs bg-transparent border border-border rounded px-2 py-1 outline-none focus:border-primary"
          />
        </div>
        {dateStr && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => onValueChange(null)}
              className="text-muted-foreground"
            >
              Clear
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
