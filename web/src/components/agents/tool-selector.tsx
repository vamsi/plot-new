// =============================================================================
// TOOL SELECTOR — Checklist of available agent tools with toggles
// =============================================================================

import { memo } from 'react'
import { Switch } from '@/components/ui/switch'
import type { AgentToolKey } from '@/types'
import { ListPlus, ArrowRightLeft, AlertTriangle, CalendarDays, MessageSquare, FileText } from 'lucide-react'

interface ToolInfo {
  key: AgentToolKey
  name: string
  description: string
  icon: React.ComponentType<{ className?: string }>
}

const AGENT_TOOLS: ToolInfo[] = [
  { key: 'create_task', name: 'Create Task', description: 'Create new tasks in the plot', icon: ListPlus },
  { key: 'update_task_status', name: 'Update Status', description: 'Change task status (todo, in progress, done, etc.)', icon: ArrowRightLeft },
  { key: 'update_task_priority', name: 'Update Priority', description: 'Change task priority level', icon: AlertTriangle },
  { key: 'update_due_date', name: 'Update Due Date', description: 'Set or change task due dates', icon: CalendarDays },
  { key: 'post_comment', name: 'Post Comment', description: 'Add comments to tasks', icon: MessageSquare },
  { key: 'update_description', name: 'Update Description', description: 'Edit task descriptions', icon: FileText },
]

interface ToolSelectorProps {
  enabledTools: AgentToolKey[]
  onChange: (tools: AgentToolKey[]) => void
}

export const ToolSelector = memo(function ToolSelector({ enabledTools, onChange }: ToolSelectorProps) {
  const toggle = (key: AgentToolKey) => {
    if (enabledTools.includes(key)) {
      onChange(enabledTools.filter((t) => t !== key))
    } else {
      onChange([...enabledTools, key])
    }
  }

  return (
    <div className="space-y-1">
      {AGENT_TOOLS.map((tool) => (
        <label
          key={tool.key}
          className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 cursor-pointer transition-colors"
        >
          <tool.icon className="size-4 text-muted-foreground flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium">{tool.name}</div>
            <div className="text-xs text-muted-foreground">{tool.description}</div>
          </div>
          <Switch
            checked={enabledTools.includes(tool.key)}
            onCheckedChange={() => toggle(tool.key)}
          />
        </label>
      ))}
    </div>
  )
})

export { AGENT_TOOLS }
