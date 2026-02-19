// =============================================================================
// INLINE TASK DETAIL COMPONENT
// Task detail view rendered inline within the PlotPage (no separate page)
// =============================================================================

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon } from '@/components/icons'
import { TaskDetails } from './task-details'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { Loader2, Trash2 } from 'lucide-react'
import type { Task, Attachment, TaskDetail, PhaseConfig } from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

function taskToTaskDetail(task: Task, phaseConfig?: { name: string; color: string }): TaskDetail {
  const suggestions = (task.ai_suggestions || {}) as Record<string, unknown>
  const aiChecklist = (suggestions.checklist as Array<{ title: string; checked: boolean }>) || []
  const estimateHours = suggestions.estimate_hours as number | undefined
  const acceptanceCriteria = (suggestions.acceptance_criteria as string[]) || []
  const attachmentHints = (suggestions.attachment_hints as Array<{ type: string; title: string }>) || []
  const role = suggestions.role as string | undefined

  return {
    id: task.id,
    title: task.title,
    phase_id: task.phase_id || '',
    phaseName: phaseConfig?.name || 'Unassigned',
    phaseColor: phaseConfig?.color || '#6B7280',
    status: task.status,
    priority: task.priority,
    budget: task.budget || 0,
    dueDate: task.due_date || '',
    estimatedTime: estimateHours ? `${estimateHours}h` : '',
    description: task.description || '',
    labels: task.tags.map((tag, i) => ({ id: `tag-${i}`, name: tag, color: '#6B7280' })),
    checklist: aiChecklist.map((item, i) => ({ id: `ai-${i}`, text: item.title, checked: item.checked })),
    dependsOn: [],
    blocking: [],
    acceptanceCriteria: acceptanceCriteria.length > 0 ? acceptanceCriteria : undefined,
    attachmentHints: attachmentHints.length > 0 ? attachmentHints : undefined,
    role: role || undefined,
  }
}

// =============================================================================
// PROPS
// =============================================================================

interface InlineTaskDetailProps {
  taskId: string
  refreshKey?: number
  onBack: () => void
  onTaskUpdated?: () => void
  onAttachmentCreated?: () => void
  propertyDefinitions?: import('@/types').PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  plotId?: string
  collaborators?: import('@/types').PlotCollaborator[]
}

// =============================================================================
// COMPONENT
// =============================================================================

export function InlineTaskDetail({
  taskId,
  refreshKey,
  onBack,
  propertyDefinitions,
  onPropertyValueChange,
  plotId,
  collaborators,
}: InlineTaskDetailProps) {
  const [task, setTask] = useState<Task | null>(null)
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const currentPlot = useActivePlotStore((s) => s.currentPlot)
  const phases: PhaseConfig[] = currentPlot?.phases ?? []

  // Subscribe to store task so optimistic property updates flow through
  const storeTask = useActivePlotStore((s) => s.tasks.find(t => t.id === taskId))

  // Fetch task data
  useEffect(() => {
    if (!taskId) return

    const fetchData = async () => {
      setLoading(true)
      setError(null)

      try {
        const [taskData, attachmentsData] = await Promise.all([
          api.getTask(taskId),
          api.getAttachments(taskId),
        ])

        setTask(taskData)
        setAttachments(attachmentsData)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load task')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [taskId, refreshKey])

  const handleUpdate = async (updates: Partial<TaskDetail>) => {
    if (!task) return

    // Map TaskDetail fields → API update fields
    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if ('phase_id' in updates) apiUpdates.phase_id = updates.phase_id || null

    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic local update
    setTask(prev => prev ? { ...prev, ...apiUpdates as Partial<Task> } : prev)
    useActivePlotStore.getState().updateTask(taskId, apiUpdates as Partial<Task>)

    try {
      await api.updateTask(taskId, apiUpdates)
    } catch {
      toast.error('Failed to update task')
      setTask(task)
    }
  }

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this task?')) return
    try {
      await api.deleteTask(taskId)
      useActivePlotStore.getState().removeTask(taskId)
      onBack()
    } catch {
      toast.error('Failed to delete task')
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !task) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-foreground mb-2">{error || 'Task not found'}</h2>
          <button onClick={onBack} className="text-primary hover:underline text-sm">
            Go back
          </button>
        </div>
      </div>
    )
  }

  const phaseConfig = phases.find(p => p.id === task.phase_id)
  const taskDetail = taskToTaskDetail(
    task,
    phaseConfig ? { name: phaseConfig.name, color: phaseConfig.color || '#6B7280' } : undefined,
  )

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {/* Slim header */}
      <header className="h-12 px-4 flex items-center gap-3 border-b border-border flex-shrink-0">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
        >
          <ChevronLeftIcon size={16} />
          <span className="text-sm">Back</span>
        </button>
        <div className="w-px h-5 bg-border" />
        <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: taskDetail.phaseColor }} />
        <span className="text-sm text-foreground font-medium truncate flex-1">{task.title}</span>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleDelete}
            className="hover:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </header>

      {/* Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <TaskDetails
          task={taskDetail}
          taskId={taskId}
          attachments={attachments}
          phases={phases}
          onUpdate={handleUpdate}
          onAttachmentGenerated={async () => {
            const updated = await api.getAttachments(taskId)
            setAttachments(updated)
          }}
          propertyDefinitions={propertyDefinitions}
          onPropertyValueChange={onPropertyValueChange}
          plotId={plotId}
          collaborators={collaborators}
          rawTask={storeTask ?? task}
        />
      </div>
    </div>
  )
}

// Export helpers for external use
export { taskToTaskDetail }
