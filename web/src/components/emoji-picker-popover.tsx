// =============================================================================
// EMOJI PICKER POPOVER
// Notion-style emoji icon picker. Lazy-loads the full picker on first open.
// =============================================================================

import { useState, lazy, Suspense } from 'react'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { SmilePlus, X } from 'lucide-react'
import { useThemeStore } from '@/stores/theme-store'
import { cn } from '@/lib/utils'

// Lazy-load the picker (~200kB) — only fetched when user opens the popover
const Picker = lazy(() => import('emoji-picker-react'))

// Re-export the enum so consumers don't need to import from emoji-picker-react
// eslint-disable-next-line react-refresh/only-export-components
export { EmojiStyle, Theme as EmojiTheme } from 'emoji-picker-react'

// =============================================================================
// PROPS
// =============================================================================

interface EmojiPickerPopoverProps {
  /** Current emoji value (unicode string) */
  value?: string | null
  /** Called when an emoji is selected */
  onChange: (emoji: string) => void
  /** Called to remove the current emoji */
  onRemove?: () => void
  /** Display size: 'lg' for hero (48px), 'sm' for inline (16px) */
  size?: 'sm' | 'lg'
  /** Read-only mode — just renders the emoji, no picker */
  readOnly?: boolean
}

// =============================================================================
// SIZE CONFIG
// =============================================================================

const SIZE_CLASSES = {
  lg: 'text-5xl leading-none',
  sm: 'text-base leading-none',
} as const

const ADD_BUTTON_CLASSES = {
  lg: 'w-12 h-12 text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted/50',
  sm: 'w-5 h-5 text-muted-foreground/40 hover:text-muted-foreground hover:bg-muted/50',
} as const

const ADD_ICON_SIZE = { lg: 24, sm: 14 } as const

// =============================================================================
// COMPONENT
// =============================================================================

export function EmojiPickerPopover({
  value,
  onChange,
  onRemove,
  size = 'lg',
  readOnly = false,
}: EmojiPickerPopoverProps) {
  const [open, setOpen] = useState(false)
  const { theme } = useThemeStore()

  // Map app theme to picker theme
  const pickerTheme = theme === 'dark' ? 'dark' : theme === 'light' ? 'light' : 'auto'

  // Read-only: just display the emoji
  if (readOnly) {
    return value ? (
      <span className={SIZE_CLASSES[size]}>{value}</span>
    ) : null
  }

  const handleSelect = (emojiData: { emoji: string }) => {
    onChange(emojiData.emoji)
    setOpen(false)
  }

  const handleRemove = () => {
    onRemove?.()
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {value ? (
          <button
            className={cn(
              SIZE_CLASSES[size],
              'cursor-pointer rounded-lg transition-all',
              size === 'lg'
                ? 'hover:bg-muted/50 p-1.5 -m-1.5'
                : 'hover:bg-muted/50 p-0.5 -m-0.5',
            )}
            title="Change icon"
          >
            {value}
          </button>
        ) : (
          <button
            className={cn(
              'flex items-center justify-center rounded-lg transition-all opacity-0 group-hover:opacity-100 focus:opacity-100',
              ADD_BUTTON_CLASSES[size],
            )}
            title="Add icon"
          >
            <SmilePlus size={ADD_ICON_SIZE[size]} />
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent
        className="w-[352px] p-0 overflow-hidden"
        align="start"
        sideOffset={8}
      >
        {/* Remove button */}
        {onRemove && value && (
          <div className="flex items-center justify-end px-3 pt-2">
            <button
              onClick={handleRemove}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
            >
              <X size={12} />
              Remove
            </button>
          </div>
        )}

        {/* Lazy-loaded emoji picker */}
        <Suspense
          fallback={
            <div className="h-[350px] flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          }
        >
          <Picker
            onEmojiClick={handleSelect}
            emojiStyle={"native" as never}
            theme={pickerTheme as never}
            searchPlaceholder="Search emoji..."
            previewConfig={{ showPreview: false }}
            height={350}
            width="100%"
            lazyLoadEmojis
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  )
}
