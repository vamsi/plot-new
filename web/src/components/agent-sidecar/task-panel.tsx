import { useState } from 'react'
import { cn } from '@/lib/utils'
import { ListIcon, ChevronDownIcon, ChevronUpIcon, CheckIcon } from '@/components/icons'
import type { AgentTask } from './types'

interface TaskPanelProps {
  tasks: AgentTask[]
  onToggleTask?: (taskId: string) => void
}

export function TaskPanel({ tasks, onToggleTask }: TaskPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false)
  const completedCount = tasks.filter(t => t.completed).length
  const totalCount = tasks.length

  if (totalCount === 0) return null

  return (
    <div className="border-t border-border">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-muted/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <ListIcon size={14} className="text-muted-foreground" />
          <span className="text-xs text-muted-foreground">
            {completedCount}/{totalCount} tasks
          </span>
        </div>
        {isExpanded ? (
          <ChevronDownIcon size={14} className="text-muted-foreground" />
        ) : (
          <ChevronUpIcon size={14} className="text-muted-foreground" />
        )}
      </button>

      <div className={cn(
        'overflow-hidden transition-all duration-200',
        isExpanded ? 'max-h-60' : 'max-h-0'
      )}>
        <div className="border-t border-border/50 px-4 py-2 space-y-0.5">
          {tasks.map((task, index) => (
            <div
              key={task.id}
              onClick={() => onToggleTask?.(task.id)}
              className="flex items-center gap-2.5 py-1.5 px-1 rounded hover:bg-muted/30 transition-colors cursor-pointer"
            >
              <div className={cn(
                'w-4 h-4 rounded-full border-[1.5px] flex items-center justify-center flex-shrink-0 transition-colors',
                task.completed
                  ? 'bg-primary/10 border-primary/50 text-primary'
                  : 'border-border hover:border-muted-foreground'
              )}>
                {task.completed && <CheckIcon size={8} />}
              </div>
              <span className={cn(
                'text-xs transition-colors',
                task.completed ? 'text-muted-foreground line-through' : 'text-foreground'
              )}>
                {index + 1}. {task.title}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
