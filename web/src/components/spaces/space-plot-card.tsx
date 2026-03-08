import { useNavigate } from 'react-router-dom'
import { MoreHorizontal, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import type { SpacePlotInfo } from '@/types'

interface SpacePlotCardProps {
  plot: SpacePlotInfo
  onRemove?: () => void
}

export function SpacePlotCard({ plot, onRemove }: SpacePlotCardProps) {
  const navigate = useNavigate()
  const pct = plot.total_tasks > 0 ? Math.round((plot.completed_tasks / plot.total_tasks) * 100) : 0

  return (
    <div
      onClick={() => navigate(`/plots/${plot.key}`)}
      className="group p-4 rounded-lg border border-border bg-card hover:bg-card-hover hover:border-border-hover cursor-pointer transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2 min-w-0">
          {plot.icon ? (
            <span className="w-5 h-5 flex items-center justify-center text-lg shrink-0">{plot.icon}</span>
          ) : (
            <span className="w-5 h-5 flex items-center justify-center text-lg shrink-0 text-muted-foreground">{plot.name.charAt(0)}</span>
          )}
          <h3 className="font-medium truncate">{plot.name}</h3>
        </div>
        {onRemove && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                onClick={(e) => e.stopPropagation()}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity"
              >
                <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onSelect={onRemove}
                className="text-destructive"
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Remove from space
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {plot.description && (
        <p className="text-sm text-muted-foreground mb-4 line-clamp-2">
          {plot.description}
        </p>
      )}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <span>{plot.total_tasks} tasks</span>
        {plot.completed_tasks > 0 && (
          <span className="text-green-600">{pct}% done</span>
        )}
      </div>
      {plot.total_tasks > 0 && (
        <div className="h-1 bg-border rounded-full overflow-hidden mt-3">
          <div
            className={cn(
              'h-full rounded-full transition-all',
              pct === 100 ? 'bg-green-500' : 'bg-primary'
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
}
