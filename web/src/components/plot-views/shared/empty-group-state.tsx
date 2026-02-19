// =============================================================================
// EMPTY GROUP STATE
// Consistent empty drop zone shown when a group has no tasks
// =============================================================================

import { cn } from '@/lib/utils'

interface EmptyGroupStateProps {
  label?: string
  isOver?: boolean
  /** Orientation hint: 'horizontal' for board columns, 'vertical' for list rows */
  variant?: 'column' | 'row'
}

export function EmptyGroupState({ label, isOver, variant = 'row' }: EmptyGroupStateProps) {
  return (
    <div className={cn(
      'flex items-center justify-center border-2 border-dashed rounded-lg text-xs text-muted-foreground transition-colors',
      variant === 'column' ? 'h-20' : 'h-12 mx-4 my-2',
      isOver ? 'border-primary bg-primary/5' : 'border-border/50'
    )}>
      {isOver ? 'Drop here' : label ? `No tasks in ${label}` : 'Drop here'}
    </div>
  )
}
