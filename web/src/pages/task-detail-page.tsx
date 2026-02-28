// =============================================================================
// TASK DETAIL PAGES
// 1. TaskDetailRedirect — redirects /plots/:plotId/tasks/:taskId → plot page
// 2. TaskFullPage — standalone /tasks/:taskId full-page detail
// =============================================================================

import { useState, useEffect, useCallback } from 'react'
import { Navigate, useParams, Link } from 'react-router-dom'
import { ChevronRight, Loader2 } from 'lucide-react'
import { AppLayout } from '@/components/app-layout'
import { TaskDetails } from '@/components/task-detail'
import { taskToTaskDetail } from '@/components/task-detail/inline-task-detail'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import type { Task, Artifact, Plot, PhaseConfig, PlotCollaborator, TaskDetail } from '@/types'

// =============================================================================
// REDIRECT (existing)
// =============================================================================

export function TaskDetailRedirect() {
  const { plotId, taskId } = useParams<{ plotId: string; taskId: string }>()

  return (
    <Navigate
      to={`/plots/${plotId}?task=${taskId}`}
      replace
    />
  )
}

// =============================================================================
// FULL PAGE (new)
// =============================================================================

export function TaskFullPage() {
  const { taskId } = useParams<{ taskId: string }>()

  const [task, setTask] = useState<Task | null>(null)
  const [plot, setPlot] = useState<Plot | null>(null)
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [collaborators, setCollaborators] = useState<PlotCollaborator[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refreshTask = useCallback(async () => {
    if (!taskId) return null
    const updated = await api.getTask(taskId)
    setTask(updated)
    return updated
  }, [taskId])

  useEffect(() => {
    if (!taskId) return
    setLoading(true)
    setError(null)

    api.getTask(taskId)
      .then((taskData) => {
        setTask(taskData)
        // Fetch plot, artifacts, collaborators in parallel
        return Promise.all([
          api.getPlot(taskData.plot_id),
          api.getArtifacts(taskId),
          api.getCollaborators(taskData.plot_id),
        ]).then(([plotData, artifactsData, collabData]) => {
          setPlot(plotData)
          setArtifacts(artifactsData)
          setCollaborators(collabData)
        })
      })
      .catch((e) => setError(e.message || 'Task not found'))
      .finally(() => setLoading(false))
  }, [taskId])

  const handleUpdate = useCallback(async (updates: Partial<TaskDetail>) => {
    if (!task || !taskId) return

    const apiUpdates: Record<string, unknown> = {}
    if ('title' in updates) apiUpdates.title = updates.title
    if ('description' in updates) apiUpdates.description = updates.description
    if ('status' in updates) apiUpdates.status = updates.status
    if ('priority' in updates) apiUpdates.priority = updates.priority
    if ('dueDate' in updates) apiUpdates.due_date = updates.dueDate || null
    if ('phase_id' in updates) apiUpdates.phase_id = updates.phase_id || null

    if (Object.keys(apiUpdates).length === 0) return

    // Optimistic update
    setTask(prev => prev ? { ...prev, ...apiUpdates as Partial<Task> } : prev)

    try {
      const updated = await api.updateTask(taskId, apiUpdates)
      setTask(updated)
    } catch {
      toast.error('Failed to update task')
      // Re-fetch to revert
      const fresh = await api.getTask(taskId).catch(() => null)
      if (fresh) setTask(fresh)
    }
  }, [task, taskId])

  const handlePropertyValueChange = useCallback(async (tid: string, propertyId: string, data: Record<string, unknown> | null) => {
    if (!tid) return
    try {
      if (data === null) {
        await api.clearPropertyValue(tid, propertyId)
      } else {
        await api.setPropertyValue(tid, propertyId, data)
      }
      // Re-fetch task to get updated properties
      const updated = await api.getTask(tid)
      setTask(updated)
    } catch {
      toast.error('Failed to update property')
    }
  }, [])

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      </AppLayout>
    )
  }

  if (error || !task) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-64 gap-2">
          <p className="text-sm text-destructive">{error || 'Task not found'}</p>
          <Link to="/tasks" className="text-sm text-primary hover:underline">
            Back to tasks
          </Link>
        </div>
      </AppLayout>
    )
  }

  const phases: PhaseConfig[] = plot?.phases ?? []
  const phaseConfig = phases.find(p => p.id === task.phase_id)
  const taskDetail = taskToTaskDetail(
    task,
    phaseConfig ? { name: phaseConfig.name, color: phaseConfig.color || '#6B7280' } : undefined,
  )

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-5 min-w-0 overflow-hidden">
          <Link to="/tasks" className="hover:text-foreground transition-colors flex-shrink-0">
            Tasks
          </Link>
          <ChevronRight className="w-3 h-3 flex-shrink-0" />
          <span className="text-foreground truncate max-w-[220px]">{task.title}</span>
        </nav>

        {/* Task details */}
        <TaskDetails
          task={taskDetail}
          taskId={task.id}
          artifacts={artifacts}
          phases={phases}
          onUpdate={handleUpdate}
          onArtifactGenerated={async () => {
            if (!taskId) return
            const updated = await api.getArtifacts(taskId)
            setArtifacts(updated)
          }}
          onDependencyChanged={async () => {
            try {
              await refreshTask()
            } catch {
              toast.error('Failed to refresh task dependencies')
            }
          }}
          propertyDefinitions={plot?.property_definitions}
          onPropertyValueChange={handlePropertyValueChange}
          plotId={task.plot_id}
          collaborators={collaborators}
          rawTask={task}
        />
      </div>
    </AppLayout>
  )
}
