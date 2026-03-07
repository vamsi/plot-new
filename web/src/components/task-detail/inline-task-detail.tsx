// =============================================================================
// INLINE TASK DETAIL COMPONENT
// Task detail view rendered inline within the PlotPage (no separate page)
// =============================================================================

import { useCallback, useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon } from '@/components/icons'
import { TaskDetails } from './task-details'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { useCommentStore } from '@/stores/comment-store'
import { Loader2, Trash2 } from 'lucide-react'
import type { Task, Artifact, TaskDetail, DependencyInfo } from '@/types'

// =============================================================================
// HELPERS
// =============================================================================

function taskToTaskDetail(task: Task): TaskDetail {
  const suggestions = (task.ai_suggestions || {}) as Record<string, unknown>
  const aiChecklist = (suggestions.checklist as Array<{ title: string; checked: boolean }>) || []
  const acceptanceCriteria = (suggestions.acceptance_criteria as string[]) || []
  const artifactHints = (suggestions.artifact_hints as Array<{ type: string; title: string }>) || []

  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: task.due_date || '',
    description: task.description || '',
    labels: [],
    checklist: aiChecklist.map((item, i) => ({ id: `ai-${i}`, text: item.title, checked: item.checked })),
    dependsOn: (task.blocked_by || []).map((d: DependencyInfo) => ({
      id: d.task_id, title: d.title, done: d.status === 'done'
    })),
    blocking: (task.blocking || []).map((d: DependencyInfo) => ({
      id: d.task_id, title: d.title, done: d.status === 'done'
    })),
    acceptanceCriteria: acceptanceCriteria.length > 0 ? acceptanceCriteria : undefined,
    artifactHints: artifactHints.length > 0 ? artifactHints : undefined,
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
  onArtifactCreated?: () => void
  onTaskClick?: (taskId: string) => void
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
  onTaskClick,
  propertyDefinitions,
  onPropertyValueChange,
  plotId,
  collaborators,
}: InlineTaskDetailProps) {
  const [task, setTask] = useState<Task | null>(null)
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // Subscribe to store task so optimistic property updates flow through
  const storeTask = useActivePlotStore((s) => s.tasks.find(t => t.id === taskId))

  const refreshTask = useCallback(async () => {
    const taskData = await api.getTask(taskId)
    setTask(taskData)
    useActivePlotStore.getState().updateTask(taskId, taskData)
  }, [taskId])

  const refreshArtifacts = useCallback(async () => {
    const artifactsData = await api.getArtifacts(taskId)
    setArtifacts(artifactsData)
  }, [taskId])

  // Fetch task data
  useEffect(() => {
    if (!taskId) return

    const fetchData = async () => {
      setLoading(true)
      setError(null)

      try {
        await Promise.all([refreshTask(), refreshArtifacts()])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load task')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [taskId, refreshKey, refreshTask, refreshArtifacts])

  const handleUpdate = async (updates: Partial<TaskDetail>) => {
    if (!task) return

    // Map TaskDetail fields → API update fields
    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if ('checklist' in updates) {
      apiUpdates.ai_suggestions = buildChecklistUpdate(task.ai_suggestions, updates.checklist || [])
    }
    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic local update
    setTask(prev => prev ? { ...prev, ...apiUpdates as Partial<Task> } : prev)
    useActivePlotStore.getState().updateTask(taskId, apiUpdates as Partial<Task>)

    try {
      const updatedTask = await api.updateTask(taskId, apiUpdates)
      setTask(updatedTask)
      useActivePlotStore.getState().updateTask(taskId, updatedTask)
      useCommentStore.getState().refreshTimeline()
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

  const taskDetail = taskToTaskDetail(task)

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
        {task.key && <span className="text-muted-foreground text-xs font-mono">{task.key}</span>}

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
          artifacts={artifacts}
          onUpdate={handleUpdate}
          onArtifactGenerated={refreshArtifacts}
          onDependencyChanged={async () => {
            try {
              await refreshTask()
            } catch {
              toast.error('Failed to refresh task dependencies')
            }
          }}
          onTaskClick={onTaskClick}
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

/**
 * Build `ai_suggestions` update payload from task-detail checklist edits.
 * Shared by InlineTaskDetail, TaskDetailPanel, and TaskFullPage.
 */
function buildChecklistUpdate(
  currentSuggestions: Record<string, unknown> | null | undefined,
  checklist: Array<{ text: string; checked: boolean }>,
): Record<string, unknown> {
  return {
    ...(currentSuggestions || {}) as Record<string, unknown>,
    checklist: checklist.map(item => ({ title: item.text, checked: item.checked })),
  }
}

// Export helpers for external use
export { taskToTaskDetail, buildChecklistUpdate }
