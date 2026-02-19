// =============================================================================
// MULTI-SELECT EDITOR
// =============================================================================

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { CheckIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { PropertyDefinition } from '@/types'
import type { BaseEditorProps } from '../types'

interface MultiSelectEditorProps extends BaseEditorProps {
  definition: PropertyDefinition
  onMultiSelectChange?: (optionIds: string[]) => void
}

export function MultiSelectEditor({
  definition,
  value,
  onValueChange,
  variant,
  onMultiSelectChange,
}: MultiSelectEditorProps) {
  const options = [...definition.options].sort((a, b) => a.order - b.order)

  // Read from options array (junction table) or fall back to comma-separated text
  const selectedIds = value?.options
    ? value.options.map(o => o.id)
    : value?.text ? value.text.split(',').filter(Boolean) : []

  const toggleOption = (optId: string) => {
    const newIds = selectedIds.includes(optId)
      ? selectedIds.filter(id => id !== optId)
      : [...selectedIds, optId]
    if (onMultiSelectChange) {
      onMultiSelectChange(newIds)
    } else if (newIds.length === 0) {
      onValueChange(null)
    } else {
      onValueChange({ value_text: newIds.join(',') })
    }
  }

  const handleClear = () => {
    if (onMultiSelectChange) {
      onMultiSelectChange([])
    } else {
      onValueChange(null)
    }
  }

  const selectedOptions = options.filter(o => selectedIds.includes(o.id))

  const renderTrigger = () => {
    if (selectedOptions.length === 0) {
      return (
        <button className={cn(
          variant === 'full' ? 'text-sm text-muted-foreground px-1 -mx-1' : 'text-xs text-muted-foreground/50'
        )}>
          {variant === 'full' ? 'Empty' : '—'}
        </button>
      )
    }
    return (
      <button className="flex items-center gap-1 flex-wrap max-w-full">
        {selectedOptions.slice(0, variant === 'cell' ? 2 : 3).map(opt => (
          <span
            key={opt.id}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-foreground"
            style={{ backgroundColor: opt.color ? `${opt.color}20` : 'color-mix(in srgb, var(--phase-default) 12%, transparent)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: opt.color || 'var(--phase-default)' }} />
            {opt.label}
          </span>
        ))}
        {selectedOptions.length > (variant === 'cell' ? 2 : 3) && (
          <span className="text-[10px] text-muted-foreground">+{selectedOptions.length - (variant === 'cell' ? 2 : 3)}</span>
        )}
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{renderTrigger()}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">{definition.name}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map(opt => (
          <DropdownMenuItem
            key={opt.id}
            onClick={e => { e.preventDefault(); toggleOption(opt.id) }}
            onSelect={e => e.preventDefault()}
            className="flex items-center gap-2"
          >
            <div className={cn(
              'w-3.5 h-3.5 rounded border flex items-center justify-center flex-shrink-0',
              selectedIds.includes(opt.id) ? 'bg-primary border-primary' : 'border-muted-foreground/40'
            )}>
              {selectedIds.includes(opt.id) && <CheckIcon size={8} className="text-primary-foreground" />}
            </div>
            <span className="color-dot" style={{ backgroundColor: opt.color || 'var(--phase-default)' }} />
            <span className="text-sm truncate">{opt.label}</span>
          </DropdownMenuItem>
        ))}
        {selectedIds.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={handleClear}
              className="text-muted-foreground"
            >
              Clear all
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
