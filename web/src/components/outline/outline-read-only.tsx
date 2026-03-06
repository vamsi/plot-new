// =============================================================================
// OUTLINE READ-ONLY — Plot hero + task table + footer CTA
// For SharedPlotPage (public share view)
// =============================================================================

import { Fragment, useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ScrollArea } from '@/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import { OutlineFooter } from './outline-footer'
import { ArtifactRenderer } from '@/components/artifacts'
import {
  STATUS_LABELS,
  STATUS_ORDER,
  StatusIcon,
  relativeTime,
  ArtifactPreview,
} from './outline-shared'
import { ARTIFACT_TYPE_CONFIG, getArtifactTypeConfig } from '@/components/artifacts/artifact-type-config'
import type { SharedPlotWithTasks, SharedArtifact, SharedTask } from '@/types'

// =============================================================================
// SHARED TASK ARTIFACTS MODAL (read-only previews)
// =============================================================================

function SharedTaskArtifactsModal({
  open,
  onOpenChange,
  taskTitle,
  artifacts,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskTitle: string
  artifacts: SharedArtifact[]
}) {
  const [openArtifact, setOpenArtifact] = useState<SharedArtifact | null>(null)

  // If viewing a single artifact, show its full content
  if (openArtifact) {
    const config = getArtifactTypeConfig(openArtifact)
    return (
      <Dialog open={open} onOpenChange={(v) => { if (!v) { setOpenArtifact(null); onOpenChange(false) } }}>
        <DialogContent className="sm:max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0">
          <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3 flex-shrink-0">
            <button
              onClick={() => setOpenArtifact(null)}
              className="p-1 -ml-1 rounded-md hover:bg-muted transition-colors text-muted-foreground flex-shrink-0"
              aria-label="Back"
            >
              <ArrowLeft size={16} />
            </button>
            <span className={cn('w-8 h-8 rounded-md flex items-center justify-center text-base flex-shrink-0', config.bg)}>
              {config.icon}
            </span>
            <DialogTitle className="text-base font-semibold truncate">{openArtifact.title}</DialogTitle>
            <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded uppercase tracking-wider flex-shrink-0">
              {openArtifact.type_label || openArtifact.artifact_type}
            </span>
          </div>
          <div className="overflow-y-auto px-5 pb-5">
            <ArtifactRenderer
              type={openArtifact.artifact_type_key ?? String(openArtifact.artifact_type)}
              content={openArtifact.content}
            />
          </div>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0">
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
                  className="p-4 rounded-lg border border-border bg-background text-left hover:border-primary/30 hover:shadow-sm transition-all"
                >
                  <div className="flex items-start gap-3 mb-1">
                    <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-base flex-shrink-0', config.bg)}>
                      {config.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium text-foreground truncate">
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
  )
}

// =============================================================================
// PROPS
// =============================================================================

interface OutlineReadOnlyProps {
  data: SharedPlotWithTasks
  artifacts: SharedArtifact[]
  onTaskClick: (task: SharedTask) => void
  onUseTemplate: () => void
  isForking: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OutlineReadOnly({
  data,
  artifacts,
  onTaskClick,
  onUseTemplate,
  isForking,
}: OutlineReadOnlyProps) {
  const plot = data.plot
  const tasks = data.tasks

  const [artifactModal, setArtifactModal] = useState<{ taskTitle: string; artifacts: SharedArtifact[] } | null>(null)

  // Group artifacts by task_id
  const artifactsByTask = useMemo(() => {
    const map = new Map<string, SharedArtifact[]>()
    for (const a of artifacts) {
      const list = map.get(a.task_id)
      if (list) list.push(a)
      else map.set(a.task_id, [a])
    }
    return map
  }, [artifacts])

  // Group tasks by status
  const groupedTasks = useMemo(() => {
    const groups: { id: string; label: string; tasks: SharedTask[] }[] = []
    for (const status of STATUS_ORDER) {
      const matching = tasks.filter(t => t.status === status)
      if (matching.length > 0) {
        groups.push({
          id: status,
          label: STATUS_LABELS[status] || status,
          tasks: matching.sort((a, b) => a.order - b.order),
        })
      }
    }
    // Catch any tasks with unknown statuses
    const known = new Set<string>(STATUS_ORDER)
    const remaining = tasks.filter(t => !known.has(t.status))
    if (remaining.length > 0) {
      groups.push({ id: '__other__', label: 'Other', tasks: remaining.sort((a, b) => a.order - b.order) })
    }
    return groups
  }, [tasks])

  return (
    <div className="overflow-y-auto bg-background-secondary py-2" id="plot-export-target">
      {/* Hero header */}
      <div className="outline-section pt-10 pb-8 sm:pt-14 sm:pb-10">
        {plot.icon && (
          <div className="mb-4">
            <span className="text-5xl sm:text-6xl leading-none">{plot.icon}</span>
          </div>
        )}
        <h1 className="display-title mb-4 break-words">{plot.name}</h1>
        {plot.description && (
          <p className="display-subtitle mb-6 max-w-3xl">{plot.description}</p>
        )}
      </div>

      {/* Task table — aligned with hero via outline-section, bordered container */}
      <div className="outline-section pb-8">
        {tasks.length === 0 ? (
          <div className="flex items-center justify-center py-20 text-muted-foreground text-sm">
            No tasks yet
          </div>
        ) : (
          <div className="view-content-box">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground uppercase tracking-wider">
                <th className="pb-3 pt-3 pr-2 pl-4 font-medium w-10 sticky top-0 bg-card z-10 border-b border-border"></th>
                <th className="pb-3 pt-3 pr-3 font-medium sticky top-0 bg-card z-10 border-b border-border">Task</th>
                <th className="pb-3 pt-3 pr-3 font-medium w-[140px] sticky top-0 bg-card z-10 border-b border-border">Artifacts</th>
                <th className="pb-3 pt-3 pr-4 font-medium w-[80px] text-right sticky top-0 bg-card z-10 border-b border-border">Updated</th>
              </tr>
            </thead>
            <tbody>
              {groupedTasks.map((group, gi) => (
                <Fragment key={group.id}>
                  {/* Group divider */}
                  {groupedTasks.length > 1 && (
                    <>
                      {gi > 0 && <tr><td colSpan={4} className="h-9" /></tr>}
                      <tr>
                        <td colSpan={4} className="sticky top-[35px] z-[5] p-0">
                          <div className="flex items-center justify-between py-2.5 px-4 bg-muted">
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

                    return (
                      <tr
                        key={task.id}
                        onClick={() => onTaskClick(task)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTaskClick(task) } }}
                        tabIndex={0}
                        role="button"
                        className="border-b border-border/40 hover:bg-muted/30 transition-colors group cursor-pointer"
                      >
                        {/* Status icon */}
                        <td className="py-3 pr-2 pl-4">
                          <StatusIcon status={task.status} />
                        </td>

                        {/* Task title + AI message subtitle */}
                        <td className="py-3 pr-3">
                          <div className="text-left">
                            <span className="font-medium text-foreground group-hover:text-primary transition-colors">
                              {task.title}
                            </span>
                            {task.last_ai_message && (
                              <p className="text-xs text-muted-foreground truncate max-w-md mt-0.5">
                                {task.last_ai_message}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Artifacts — emoji icon tiles, clickable */}
                        <td className="py-3 pr-3">
                          {taskArtifacts.length > 0 && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setArtifactModal({ taskTitle: task.title, artifacts: taskArtifacts }) }}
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
                        <td className="py-3 pr-4 text-right text-xs text-muted-foreground whitespace-nowrap">
                          {relativeTime(task.updated_at)}
                        </td>
                      </tr>
                    )
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <OutlineFooter onUseTemplate={onUseTemplate} isForking={isForking} />

      {/* Task Artifacts Modal (read-only) */}
      {artifactModal && (
        <SharedTaskArtifactsModal
          open
          onOpenChange={(open) => { if (!open) setArtifactModal(null) }}
          taskTitle={artifactModal.taskTitle}
          artifacts={artifactModal.artifacts}
        />
      )}
    </div>
  )
}
