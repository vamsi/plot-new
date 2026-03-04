// =============================================================================
// READ-ONLY TASK DETAIL — shared components for displaying task details
// in public/shared plot pages (panel overlay + graph drawer).
// =============================================================================

import { useState } from 'react'
import { cn } from '@/lib/utils'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Calendar, X, AlignLeft } from 'lucide-react'
import { ArtifactRenderer } from '@/components/artifacts'
import { MarkdownMessage } from '@/components/markdown-message'
import { ReadOnlyPropertyValue } from './read-only-property-value'
import { formatShortDate } from '@/components/plot-views/shared/utils'
import { getStatusConfig, getPriorityConfig } from '@/components/plot-views/shared/constants'
import { StatusIcon } from '@/components/outline/outline-shared'
import { getArtifactTypeConfig } from '@/components/artifacts/artifact-type-config'
import type { SharedTask, SharedArtifact, PropertyDefinition } from '@/types'

// =============================================================================
// CONSTANTS
// =============================================================================

/** Type accent colors matching the app's artifact grid */
const TYPE_ACCENTS: Record<string, { bg: string; border: string }> = {
  spreadsheet: { bg: 'bg-emerald-500/5', border: 'border-emerald-500/10' },
  document: { bg: 'bg-blue-500/5', border: 'border-blue-500/10' },
  checklist: { bg: 'bg-amber-500/5', border: 'border-amber-500/10' },
  email: { bg: 'bg-purple-500/5', border: 'border-purple-500/10' },
  visual: { bg: 'bg-pink-500/5', border: 'border-pink-500/10' },
  code: { bg: 'bg-indigo-500/5', border: 'border-indigo-500/10' },
}

const STATUS_BAR_COLORS: Record<string, string> = {
  done: 'var(--status-done)',
  in_progress: 'var(--status-doing)',
  review: 'var(--status-review)',
  todo: 'var(--muted-foreground)',
}

// =============================================================================
// ARTIFACT DIALOG — shared full-content modal for viewing artifacts
// =============================================================================

