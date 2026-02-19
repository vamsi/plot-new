import { cn } from '@/lib/utils'
import type { TaskChange } from '@/types'

interface TaskChangeChipProps {
  task: TaskChange
  type: 'added' | 'modified' | 'removed'
  onHover: (taskId: string | null) => void
  onClick: (taskId: string) => void
}

export function TaskChangeChip({ task, type, onHover, onClick }: TaskChangeChipProps) {
  const styles = {
    added: 'border-l-emerald-500/50 text-emerald-300/80 hover:text-emerald-300',
    modified: 'border-l-amber-500/50 text-amber-300/80 hover:text-amber-300',
    removed: 'border-l-red-500/50 text-red-400/60 line-through',
  }

  return (
    <button
      className={cn(
        'block w-full px-2.5 py-1 rounded-r-md text-[11px]',
        'border-l-2 hover:bg-muted/30',
        'transition-colors duration-150 cursor-pointer text-left truncate',
        styles[type]
      )}
      onMouseEnter={() => type !== 'removed' && onHover(task.id)}
      onMouseLeave={() => onHover(null)}
      onClick={() => type !== 'removed' && onClick(task.id)}
    >
      {task.title}
    </button>
  )
}
