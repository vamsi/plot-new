// =============================================================================
// AGENT FORM — Editor form (trigger, instructions, tools, data)
// =============================================================================

import { useState, useCallback, useMemo, useEffect, memo } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { ToolSelector } from './tool-selector'
import { useAgentStore } from '@/stores/agent-store'
import { Copy, RefreshCw, Play, Loader2 } from 'lucide-react'
import type { CustomAgent, AgentToolKey, UpdateAgentData } from '@/types'

interface AgentFormProps {
  agent: CustomAgent
}

export const AgentForm = memo(function AgentForm({ agent }: AgentFormProps) {
  const { updateAgent, regenerateWebhook, testAgent } = useAgentStore()

  // Local form state — sync when agent prop changes (e.g. after save)
  const [instructions, setInstructions] = useState(agent.instructions || '')
  const [enabledTools, setEnabledTools] = useState<AgentToolKey[]>(agent.enabled_tools || [])
  const [maxActions, setMaxActions] = useState(agent.max_actions_per_run ?? 20)
  const [maxRunsHour, setMaxRunsHour] = useState(agent.max_runs_per_hour ?? 30)
  const [maxTokens, setMaxTokens] = useState(agent.max_tokens_per_run ?? 50000)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setInstructions(agent.instructions || '')
    setEnabledTools(agent.enabled_tools || [])
    setMaxActions(agent.max_actions_per_run ?? 20)
    setMaxRunsHour(agent.max_runs_per_hour ?? 30)
    setMaxTokens(agent.max_tokens_per_run ?? 50000)
  }, [agent.id, agent.instructions, agent.enabled_tools, agent.max_actions_per_run, agent.max_runs_per_hour, agent.max_tokens_per_run])
  const [testing, setTesting] = useState(false)
  const [regenerating, setRegenerating] = useState(false)

  // Dirty check
  const isDirty = useMemo(() => {
    if (instructions !== (agent.instructions || '')) return true
    const orig = agent.enabled_tools || []
    if (enabledTools.length !== orig.length) return true
    if (!enabledTools.every((t) => orig.includes(t))) return true
    if (maxActions !== (agent.max_actions_per_run ?? 20)) return true
    if (maxRunsHour !== (agent.max_runs_per_hour ?? 30)) return true
    if (maxTokens !== (agent.max_tokens_per_run ?? 50000)) return true
    return false
  }, [instructions, enabledTools, maxActions, maxRunsHour, maxTokens, agent.instructions, agent.enabled_tools, agent.max_actions_per_run, agent.max_runs_per_hour, agent.max_tokens_per_run])

  const handleCopyWebhook = useCallback(() => {
    navigator.clipboard.writeText(agent.webhook_url)
    toast.success('Webhook URL copied')
  }, [agent.webhook_url])

  const handleRegenerate = useCallback(async () => {
    if (!confirm('This will invalidate the current webhook URL. Continue?')) return
    setRegenerating(true)
    const result = await regenerateWebhook(agent.id)
    setRegenerating(false)
    if (result) {
      toast.success('Webhook URL regenerated')
    } else {
      toast.error('Failed to regenerate webhook')
    }
  }, [agent.id, regenerateWebhook])

  const handleSave = useCallback(async () => {
    setSaving(true)
    const data: UpdateAgentData = {}
    if (instructions !== (agent.instructions || '')) data.instructions = instructions
    const orig = agent.enabled_tools || []
    if (enabledTools.length !== orig.length || !enabledTools.every((t) => orig.includes(t))) {
      data.enabled_tools = enabledTools
    }
    if (maxActions !== (agent.max_actions_per_run ?? 20)) data.max_actions_per_run = maxActions
    if (maxRunsHour !== (agent.max_runs_per_hour ?? 30)) data.max_runs_per_hour = maxRunsHour
    if (maxTokens !== (agent.max_tokens_per_run ?? 50000)) data.max_tokens_per_run = maxTokens
    const ok = await updateAgent(agent.id, data)
    setSaving(false)
    if (ok) {
      toast.success('Agent saved')
    } else {
      toast.error('Failed to save')
    }
  }, [agent.id, agent.instructions, agent.enabled_tools, agent.max_actions_per_run, agent.max_runs_per_hour, agent.max_tokens_per_run, instructions, enabledTools, maxActions, maxRunsHour, maxTokens, updateAgent])

  const handleTest = useCallback(async () => {
    setTesting(true)
    const run = await testAgent(agent.id, { event: 'test', timestamp: new Date().toISOString() })
    setTesting(false)
    if (run) {
      if (run.status === 'completed') {
        toast.success(`Test completed — ${run.actions_taken.length} action(s) taken`)
      } else {
        toast.error(`Test failed: ${run.error_message || 'Unknown error'}`)
      }
    } else {
      toast.error('Test failed')
    }
  }, [agent.id, testAgent])

  return (
    <div className="space-y-8">
      {/* Section 1: Trigger */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Webhook Trigger</h3>
        <p className="text-xs text-muted-foreground">
          Send a POST request to this URL to trigger your agent.
        </p>
        <div className="flex gap-2">
          <Input
            value={agent.webhook_url}
            readOnly
            className="font-mono text-xs flex-1"
            onClick={(e) => (e.target as HTMLInputElement).select()}
          />
          <Button variant="outline" size="icon" onClick={handleCopyWebhook} aria-label="Copy webhook URL">
            <Copy className="size-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={handleRegenerate}
            disabled={regenerating}
            aria-label="Regenerate webhook URL"
          >
            <RefreshCw className={`size-4 ${regenerating ? 'animate-spin' : ''}`} />
          </Button>
        </div>
      </section>

      <Separator />

      {/* Section 2: Instructions */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Instructions</h3>
        <p className="text-xs text-muted-foreground">
          Tell the agent how to interpret webhook payloads and what actions to take.
        </p>
        <textarea
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="e.g. When you receive a GitHub issue webhook, create a new task with the issue title and set priority based on the labels..."
          className="w-full min-h-[200px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="text-xs text-muted-foreground text-right">
          {instructions.length} characters
        </div>
      </section>

      <Separator />

      {/* Section 3: Tools */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Tools</h3>
        <p className="text-xs text-muted-foreground">
          Choose which tools the agent can use when processing webhook events.
        </p>
        <ToolSelector enabledTools={enabledTools} onChange={setEnabledTools} />
      </section>

      <Separator />

      {/* Section: Guardrails */}
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Guardrails</h3>
        <p className="text-xs text-muted-foreground">
          Set limits on agent actions, runs, and token usage.
        </p>
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Max actions per run</label>
            <Input
              type="number"
              min={1}
              max={100}
              value={maxActions}
              onChange={(e) => setMaxActions(Math.max(1, Math.min(100, Number(e.target.value) || 1)))}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Max runs per hour</label>
            <Input
              type="number"
              min={1}
              max={200}
              value={maxRunsHour}
              onChange={(e) => setMaxRunsHour(Math.max(1, Math.min(200, Number(e.target.value) || 1)))}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">Max tokens per run</label>
            <Input
              type="number"
              min={1000}
              max={200000}
              step={1000}
              value={maxTokens}
              onChange={(e) => setMaxTokens(Math.max(1000, Math.min(200000, Number(e.target.value) || 1000)))}
            />
          </div>
        </div>
      </section>

      <Separator />

      {/* Section 4: Data (Coming Soon) */}
      <section className="space-y-3 opacity-50">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold">Data Sources</h3>
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium">
            Coming Soon
          </span>
        </div>
        <div className="border border-dashed border-border rounded-lg p-6 text-center text-sm text-muted-foreground">
          Upload files and documents for your agent to reference.
        </div>
      </section>

      <Separator />

      {/* Actions */}
      <div className="flex items-center gap-3">
        <Button onClick={handleSave} disabled={!isDirty || saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
        <Button variant="outline" onClick={handleTest} disabled={testing}>
          {testing ? (
            <>
              <Loader2 className="size-4 mr-2 animate-spin" />
              Testing...
            </>
          ) : (
            <>
              <Play className="size-4 mr-2" />
              Test Agent
            </>
          )}
        </Button>
      </div>
    </div>
  )
})
