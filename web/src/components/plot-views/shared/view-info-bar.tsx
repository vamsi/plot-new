// =============================================================================
// VIEW INFO BAR — consistent top bar across all layout views
// Left: task count + progress bar + percentage.  Right: children slot.
// =============================================================================

import type { ReactNode } from 'react'

interface ViewInfoBarProps {
  taskCount: number
  doneCount: number
  children?: ReactNode
}

export function ViewInfoBar({ taskCount, doneCount, children }: ViewInfoBarProps) {
  const progress = taskCount > 0 ? Math.round((doneCount / taskCount) * 100) : 0

  return (
    <div className="view-infobar">
      <div className="flex items-center gap-3">
        <span className="text-xs text-muted-foreground tabular-nums">
          {taskCount} task{taskCount !== 1 ? 's' : ''}
        </span>
        <div className="flex items-center gap-1.5">
          <div className="w-16 h-1.5 rounded-full bg-border overflow-hidden">
            <div
              className="h-full rounded-full bg-status-done transition-all"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {progress}%
          </span>
        </div>
      </div>
      {children && <div className="flex items-center gap-1">{children}</div>}
    </div>
  )
}
