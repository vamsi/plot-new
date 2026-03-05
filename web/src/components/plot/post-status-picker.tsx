// =============================================================================
// POST-STATUS PICKER
// Shared radio-style picker for choosing task status after artifact generation.
// Used by both GenerateArtifactsDialog (batch) and GenerationConfirmDialog (single).
// =============================================================================

import { cn } from '@/lib/utils'
import { ClipboardCheck, CheckCircle2, Circle, CircleDot } from 'lucide-react'

export type PostGenStatus = 'review' | 'done' | null

interface PostStatusPickerProps {
  value: PostGenStatus
  onChange: (value: PostGenStatus) => void
  /** Whether to show descriptions under each option */
  compact?: boolean
}

const OPTIONS: Array<{
  value: PostGenStatus
  label: string
  description: string
  icon: typeof ClipboardCheck | null
}> = [
  { value: 'review', label: 'Review', description: 'Mark tasks for review after artifacts are generated', icon: ClipboardCheck },
  { value: 'done', label: 'Done', description: 'Mark tasks as done after artifacts are generated', icon: CheckCircle2 },
  { value: null, label: 'No change', description: 'Keep current task status', icon: null },
]

export function PostStatusPicker({ value, onChange, compact }: PostStatusPickerProps) {
  return (
    <div className={cn('flex flex-col', compact ? 'gap-1.5' : 'gap-2')}>
      {OPTIONS.map((opt) => {
        const isSelected = value === opt.value
        return (
          <button
            key={opt.label}
            onClick={() => onChange(opt.value)}
            className={cn(
              'flex items-center text-left transition-colors rounded-lg border',
              compact ? 'gap-2.5 px-3 py-2' : 'gap-3 px-3 py-2.5',
              isSelected
                ? 'border-primary bg-primary/5 text-foreground'
                : 'border-border hover:border-border-hover hover:bg-muted/30 text-muted-foreground',
            )}
          >
            {isSelected ? (
              <CircleDot className={cn('flex-shrink-0 text-primary', compact ? 'w-3.5 h-3.5' : 'w-4 h-4')} />
            ) : (
              <Circle className={cn('flex-shrink-0', compact ? 'w-3.5 h-3.5' : 'w-4 h-4')} />
            )}
            {opt.icon && (
              <opt.icon className={cn('flex-shrink-0', compact ? 'w-3.5 h-3.5' : 'w-4 h-4')} />
            )}
            {compact ? (
              <span className="text-sm font-medium">{opt.label}</span>
            ) : (
              <div>
                <p className="text-sm font-medium">{opt.label}</p>
                <p className="text-xs text-muted-foreground">{opt.description}</p>
              </div>
            )}
          </button>
        )
      })}
    </div>
  )
}
