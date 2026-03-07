// =============================================================================
// AGENT DETAIL PAGE — Agent editor + execution history
// =============================================================================

import { useEffect, useCallback, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { AgentForm, ExecutionList } from '@/components/agents'
import { EmojiPickerPopover } from '@/components/emoji-picker-popover'
import { useAgentStore } from '@/stores/agent-store'
import { ArrowLeft, Trash2, Loader2, ExternalLink } from 'lucide-react'

export function AgentDetailPage() {
  const { agentId } = useParams<{ agentId: string }>()
  const navigate = useNavigate()
  const {
    selectedAgent: agent,
    executions,
    executionsLoading,
    fetchAgent,
    fetchExecutions,
    updateAgent,
    deleteAgent,
    clearSelected,
  } = useAgentStore()
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (agentId) {
      fetchAgent(agentId)
      fetchExecutions(agentId)
    }
    return () => clearSelected()
  }, [agentId, fetchAgent, fetchExecutions, clearSelected])

  const handleIconChange = useCallback(async (emoji: string) => {
    if (!agentId) return
    await updateAgent(agentId, { icon: emoji })
  }, [agentId, updateAgent])

  const handleToggleEnabled = useCallback(async (checked: boolean) => {
    if (!agentId) return
    const ok = await updateAgent(agentId, { is_enabled: checked })
    if (ok) {
      toast.success(checked ? 'Agent enabled' : 'Agent disabled')
    }
  }, [agentId, updateAgent])

  const handleDelete = useCallback(async () => {
    if (!agentId) return
    if (!confirm('Delete this agent and all its run history?')) return
    setDeleting(true)
    const ok = await deleteAgent(agentId)
    setDeleting(false)
    if (ok) {
      toast.success('Agent deleted')
      navigate('/agents')
    } else {
      toast.error('Failed to delete agent')
    }
  }, [agentId, deleteAgent, navigate])

  const handleLoadMore = useCallback(() => {
    if (agentId) {
      fetchExecutions(agentId, { limit: 20, offset: executions.length })
    }
  }, [agentId, executions.length, fetchExecutions])

  if (!agent) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-48 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Back link */}
        <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 mb-4" onClick={() => navigate('/agents')}>
          <ArrowLeft className="size-4" />
          All Agents
        </Button>

        {/* Header */}
        <div className="flex items-start justify-between gap-4 mb-2">
          <div className="flex items-center gap-3 min-w-0 group">
            <EmojiPickerPopover
              value={agent.icon || '\u{1f916}'}
              onChange={handleIconChange}
              size="lg"
            />
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold truncate">{agent.name}</h1>
              {agent.plot_ids.length > 0 ? (
                <div className="flex items-center gap-2 flex-wrap">
                  {agent.plot_ids.map((pid, i) => (
                    <Link
                      key={pid}
                      to={`/plots/${pid}`}
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors inline-flex items-center gap-1"
                    >
                      {agent.plot_names[i] || 'Plot'}
                      <ExternalLink className="size-3" />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">All plots</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">{agent.is_enabled ? 'Active' : 'Disabled'}</span>
              <Switch checked={agent.is_enabled} onCheckedChange={handleToggleEnabled} />
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleDelete}
              disabled={deleting}
              className="text-muted-foreground hover:text-destructive"
              aria-label="Delete agent"
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </div>

        {agent.description && (
          <p className="text-muted-foreground mb-6">{agent.description}</p>
        )}

        <Separator className="mb-6" />

        {/* Agent form */}
        <AgentForm agent={agent} />

        <Separator className="my-6" />

        {/* Execution history */}
        <section className="space-y-4">
          <h2 className="text-sm font-semibold">Recent Runs</h2>
          <ExecutionList
            executions={executions}
            loading={executionsLoading}
            onLoadMore={handleLoadMore}
            hasMore={executions.length > 0 && executions.length % 20 === 0}
          />
        </section>
      </div>
    </AppLayout>
  )
}
