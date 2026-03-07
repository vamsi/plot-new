// =============================================================================
// TASK DETAIL PANEL — Resizable right-side panel for task details
// Appears when a task is clicked from any layout view (board, list, graph, etc.)
// =============================================================================

import { useCallback, useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { XIcon } from '@/components/icons'
import { TaskDetails } from './task-details'
import { taskToTaskDetail, buildChecklistUpdate } from './inline-task-detail'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { useCommentStore } from '@/stores/comment-store'
import { toast } from 'sonner'
import { Maximize2 } from 'lucide-react'
import { getStatusCSSColor } from '@/components/plot-views/shared/utils'
import type { Task, Artifact, TaskDetail, PropertyDefinition, PlotCollaborator } from '@/types'

interface TaskDetailPanelProps {
  taskId: string
  onClose: () => void
  onExpand: (taskId: string) => void
  onTaskClick: (taskId: string) => void
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void
  onResizeStart: () => void
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  plotId?: string
  collaborators?: PlotCollaborator[]
}

export function TaskDetailPanel({
  taskId,
  onClose,
  onExpand,
  onTaskClick,
  onTaskUpdate,
  onResizeStart,
  propertyDefinitions,
  onPropertyValueChange,
  plotId,
  collaborators,
}: TaskDetailPanelProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])

  // Get live task from store so optimistic updates flow through
  const storeTask = useActivePlotStore((s) => s.tasks.find(t => t.id === taskId))

  // Fetch artifacts when task changes — don't block rendering
  useEffect(() => {
    setArtifacts([]) // clear stale artifacts from previous task
    api.getArtifacts(taskId)
      .then(setArtifacts)
      .catch(() => setArtifacts([]))
  }, [taskId])

  // Close on Escape key — only if no modal/popover is open above us
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // If a dialog, popover, or dropdown is open (Radix portals use [data-radix-portal]),
      // let that layer handle Escape first.
      if (document.querySelector('[data-radix-portal]')) return
      onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const handleUpdate = useCallback(async (updates: Partial<TaskDetail>) => {
    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if ('checklist' in updates) {
      const currentTask = useActivePlotStore.getState().tasks.find(t => t.id === taskId)
      if (currentTask) {
        apiUpdates.ai_suggestions = buildChecklistUpdate(currentTask.ai_suggestions, updates.checklist || [])
      }
    }
    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic update
    useActivePlotStore.getState().updateTask(taskId, apiUpdates as Partial<Task>)
    onTaskUpdate?.(taskId, apiUpdates as Partial<Task>)

    try {
      const updated = await api.updateTask(taskId, apiUpdates)
      useActivePlotStore.getState().updateTask(taskId, updated)
      useCommentStore.getState().refreshTimeline()
    } catch {
      toast.error('Failed to update task')
      // Revert optimistic update by re-fetching
      if (plotId) {
        const tasks = await api.getTasks(plotId).catch(() => null)
        if (tasks) useActivePlotStore.getState().setTasks(tasks)
      }
    }
  }, [taskId, onTaskUpdate, plotId])

  const handleDependencyChanged = useCallback(async () => {
    try {
      const refreshed = await api.getTask(taskId)
      useActivePlotStore.getState().updateTask(taskId, refreshed)
      if (plotId) {
        const tasks = await api.getTasks(plotId)
        useActivePlotStore.getState().setTasks(tasks)
      }
    } catch {
      toast.error('Failed to refresh dependencies')
    }
  }, [taskId, plotId])

  const handleArtifactGenerated = useCallback(async () => {
    const refreshed = await api.getArtifacts(taskId)
    setArtifacts(refreshed)
  }, [taskId])

  if (!storeTask) return null

  const taskDetail = taskToTaskDetail(storeTask)

  return (
    <>
      {/* Resize handle — left edge */}
      <div
        onMouseDown={onResizeStart}
        className="absolute left-0 top-0 bottom-0 w-1 cursor-col-resize z-10 hover:bg-primary/40 active:bg-primary/40 transition-colors"
      />

      {/* Header */}
      <header className="h-12 px-4 flex items-center gap-2 border-b border-border flex-shrink-0">
        <div
          className="w-2 h-5 rounded-sm flex-shrink-0"
          style={{ backgroundColor: getStatusCSSColor(storeTask.status) }}
        />
        {storeTask.key && (
          <span className="text-xs font-mono text-muted-foreground">{storeTask.key}</span>
        )}
        <span className="text-sm font-medium text-foreground truncate flex-1">
          {storeTask.title}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => onExpand(taskId)}
          title="Open full detail"
        >
          <Maximize2 size={14} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={onClose}
          title="Close"
        >
          <XIcon size={14} />
        </Button>
      </header>

      {/* Task details content — rendered immediately, artifacts populate async */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <TaskDetails
          key={taskId}
          task={taskDetail}
          taskId={taskId}
          artifacts={artifacts}
          onUpdate={handleUpdate}
          onArtifactGenerated={handleArtifactGenerated}
          onDependencyChanged={handleDependencyChanged}
          onTaskClick={onTaskClick}
          propertyDefinitions={propertyDefinitions}
          onPropertyValueChange={onPropertyValueChange}
          plotId={plotId}
          collaborators={collaborators}
          rawTask={storeTask}
        />
      </div>
    </>
  )
}
