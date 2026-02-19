// =============================================================================
// SELECT EDITOR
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
import type { PropertyDefinition } from '@/types'
import type { BaseEditorProps } from '../types'

interface SelectEditorProps extends BaseEditorProps {
  definition: PropertyDefinition
}

export function SelectEditor({ definition, value, onValueChange, variant }: SelectEditorProps) {
  const options = [...definition.options].sort((a, b) => a.order - b.order)
  const currentOption = value?.option
  const hasValue = !!currentOption

  const renderTrigger = () => {
    if (variant === 'compact' || variant === 'cell') {
      if (currentOption) {
        return (
          <button className="flex items-center gap-1.5 max-w-full">
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium text-foreground truncate"
              style={{ backgroundColor: currentOption.color ? `${currentOption.color}20` : 'color-mix(in srgb, var(--phase-default) 12%, transparent)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ backgroundColor: currentOption.color || 'var(--phase-default)' }} />
              {currentOption.label}
            </span>
          </button>
        )
      }
      return (
        <button className="text-xs text-muted-foreground/50 hover:text-muted-foreground transition-colors">
          —
        </button>
      )
    }

    // full variant
    if (currentOption) {
      return (
        <button className="flex items-center gap-1.5 hover:bg-muted/50 rounded px-1 -mx-1 transition-colors w-full py-0.5">
          <span className="color-dot" style={{ backgroundColor: currentOption.color || 'var(--phase-default)' }} />
          <span className="text-sm text-foreground truncate">{currentOption.label}</span>
        </button>
      )
    }
    return (
      <button className="text-sm text-muted-foreground hover:text-foreground transition-colors px-1 -mx-1">
        Empty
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
            onClick={() => onValueChange({ value_option_id: opt.id })}
            className="flex items-center gap-2"
          >
            <span className="color-dot" style={{ backgroundColor: opt.color || 'var(--phase-default)' }} />
            <span className="text-sm truncate">{opt.label}</span>
            {currentOption?.id === opt.id && <CheckIcon size={12} className="ml-auto text-primary flex-shrink-0" />}
          </DropdownMenuItem>
        ))}
        {hasValue && (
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
