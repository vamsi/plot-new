// =============================================================================
// OUTLINE VIEW — Plot hero + task table
// =============================================================================

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { ArtifactEditorModal } from '@/components/artifacts'
import { EmojiPickerPopover } from '@/components/emoji-picker-popover'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { groupTasks } from '@/components/plot-views/shared'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import {
  StatusIcon,
  relativeTime,
  ArtifactPreview,
} from './outline-shared'
import { ARTIFACT_TYPE_CONFIG, getArtifactTypeConfig } from '@/components/artifacts/artifact-type-config'
import { TaskBrief } from './task-brief'
import { TaskSwipeDialog } from './task-swipe-dialog'
import type { Plot, Task, Artifact } from '@/types'

// =============================================================================
// TASK ARTIFACTS MODAL
// =============================================================================

function TaskArtifactsModal({
  open,
  onOpenChange,
  taskTitle,
  artifacts,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskTitle: string
  artifacts: Artifact[]
}) {
  const [openArtifact, setOpenArtifact] = useState<Artifact | null>(null)

  return (
    <>
      {/* Hide (don't unmount) the gallery while the editor is open to preserve scroll position */}
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className={cn('sm:max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0', openArtifact && 'hidden')}>
          <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3">
            <DialogTitle className="text-base font-semibold truncate">{taskTitle}</DialogTitle>
            <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
              {artifacts.length} artifact{artifacts.length !== 1 ? 's' : ''}
            </span>
          </div>

          <ScrollArea className="flex-1 px-5 pb-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {artifacts.map((artifact) => {
                const typeKey = artifact.artifact_type_key ?? artifact.artifact_type
                const config = ARTIFACT_TYPE_CONFIG[typeKey] || ARTIFACT_TYPE_CONFIG.custom
                const preview = artifact.preview_content || artifact.content || {}

                return (
                  <button
                    key={artifact.id}
                    onClick={() => setOpenArtifact(artifact)}
                    className="text-left p-4 rounded-lg border border-border bg-background hover:border-foreground/20 hover:shadow-sm transition-all group"
                  >
                    <div className="flex items-start gap-3 mb-1">
                      <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0', config.bg)}>
                        {config.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <h4 className="text-sm font-medium text-foreground truncate group-hover:text-foreground/90">
                          {artifact.title}
                        </h4>
                        <span className="text-[11px] text-muted-foreground">
                          {artifact.type_label || artifact.artifact_type}
                        </span>
                      </div>
                    </div>
                    <ArtifactPreview type={typeKey} content={preview} />
                  </button>
                )
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {openArtifact && (
        <ArtifactEditorModal
          artifact={openArtifact}
          open={!!openArtifact}
          onClose={() => setOpenArtifact(null)}
        />
      )}
    </>
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineViewProps {
  plotId: string
  plot: Plot
  tasks: Task[]
  artifacts?: Artifact[]
  onTaskClick?: (taskId: string) => void
  onArtifactsChanged?: () => void
  onTaskUpdate?: (taskId: string, updates: Partial<Task>) => Promise<void>
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineView({
  plotId,
  plot,
  tasks,
  artifacts,
  onTaskClick,
  onArtifactsChanged,
  onTaskUpdate,
}: OutlineViewProps) {
  const [artifactModal, setArtifactModal] = useState<{ taskTitle: string; artifacts: Artifact[] } | null>(null)
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null)
  const [briefArtifact, setBriefArtifact] = useState<Artifact | null>(null)
  const [showSwipe, setShowSwipe] = useState(false)

  const hasReviewableTasks = useMemo(
    () => tasks.some((t) => t.status !== 'done' && t.status !== 'cancelled'),
    [tasks],
  )
  const { setCurrentPlot } = useActivePlotStore()

  // Quiet save — optimistic update, no isLoading toggle (avoids full-page spinner flash)
  const savePlotField = useCallback(async (data: Partial<Pick<Plot, 'name' | 'description' | 'icon'>>) => {
    setCurrentPlot({ ...plot, ...data } as Plot)
    try {
      const updated = await api.updatePlot(plotId, data)
      setCurrentPlot(updated)
      const lib = usePlotLibraryStore.getState()
      usePlotLibraryStore.setState({
        plots: lib.plots.map((p) => (p.id === plotId ? updated : p)),
      })
    } catch {
      setCurrentPlot(plot) // revert on error
    }
  }, [plot, plotId, setCurrentPlot])

  // Refs for blur-save comparison
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const descRef = useRef<HTMLTextAreaElement>(null)

  const handleTitleBlur = useCallback(() => {
    const val = titleRef.current?.value.trim()
    if (val !== undefined && val !== plot.name) {
      savePlotField({ name: val || 'Untitled' })
    }
  }, [plot.name, savePlotField])

  const handleTitleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      titleRef.current?.blur()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (titleRef.current) titleRef.current.value = plot.name
      titleRef.current?.blur()
    }
  }, [plot.name])

  const handleDescBlur = useCallback(() => {
    const val = descRef.current?.value.trim() ?? ''
    if (val !== (plot.description ?? '')) {
      savePlotField({ description: val })
    }
  }, [plot.description, savePlotField])

  const autoResizeTextarea = useCallback((e: React.FormEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [])

  // Auto-resize textareas to fit content on mount
  useEffect(() => {
    for (const ref of [titleRef, descRef]) {
      if (ref.current) {
        ref.current.style.height = 'auto'
        ref.current.style.height = `${ref.current.scrollHeight}px`
      }
    }
  }, [])

  // Group artifacts by task_id
  const artifactsByTask = useMemo(() => {
    const map = new Map<string, Artifact[]>()
    for (const a of artifacts ?? []) {
      const list = map.get(a.task_id)
      if (list) list.push(a)
      else map.set(a.task_id, [a])
    }
    return map
  }, [artifacts])

  // Group tasks (by primary property if available, otherwise status)
  const nonEmptyGroups = useMemo(() => {
    const groupBy = plot.primary_property_id
      ? `prop:${plot.primary_property_id}`
      : 'status'
    const groups = groupTasks({
      tasks,
      groupBy,
      propertyDefinitions: plot.property_definitions,
      primaryPropertyId: plot.primary_property_id,
    })
    return groups
      .filter(g => g.tasks.length > 0)
      .map(g => ({
        ...g,
        tasks: [...g.tasks].sort((a, b) => a.order - b.order),
      }))
  }, [tasks, plot.primary_property_id, plot.property_definitions])

  if (tasks.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
        No tasks yet
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto" id="plot-outline-view">
      {/* Hero header — inline editable */}
      <div className="outline-section pt-10 pb-8 sm:pt-14 sm:pb-10 group">
        <div className="mb-4">
          <EmojiPickerPopover
            value={plot.icon || null}
            size="lg"
            onChange={(emoji) => savePlotField({ icon: emoji })}
            onRemove={() => savePlotField({ icon: '' })}
          />
        </div>
        {/* key={plot.id} resets defaultValue when navigating between plots */}
        <textarea
          ref={titleRef}
          key={plot.id}
          defaultValue={plot.name}
          onBlur={handleTitleBlur}
          onKeyDown={handleTitleKeyDown}
          onInput={autoResizeTextarea}
          placeholder="Untitled"
          rows={1}
          className="display-title mb-4 bg-transparent outline-none resize-none w-full overflow-hidden"
        />
        <textarea
          ref={descRef}
          key={`desc-${plot.id}`}
          defaultValue={plot.description || ''}
          onBlur={handleDescBlur}
          onInput={autoResizeTextarea}
          placeholder="Add a description..."
          rows={1}
          className="display-subtitle mb-6 bg-transparent outline-none resize-none w-full overflow-hidden placeholder:text-muted-foreground/40"
        />
      </div>

      {/* Task table — full-width so row borders reach page edges */}
      <div className="pb-12">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground uppercase tracking-wider">
              <th className="pb-3 pt-3 pr-2 pl-6 sm:pl-8 font-medium w-10 sticky top-0 bg-background z-10 border-b border-border"></th>
              <th className="pb-3 pt-3 pr-3 font-medium sticky top-0 bg-background z-10 border-b border-border">Task</th>
              <th className="pb-3 pt-3 pr-3 font-medium w-[140px] sticky top-0 bg-background z-10 border-b border-border">Artifacts</th>
              <th className="pb-3 pt-3 pr-6 sm:pr-8 font-medium w-[80px] text-right sticky top-0 bg-background z-10 border-b border-border">
                <div className="flex items-center justify-end gap-2">
                  <span>Updated</span>
                  {hasReviewableTasks && onTaskUpdate && (
                    <button
                      onClick={() => setShowSwipe(true)}
                      className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                      title="Review tasks"
                      aria-label="Review tasks"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <rect x="3" y="1" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.2" />
                        <rect x="2" y="3" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.2" fill="var(--background)" />
                        <rect x="1" y="5" width="10" height="12" rx="1.5" stroke="currentColor" strokeWidth="1.2" fill="var(--background)" />
                      </svg>
                    </button>
                  )}
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            {nonEmptyGroups.map((group, gi) => (
              <Fragment key={group.id}>
                {/* Group divider */}
                {nonEmptyGroups.length > 1 && (
                  <>
                    {gi > 0 && <tr><td colSpan={4} className="h-9" /></tr>}
                    <tr>
                      <td colSpan={4} className="sticky top-[35px] z-[5] p-0">
                        <div className="flex items-center justify-between py-2.5 px-6 sm:px-8 bg-muted">
                          <span className="text-xs font-semibold tracking-tight text-foreground/60">
                            {group.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground/50 tabular-nums">
                            {group.tasks.length}
                          </span>
                        </div>
                      </td>
                    </tr>
                  </>
                )}

                {/* Tasks in this group */}
                {group.tasks.map((task) => {
                  const taskArtifacts = artifactsByTask.get(task.id) ?? []
                  const isExpanded = expandedTaskId === task.id

                  return (
                    <Fragment key={task.id}>
                      <tr
                        onClick={() => setExpandedTaskId(isExpanded ? null : task.id)}
                        className={cn(
                          'hover:bg-muted/30 transition-colors group cursor-pointer',
                          isExpanded
                            ? 'bg-muted/40 border-b border-border/20'
                            : 'border-b border-border/40',
                        )}
                      >
                        {/* Status icon */}
                        <td className="py-3 pr-2 pl-6 sm:pl-8">
                          <StatusIcon status={task.status} />
                        </td>

                        {/* Task title + AI message subtitle */}
                        <td className="py-3 pr-3">
                          <div className="text-left">
                            <span className="font-medium text-foreground group-hover:text-primary transition-colors">
                              {task.title}
                            </span>
                          </div>
                        </td>

                        {/* Artifacts — emoji icon tiles, clickable */}
                        <td className="py-3 pr-3">
                          {taskArtifacts.length > 0 && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                setArtifactModal({ taskTitle: task.title, artifacts: taskArtifacts })
                              }}
                              className="flex items-center gap-1.5 hover:opacity-80 transition-opacity"
                              title={taskArtifacts.map(a => a.title).join(', ')}
                            >
                              {taskArtifacts.slice(0, 3).map((a) => {
                                const config = getArtifactTypeConfig(a)
                                return (
                                  <span
                                    key={a.id}
                                    className={cn(
                                      'w-8 h-8 rounded-md flex items-center justify-center text-base flex-shrink-0',
                                      config.bg,
                                    )}
                                  >
                                    {config.icon}
                                  </span>
                                )
                              })}
                              {taskArtifacts.length > 3 && (
                                <span className="text-xs text-muted-foreground ml-0.5">
                                  +{taskArtifacts.length - 3}
                                </span>
                              )}
                            </button>
                          )}
                        </td>

                        {/* Updated */}
                        <td className="py-3 pr-6 sm:pr-8 text-right text-xs text-muted-foreground whitespace-nowrap">
                          {relativeTime(task.updated_at)}
                        </td>
                      </tr>

                      {/* Expanded task brief */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={4} className="p-0 border-b border-border/40">
                            <TaskBrief
                              task={task}
                              artifacts={taskArtifacts}
                              propertyDefinitions={plot.property_definitions}
                              onOpenFullDetail={(id) => onTaskClick?.(id)}
                              onOpenArtifact={(a) => setBriefArtifact(a)}
                              onArtifactsChanged={onArtifactsChanged}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Task Artifacts Modal */}
      {artifactModal && (
        <TaskArtifactsModal
          open
          onOpenChange={(open) => { if (!open) setArtifactModal(null) }}
          taskTitle={artifactModal.taskTitle}
          artifacts={artifactModal.artifacts}
        />
      )}

      {/* Artifact editor opened from task brief */}
      {briefArtifact && (
        <ArtifactEditorModal
          artifact={briefArtifact}
          open={!!briefArtifact}
          onClose={() => setBriefArtifact(null)}
        />
      )}

      {/* Swipe review dialog */}
      {onTaskUpdate && (
        <TaskSwipeDialog
          open={showSwipe}
          onOpenChange={setShowSwipe}
          tasks={tasks}
          artifactsByTask={artifactsByTask}
          onTaskUpdate={onTaskUpdate}
          onArtifactsChanged={onArtifactsChanged}
          plotId={plotId}
        />
      )}
    </div>
  )
}
