// =============================================================================
// TOOL SELECTOR — Checklist of available agent tools with toggles
// =============================================================================

import { memo } from 'react'
import { Switch } from '@/components/ui/switch'
import type { AgentToolKey } from '@/types'
import {
  ListPlus, ArrowRightLeft, AlertTriangle, CalendarDays,
  MessageSquare, FileText, Search, BarChart3, UserPlus,
  Type, CheckSquare, Calendar, Layers, Brain, Bookmark, Bell,
  Share2, List, Flag,
} from 'lucide-react'

type ToolCategory = 'read' | 'write' | 'bulk' | 'memory' | 'output' | 'delegation'

interface ToolInfo {
  key: AgentToolKey
  name: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  category: ToolCategory
}

const CATEGORY_COLORS: Record<ToolCategory, string> = {
  read: 'text-blue-500',
  write: 'text-orange-500',
  bulk: 'text-purple-500',
  memory: 'text-emerald-500',
  output: 'text-rose-500',
  delegation: 'text-teal-500',
}

const CATEGORY_LABELS: Record<ToolCategory, string> = {
  read: 'Read',
  write: 'Write',
  bulk: 'Bulk',
  memory: 'Memory',
  output: 'Output',
  delegation: 'Delegation',
}

const AGENT_TOOLS: ToolInfo[] = [
  // Read tools
  { key: 'get_tasks', name: 'Get Tasks', description: 'List and filter tasks with status, assignee, dates', icon: Search, category: 'read' },
  { key: 'get_task_detail', name: 'Get Task Detail', description: 'Full task info: description, comments, checklist, artifacts', icon: FileText, category: 'read' },
  { key: 'get_plot_summary', name: 'Get Plot Summary', description: 'Completion stats, overdue count, upcoming deadlines', icon: BarChart3, category: 'read' },
  // Write tools
  { key: 'create_task', name: 'Create Task', description: 'Create new tasks in the plot', icon: ListPlus, category: 'write' },
  { key: 'update_task_status', name: 'Update Status', description: 'Change task status (todo, in progress, done, etc.)', icon: ArrowRightLeft, category: 'write' },
  { key: 'update_task_priority', name: 'Update Priority', description: 'Change task priority level', icon: AlertTriangle, category: 'write' },
  { key: 'update_due_date', name: 'Update Due Date', description: 'Set or change task due dates', icon: CalendarDays, category: 'write' },
  { key: 'post_comment', name: 'Post Comment', description: 'Add comments to tasks', icon: MessageSquare, category: 'write' },
  { key: 'update_description', name: 'Update Description', description: 'Edit task descriptions', icon: FileText, category: 'write' },
  { key: 'assign_task', name: 'Assign Task', description: 'Set task assignee from collaborator list', icon: UserPlus, category: 'write' },
  { key: 'update_task_title', name: 'Update Title', description: 'Rename a task', icon: Type, category: 'write' },
  { key: 'add_checklist_item', name: 'Add Checklist Item', description: 'Add item to task checklist', icon: CheckSquare, category: 'write' },
  { key: 'set_start_date', name: 'Set Start Date', description: 'Set task start date', icon: Calendar, category: 'write' },
  // Bulk tools
  { key: 'bulk_update_status', name: 'Bulk Update Status', description: 'Update multiple tasks status in one call', icon: Layers, category: 'bulk' },
  // Memory tools
  { key: 'recall_memory', name: 'Recall Memory', description: 'Search agent memory for previous observations', icon: Brain, category: 'memory' },
  { key: 'save_observation', name: 'Save Observation', description: 'Save a note for future runs', icon: Bookmark, category: 'memory' },
  // Output tools
  { key: 'send_notification', name: 'Send Notification', description: 'Send a notification to the agent owner', icon: Bell, category: 'output' },
  // Delegation tools
  { key: 'invoke_agent', name: 'Invoke Agent', description: 'Delegate a task to another agent', icon: Share2, category: 'delegation' },
  { key: 'list_available_agents', name: 'List Agents', description: 'Discover available agents for delegation', icon: List, category: 'delegation' },
  { key: 'report_result', name: 'Report Result', description: 'Return structured result to calling agent', icon: Flag, category: 'delegation' },
]

const CATEGORIES: ToolCategory[] = ['read', 'write', 'bulk', 'memory', 'output', 'delegation']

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
    <div className="space-y-4">
      {CATEGORIES.map((cat) => {
        const tools = AGENT_TOOLS.filter((t) => t.category === cat)
        if (tools.length === 0) return null
        return (
          <div key={cat} className="space-y-1">
            <span className={`text-[10px] font-medium uppercase ${CATEGORY_COLORS[cat]}`}>
              {CATEGORY_LABELS[cat]}
            </span>
            {tools.map((tool) => (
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
      })}
    </div>
  )
})

export { AGENT_TOOLS }
