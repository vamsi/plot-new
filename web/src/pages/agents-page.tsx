// =============================================================================
// AGENTS PAGE — List all custom agents
// =============================================================================

import { useEffect, useState, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { AgentCard, CreateAgentDialog } from '@/components/agents'
import { useAgentStore } from '@/stores/agent-store'
import { Plus, Bot, Loader2 } from 'lucide-react'

export function AgentsPage() {
  const [searchParams] = useSearchParams()
  const defaultPlotId = searchParams.get('plot_id') || undefined
  const { agents, agentsLoading, fetchAgents } = useAgentStore()
  const [showCreate, setShowCreate] = useState(false)

  useEffect(() => {
    fetchAgents(defaultPlotId ? { plot_id: defaultPlotId } : undefined)
  }, [fetchAgents, defaultPlotId])

  const handleCreate = useCallback(() => setShowCreate(true), [])

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-start justify-between mb-6">
          <div>
            <h1 className="text-2xl font-semibold">Agents</h1>
            <p className="text-muted-foreground">Automate actions across your plots with webhook-triggered agents</p>
          </div>
          <Button size="sm" className="gap-1.5" onClick={handleCreate}>
            <Plus className="size-4" />
            New Agent
          </Button>
        </div>

        {/* Content */}
        {agentsLoading && agents.length === 0 ? (
          <div className="flex items-center justify-center h-48 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-muted-foreground gap-2">
            <Bot className="w-8 h-8" />
            <p className="text-sm">No agents yet</p>
            <p className="text-xs">Create an agent to automate tasks with webhook triggers</p>
            <Button size="sm" className="gap-1.5 mt-2" onClick={handleCreate}>
              <Plus className="size-4" />
              Create Agent
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {agents.map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        )}
      </div>

      <CreateAgentDialog
        open={showCreate}
        onOpenChange={setShowCreate}
        defaultPlotId={defaultPlotId}
      />
    </AppLayout>
  )
}
