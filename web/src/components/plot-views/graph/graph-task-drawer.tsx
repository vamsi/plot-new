// =============================================================================
// GRAPH TASK DRAWER — Right-side slide-over panel showing task details
// Appears when a node is clicked in the graph view.
// Uses TaskDetails for rich content (description, artifacts, dependencies).
// =============================================================================

import { useCallback, useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { XIcon } from '@/components/icons'
import { TaskDetails } from '@/components/task-detail/task-details'
import { taskToTaskDetail } from '@/components/task-detail/inline-task-detail'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { toast } from 'sonner'
import { Maximize2, Loader2 } from 'lucide-react'
import { getStatusCSSColor } from '../shared/utils'
import type { Task, Artifact, TaskDetail, PropertyDefinition, PlotCollaborator } from '@/types'

interface GraphTaskDrawerProps {
  task: Task
  onClose: () => void
  onOpenFullDetail: (taskId: string) => void
  onTaskClick: (taskId: string) => void
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => void
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  plotId?: string
  collaborators?: PlotCollaborator[]
}

export function GraphTaskDrawer({
  task,
  onClose,
  onOpenFullDetail,
  onTaskClick,
  onTaskUpdate,
  propertyDefinitions,
  onPropertyValueChange,
  plotId,
  collaborators,
}: GraphTaskDrawerProps) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loadingArtifacts, setLoadingArtifacts] = useState(true)

  // Get live task from store so optimistic updates flow through
  const storeTask = useActivePlotStore((s) => s.tasks.find(t => t.id === task.id))
  const liveTask = storeTask ?? task

  // Fetch artifacts when task changes
  useEffect(() => {
    setLoadingArtifacts(true)
    api.getArtifacts(task.id)
      .then(setArtifacts)
      .catch(() => setArtifacts([]))
      .finally(() => setLoadingArtifacts(false))
  }, [task.id])

  const handleUpdate = useCallback(async (updates: Partial<TaskDetail>) => {
    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic update
    useActivePlotStore.getState().updateTask(task.id, apiUpdates as Partial<Task>)
    onTaskUpdate?.(task.id, apiUpdates as Partial<Task>)

    try {
      const updated = await api.updateTask(task.id, apiUpdates)
      useActivePlotStore.getState().updateTask(task.id, updated)
    } catch {
      toast.error('Failed to update task')
    }
  }, [task.id, onTaskUpdate])

  const handleDependencyChanged = useCallback(async () => {
    try {
      const refreshed = await api.getTask(task.id)
      useActivePlotStore.getState().updateTask(task.id, refreshed)
      // Also refresh the full tasks list to update dependency edges
      if (plotId) {
        const tasks = await api.getTasks(plotId)
        useActivePlotStore.getState().setTasks(tasks)
      }
    } catch {
      toast.error('Failed to refresh dependencies')
    }
  }, [task.id, plotId])

  const handleArtifactGenerated = useCallback(async () => {
    const refreshed = await api.getArtifacts(task.id)
    setArtifacts(refreshed)
  }, [task.id])

  const taskDetail = taskToTaskDetail(liveTask)

  return (
    <aside
      className="w-96 flex-shrink-0 border-l border-border bg-background flex flex-col overflow-hidden animate-in slide-in-from-right-4 duration-200"
    >
      {/* Drawer header */}
      <header className="h-12 px-4 flex items-center gap-2 border-b border-border flex-shrink-0">
        <div
          className="w-2 h-5 rounded-sm flex-shrink-0"
          style={{ backgroundColor: getStatusCSSColor(liveTask.status) }}
        />
        {liveTask.key && (
          <span className="text-xs font-mono text-muted-foreground">{liveTask.key}</span>
        )}
        <span className="text-sm font-medium text-foreground truncate flex-1">
          {liveTask.title}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => onOpenFullDetail(task.id)}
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

      {/* Task details content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {loadingArtifacts ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <TaskDetails
            task={taskDetail}
            taskId={task.id}
            artifacts={artifacts}
            onUpdate={handleUpdate}
            onArtifactGenerated={handleArtifactGenerated}
            onDependencyChanged={handleDependencyChanged}
            onTaskClick={onTaskClick}
            propertyDefinitions={propertyDefinitions}
            onPropertyValueChange={onPropertyValueChange}
            plotId={plotId}
            collaborators={collaborators}
            rawTask={liveTask}
          />
        )}
      </div>
    </aside>
  )
}
