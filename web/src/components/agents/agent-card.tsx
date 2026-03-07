// =============================================================================
// AGENT CARD — Card display for agents grid
// =============================================================================

import { memo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import type { CustomAgent } from '@/types'

function formatRelativeTime(dateStr?: string): string {
  if (!dateStr) return 'Never'
  const diff = Date.now() - new Date(dateStr).getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

interface AgentCardProps {
  agent: CustomAgent
}

export const AgentCard = memo(function AgentCard({ agent }: AgentCardProps) {
  const navigate = useNavigate()

  return (
    <button
      onClick={() => navigate(`/agents/${agent.id}`)}
      className="flex flex-col gap-3 p-4 rounded-xl border border-border bg-card hover:border-border-hover hover:shadow-sm transition-all text-left w-full"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xl flex-shrink-0">{agent.icon || '\u{1f916}'}</span>
          <div className="min-w-0">
            <h3 className="text-sm font-medium truncate">{agent.name}</h3>
            <p className="text-xs text-muted-foreground truncate">
              {agent.plot_names.length > 0 ? agent.plot_names.join(', ') : 'All plots'}
            </p>
          </div>
        </div>
        <Badge variant={agent.is_enabled ? 'default' : 'secondary'} className="flex-shrink-0 text-[10px]">
          {agent.is_enabled ? 'Active' : 'Disabled'}
        </Badge>
      </div>

      {agent.description && (
        <p className="text-xs text-muted-foreground line-clamp-2">{agent.description}</p>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground mt-auto">
        <span>{agent.execution_count} run{agent.execution_count !== 1 ? 's' : ''}</span>
        <span>Last: {formatRelativeTime(agent.last_executed_at)}</span>
      </div>
    </button>
  )
})