export function ArtifactDialog({
  artifact,
  onClose,
}: {
  artifact: SharedArtifact | null
  onClose: () => void
}) {
  if (!artifact) return null
  const artifactCfg = getArtifactTypeConfig(artifact)
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-3xl max-h-[80vh] flex flex-col gap-0 p-0 z-[60]">
        <div className="px-5 pt-5 pb-3 pr-10 flex items-center gap-3 flex-shrink-0">
          <span className={cn('w-8 h-8 rounded-md flex items-center justify-center text-base flex-shrink-0', artifactCfg.bg)}>
            {artifactCfg.icon}
          </span>
          <DialogTitle className="text-base font-semibold truncate">{artifact.title}</DialogTitle>
          <span className="text-[10px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded uppercase tracking-wider flex-shrink-0">
            {artifact.type_label || artifact.artifact_type}
          </span>
        </div>
        <div className="overflow-y-auto px-5 pb-5">
          <ArtifactRenderer
            type={artifact.artifact_type_key ?? String(artifact.artifact_type)}
            content={artifact.content}
          />
        </div>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// TASK DETAIL CONTENT — reusable inner content for both panel and drawer
// =============================================================================

interface TaskDetailContentProps {
  task: SharedTask
  artifacts: SharedArtifact[]
  propertyDefinitions: PropertyDefinition[]
  onArtifactOpen: (artifact: SharedArtifact) => void
  /** Grid columns for artifacts and properties (drawer uses fewer cols) */
  artifactCols?: string
  propertyCols?: string
}

export function TaskDetailContent({
  task,
  artifacts,
  propertyDefinitions,
  onArtifactOpen,
  artifactCols = 'grid-cols-2 lg:grid-cols-3',
  propertyCols = 'grid-cols-2 lg:grid-cols-3',
}: TaskDetailContentProps) {
  const taskArtifacts = artifacts.filter(a => a.task_id === task.id)
  const statusCfg = getStatusConfig(task.status)
  const priorityCfg = getPriorityConfig(task.priority)
  const customProps = propertyDefinitions.filter(pd => !pd.is_system)

  return (
    <div className="space-y-5">
      {/* 1. Artifacts — clickable tiles matching the app's grid */}
      {taskArtifacts.length > 0 && (
        <div className={cn('grid gap-3', artifactCols)}>
          {taskArtifacts.map(artifact => {
            const typeKey = artifact.artifact_type_key ?? String(artifact.artifact_type)
            const config = getArtifactTypeConfig(artifact)
            const accent = TYPE_ACCENTS[typeKey]
            return (
              <button
                key={artifact.id}
                onClick={() => onArtifactOpen(artifact)}
                className={cn(
                  'text-left w-full rounded-xl border hover:border-primary/30 hover:shadow-sm',
                  'transition-all p-3.5 flex flex-col gap-2 h-[150px]',
                  accent ? cn(accent.bg, accent.border) : 'border-border bg-card',
                )}
              >
                <div className="flex items-center gap-2">
                  <span className={cn('w-7 h-7 rounded-md flex items-center justify-center text-sm flex-shrink-0', config.bg)}>
                    {config.icon}
                  </span>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                    {artifact.type_label || artifact.artifact_type}
                  </span>
                </div>
                <span className="text-xs font-semibold text-foreground line-clamp-2">{artifact.title}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* 2. Properties — grid of PropertyBlock cards matching the app */}
      <div>
        <div className="flex items-center gap-3 mb-3">
          <div className="flex-1 h-px bg-border/40" />
          <span className="text-[10px] uppercase tracking-widest text-muted-foreground/40">Details</span>
          <div className="flex-1 h-px bg-border/40" />
        </div>
        <div className={cn('grid gap-2', propertyCols)}>
          {/* Status */}
          <div className="rounded-lg bg-muted/30 px-3 py-2.5">
            <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Status</div>
            <div className="flex items-center gap-2 text-[13px] text-foreground">
              <StatusIcon status={task.status} />
              <span>{statusCfg.label}</span>
            </div>
          </div>
          {/* Priority */}
          <div className="rounded-lg bg-muted/30 px-3 py-2.5">
            <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Priority</div>
            {task.priority && priorityCfg ? (
              <div className="flex items-center gap-2 text-[13px]">
                <div className={cn('priority-dot', `priority-dot-${task.priority}`)} />
                <span className="text-foreground capitalize">{priorityCfg.label}</span>
              </div>
            ) : (
              <span className="text-[13px] text-muted-foreground/50">None</span>
            )}
          </div>
          {/* Due date */}
          <div className="rounded-lg bg-muted/30 px-3 py-2.5">
            <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">Due date</div>
            {task.due_date ? (
              <div className="flex items-center gap-2 text-[13px] text-foreground">
                <Calendar className="w-3.5 h-3.5 text-muted-foreground/50" />
                <span>{formatShortDate(task.due_date)}</span>
              </div>
            ) : (
              <span className="text-[13px] text-muted-foreground/50">None</span>
            )}
          </div>
          {/* Custom properties */}
          {customProps.map(pd => {
            const pv = task.properties?.[pd.id]
            return (
              <div key={pd.id} className="rounded-lg bg-muted/30 px-3 py-2.5">
                <div className="text-[10px] font-medium text-muted-foreground/50 uppercase tracking-wider mb-1.5">{pd.name}</div>
                <ReadOnlyPropertyValue value={pv} definition={pd} size="md" />
              </div>
            )
          })}
        </div>
      </div>

      {/* 3. Description */}
      {task.description && (
        <div>
          <div className="flex items-center gap-2 mb-2">
            <AlignLeft size={14} className="text-muted-foreground" />
            <span className="text-sm font-medium text-muted-foreground">Description</span>
          </div>
          <div className="text-sm text-muted-foreground leading-relaxed">
            <MarkdownMessage content={task.description} />
          </div>
        </div>
      )}
    </div>
  )
}

// =============================================================================
// READ-ONLY GRAPH TASK DRAWER — inline side panel for graph view
// =============================================================================

export interface ReadOnlyGraphTaskDrawerProps {
  task: SharedTask
  artifacts: SharedArtifact[]
  propertyDefinitions: PropertyDefinition[]
  onClose: () => void
}

export function ReadOnlyGraphTaskDrawer({ task, artifacts, propertyDefinitions, onClose }: ReadOnlyGraphTaskDrawerProps) {
  const [openArtifact, setOpenArtifact] = useState<SharedArtifact | null>(null)

  return (
    <>
      <aside className="w-96 flex-shrink-0 border-l border-border bg-background overflow-hidden flex flex-col animate-in slide-in-from-right-4 duration-200">
        {/* Status color bar + header */}
        <div className="flex-shrink-0">
          <div className="h-1" style={{ backgroundColor: STATUS_BAR_COLORS[task.status] || 'var(--border)' }} />
          <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-2">
            <h3 className="text-sm font-semibold text-foreground leading-snug line-clamp-2 flex-1">{task.title}</h3>
            <button
              onClick={onClose}
              className="p-1 rounded-md hover:bg-muted transition-colors text-muted-foreground flex-shrink-0"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <ScrollArea className="flex-1">
          <div className="px-4 pb-4">
            <TaskDetailContent
              task={task}
              artifacts={artifacts}
              propertyDefinitions={propertyDefinitions}
              onArtifactOpen={setOpenArtifact}
              artifactCols="grid-cols-2"
              propertyCols="grid-cols-2"
            />
          </div>
        </ScrollArea>
      </aside>

      <ArtifactDialog artifact={openArtifact} onClose={() => setOpenArtifact(null)} />
    </>
  )
}
