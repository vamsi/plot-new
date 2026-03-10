import { useState, useEffect, useCallback } from 'react'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { Plus, ArrowLeft } from 'lucide-react'
import { useAutomationStore } from '@/stores/automation-store'
import { AutomationCard } from './automation-card'
import { CreateAutomationDialog } from './create-automation-dialog'
import { AutomationRunList } from './automation-run-list'
import { toast } from 'sonner'

interface AutomationsPanelProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
}

export function AutomationsPanel({ open, onOpenChange, plotId }: AutomationsPanelProps) {
  const {
    automations, loading, fetchAutomations,
    updateAutomation, deleteAutomation, testAutomation,
    runs, runsLoading, fetchRuns,
  } = useAutomationStore()

  const [showCreate, setShowCreate] = useState(false)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [viewRunsId, setViewRunsId] = useState<string | null>(null)

  useEffect(() => {
    if (open && plotId) {
      fetchAutomations(plotId)
    }
  }, [open, plotId, fetchAutomations])

  useEffect(() => {
    if (viewRunsId) {
      fetchRuns(viewRunsId)
    }
  }, [viewRunsId, fetchRuns])

  const handleToggle = useCallback(async (id: string, enabled: boolean) => {
    try {
      await updateAutomation(id, { is_enabled: enabled })
    } catch {
      toast.error('Failed to update automation')
    }
  }, [updateAutomation])

  const handleTest = useCallback(async (id: string) => {
    setTestingId(id)
    try {
      const run = await testAutomation(id)
      if (run.status === 'completed') {
        toast.success(`Automation completed — ${run.actions_taken?.length || 0} actions taken`)
      } else {
        toast.error(`Automation failed: ${run.error_message || 'Unknown error'}`)
      }
    } catch {
      toast.error('Failed to run automation')
    } finally {
      setTestingId(null)
    }
  }, [testAutomation])

  const handleDelete = useCallback(async (id: string) => {
    const target = automations.find(a => a.id === id)
    const name = target?.name || 'this automation'
    if (!window.confirm(`Delete "${name}"? This cannot be undone.`)) return
    try {
      await deleteAutomation(id)
      toast.success('Automation deleted')
    } catch {
      toast.error('Failed to delete automation')
    }
  }, [automations, deleteAutomation])

  const runsAutomation = viewRunsId ? automations.find(a => a.id === viewRunsId) : null

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full sm:max-w-md p-0 flex flex-col">
          <SheetHeader className="px-4 py-3 border-b border-border flex-shrink-0">
            <div className="flex items-center justify-between">
              <SheetTitle className="flex items-center gap-2">
                {viewRunsId && (
                  <button onClick={() => setViewRunsId(null)} className="p-1 hover:bg-accent rounded">
                    <ArrowLeft className="size-4" />
                  </button>
                )}
                {viewRunsId ? `${runsAutomation?.icon || ''} ${runsAutomation?.name || 'Runs'}` : 'Automations'}
              </SheetTitle>
              {!viewRunsId && (
                <Button variant="outline" size="sm" onClick={() => setShowCreate(true)} className="gap-1.5">
                  <Plus className="size-3.5" />
                  Add
                </Button>
              )}
            </div>
          </SheetHeader>

          <div className="flex-1 overflow-y-auto p-4">
            {viewRunsId ? (
              <AutomationRunList runs={runs} loading={runsLoading} />
            ) : loading ? (
              <div className="flex items-center justify-center py-12">
                <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
              </div>
            ) : automations.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-sm text-muted-foreground mb-3">
                  No automations yet. Add one to automate repetitive tasks.
                </p>
                <Button onClick={() => setShowCreate(true)} className="gap-1.5">
                  <Plus className="size-3.5" />
                  Add automation
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {automations.map((a) => (
                  <AutomationCard
                    key={a.id}
                    automation={a}
                    onToggle={handleToggle}
                    onTest={handleTest}
                    onDelete={handleDelete}
                    onViewRuns={setViewRunsId}
                    testing={testingId === a.id}
                  />
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <CreateAutomationDialog
        open={showCreate}
        onOpenChange={setShowCreate}
        plotId={plotId}
      />
    </>
  )
}
