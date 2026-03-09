// =============================================================================
// CREW MEMBER PANEL — Slide-up detail/customize panel for a crew member
// =============================================================================

import { memo, useState, useCallback } from 'react'
import { useCrewStore } from '@/stores/crew-store'
import { Button } from '@/components/ui/button'
// No dedicated textarea component — use native element
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import { ToolSelector } from '@/components/agents/tool-selector'
import { RunList } from '@/components/agents/run-list'
import { X, Settings2, History, ChevronDown, ChevronUp, Play, Loader2 } from 'lucide-react'
import type { AgentToolKey } from '@/types'
import { toast } from 'sonner'

interface CrewMemberPanelProps {
  plotId: string
  role: string
  onClose: () => void
}

export const CrewMemberPanel = memo(function CrewMemberPanel({
  plotId,
  role,
  onClose,
}: CrewMemberPanelProps) {
  const { members, updateCrewMember, triggerCrewMember, triggerLoading } = useCrewStore()
  const member = members.find((m) => m.role === role)

  const [activeTab, setActiveTab] = useState<'activity' | 'customize'>('activity')
  const [editInstructions, setEditInstructions] = useState(member?.instructions || '')
  const [editTools, setEditTools] = useState<AgentToolKey[]>(member?.enabled_tools || [])
  const [showTools, setShowTools] = useState(false)
  const [saving, setSaving] = useState(false)

  const handleSave = useCallback(async () => {
    if (!member) return
    setSaving(true)
    const success = await updateCrewMember(plotId, role, {
      instructions: editInstructions,
      enabled_tools: editTools,
    })
    setSaving(false)
    if (success) {
      toast.success(`${member.name} updated`)
    } else {
      toast.error('Failed to update crew member')
    }
  }, [member, plotId, role, editInstructions, editTools, updateCrewMember])

  const handleToggleEnabled = useCallback(async () => {
    if (!member) return
    const success = await updateCrewMember(plotId, role, {
      is_enabled: !member.is_enabled,
    })
    if (success) {
      toast.success(`${member.name} ${member.is_enabled ? 'disabled' : 'enabled'}`)
    }
  }, [member, plotId, role, updateCrewMember])

  const handleRun = useCallback(async () => {
    if (!member) return
    const run = await triggerCrewMember(plotId, role)
    if (run) {
      if (run.status === 'completed') {
        toast.success(`${member.name} completed — ${run.actions_taken.length} action(s)`)
      } else {
        toast.error(`${member.name} failed: ${run.error_message || 'Unknown error'}`)
      }
    } else {
      toast.error(`Failed to trigger ${member.name}`)
    }
  }, [member, plotId, role, triggerCrewMember])

  if (!member) return null

  return (
    <div className="border-t border-border bg-background">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="text-lg">{member.icon}</span>
          <div>
            <div className="text-sm font-semibold">{member.name}</div>
            <div className="text-xs text-muted-foreground">{member.agent_description}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5"
            onClick={handleRun}
            disabled={!member.is_enabled || triggerLoading}
          >
            {triggerLoading ? (
              <Loader2 className="size-3 animate-spin" />
            ) : (
              <Play className="size-3" />
            )}
            Run
          </Button>
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-muted-foreground">
              {member.is_enabled ? 'Active' : 'Disabled'}
            </span>
            <Switch
              checked={member.is_enabled}
              onCheckedChange={handleToggleEnabled}
              className="scale-75"
            />
          </div>
          <Button variant="ghost" size="icon" className="size-7" onClick={onClose}>
            <X className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 px-4 pt-2">
        <button
          onClick={() => setActiveTab('activity')}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors ${
            activeTab === 'activity'
              ? 'bg-muted text-foreground font-medium'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <History className="size-3" />
          Activity
        </button>
        <button
          onClick={() => setActiveTab('customize')}
          className={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors ${
            activeTab === 'customize'
              ? 'bg-muted text-foreground font-medium'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Settings2 className="size-3" />
          Customize
        </button>
      </div>

      {/* Content */}
      <div className="px-4 py-3 max-h-64 overflow-y-auto">
        {activeTab === 'activity' && (
          <div>
            {member.recent_runs.length > 0 ? (
              <RunList runs={member.recent_runs} />
            ) : (
              <div className="text-center py-6 text-xs text-muted-foreground">
                No runs yet. Trigger the crew or wait for an event.
              </div>
            )}
          </div>
        )}

        {activeTab === 'customize' && (
          <div className="space-y-4">
            {/* Instructions */}
            <div>
              <label className="text-xs font-medium text-muted-foreground block mb-1">
                Instructions
              </label>
              <textarea
                value={editInstructions}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditInstructions(e.target.value)}
                rows={4}
                className="w-full text-xs rounded-md border border-input bg-background px-3 py-2 ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-none"
                placeholder="Custom instructions for this crew member..."
              />
            </div>

            {/* Tools */}
            <div>
              <button
                onClick={() => setShowTools(!showTools)}
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                {showTools ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                Tools ({editTools.length} enabled)
              </button>
              {showTools && (
                <div className="mt-2">
                  <ToolSelector enabledTools={editTools} onChange={setEditTools} />
                </div>
              )}
            </div>

            {/* Guardrails */}
            <div className="flex gap-4">
              <div>
                <span className="text-[10px] text-muted-foreground">Max actions</span>
                <Badge variant="outline" className="ml-1 text-[10px]">
                  {member.max_actions_per_run}
                </Badge>
              </div>
              <div>
                <span className="text-[10px] text-muted-foreground">Max tokens</span>
                <Badge variant="outline" className="ml-1 text-[10px]">
                  {(member.max_tokens_per_run / 1000).toFixed(0)}K
                </Badge>
              </div>
            </div>

            {/* Save */}
            <Button size="sm" onClick={handleSave} disabled={saving} className="w-full">
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
})
