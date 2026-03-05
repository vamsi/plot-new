// =============================================================================
// TASK BRIEF — AI-native expandable task brief for outline view
// =============================================================================

import { Calendar, ExternalLink, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ArtifactPreview } from './outline-shared'
import { ARTIFACT_TYPE_CONFIG, getArtifactTypeConfig } from '@/components/artifacts/artifact-type-config'
import { cn } from '@/lib/utils'
import { useArtifactGeneration } from '@/hooks/use-artifact-generation'
import { GenerationConfirmDialog } from '@/components/plot/generation-confirm-dialog'
import type { Task, Artifact, PropertyDefinition } from '@/types'

// =============================================================================
// PRIORITY VARIANT MAP
// =============================================================================

const PRIORITY_VARIANT: Record<string, 'destructive' | 'warning' | 'default' | 'secondary'> = {
  urgent: 'destructive',
  high: 'warning',
  medium: 'default',
  low: 'secondary',
}

// =============================================================================
// PROPS
// =============================================================================

interface TaskBriefProps {
  task: Task
  artifacts: Artifact[]
  propertyDefinitions?: PropertyDefinition[]
  onOpenFullDetail: (taskId: string) => void
  onOpenArtifact: (artifact: Artifact) => void
  onArtifactsChanged?: () => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function TaskBrief({
  task,
  artifacts,
  propertyDefinitions,
  onOpenFullDetail,
  onOpenArtifact,
  onArtifactsChanged,
}: TaskBriefProps) {
  const aiSuggestions = task.ai_suggestions || {}
  const artifactHints = (aiSuggestions.artifact_hints as Array<{ type: string; title: string }>) || []

  const {
    filteredHints,
    generatingHints,
    pendingHint,
    requestGeneration,
    confirmGeneration,
    cancelPending,
  } = useArtifactGeneration({
    taskId: task.id,
    artifacts,
    hints: artifactHints,
    onGenerated: onArtifactsChanged,
  })

  const hasArtifactsOrHints = artifacts.length > 0 || filteredHints.length > 0

  // Resolve custom properties
  const resolvedProperties = resolveProperties(task, propertyDefinitions)

  const hasProperties = task.priority || task.due_date || resolvedProperties.length > 0
  const hasDescription = !!task.description?.trim()

  return (
    <div className="px-6 sm:px-8 py-5 space-y-4 bg-muted/30 border-l-2 border-l-primary/20">
      {/* Open full detail — prominent top button */}
      <button
        onClick={() => onOpenFullDetail(task.id)}
        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-foreground/10 text-foreground/70 hover:bg-foreground/15 hover:text-foreground transition-colors"
      >
        <ExternalLink size={10} />
        Open full detail
      </button>

      {/* Artifacts + Hints */}
      {hasArtifactsOrHints && (
        <div className="flex gap-3 overflow-x-auto pb-1">
          {/* Created artifacts — solid border */}
          {artifacts.map((artifact) => {
            const config = getArtifactTypeConfig(artifact)
            const preview = artifact.preview_content || artifact.content || {}

            return (
              <button
                key={artifact.id}
                onClick={() => onOpenArtifact(artifact)}
                className="w-48 flex-shrink-0 text-left p-3 rounded-lg border border-border bg-background hover:border-foreground/20 hover:shadow-sm transition-all group/card"
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className={cn('w-7 h-7 rounded-md flex items-center justify-center text-sm flex-shrink-0', config.bg)}>
                    {config.icon}
                  </span>
                  <span className="text-xs font-medium text-foreground truncate group-hover/card:text-foreground/90">
                    {artifact.title}
                  </span>
                </div>
                <ArtifactPreview type={artifact.artifact_type_key ?? artifact.artifact_type} content={preview} />
              </button>
            )
          })}

          {/* Suggested artifacts — dashed ghost cards, clickable to generate */}
          {filteredHints.map((hint) => {
            const config = ARTIFACT_TYPE_CONFIG[hint.type] || ARTIFACT_TYPE_CONFIG.custom
            const isGenerating = generatingHints.has(hint.title)

            return (
              <button
                key={`hint-${hint.type}-${hint.title}`}
                onClick={() => !isGenerating && requestGeneration(hint)}
                disabled={isGenerating}
                className={cn(
                  'w-48 flex-shrink-0 p-3 rounded-lg border border-dashed text-left transition-all',
                  isGenerating
                    ? 'border-primary/40 bg-primary/5 opacity-80'
                    : 'border-border/60 bg-muted/20 opacity-60 hover:opacity-90 hover:border-primary/40 hover:bg-primary/5',
                )}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <span className={cn('w-7 h-7 rounded-md flex items-center justify-center text-sm flex-shrink-0', isGenerating ? config.bg : ['opacity-60', config.bg])}>
                    {isGenerating ? <Loader2 size={14} className="animate-spin text-primary" /> : config.icon}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground truncate">
                    {hint.title}
                  </span>
                </div>
                <p className="text-[10px] text-muted-foreground/50 mt-1">
                  {isGenerating ? 'Generating...' : 'Click to generate'}
                </p>
              </button>
            )
          })}
        </div>
      )}

      {/* Properties + description */}
      {(hasProperties || hasDescription) && (
        <div className="space-y-2">
          {hasProperties && (
            <div className="flex flex-wrap gap-1.5">
              {task.priority && (
                <Badge variant={PRIORITY_VARIANT[task.priority] || 'secondary'} className="text-[11px]">
                  {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}
                </Badge>
              )}
              {task.due_date && (
                <Badge variant="outline" className="text-[11px] gap-1">
                  <Calendar size={10} />
                  {new Date(task.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </Badge>
              )}
              {resolvedProperties.map((prop) => (
                <Badge key={prop.label} variant="muted" className="text-[11px]">
                  {prop.label}: {prop.value}
                </Badge>
              ))}
            </div>
          )}
          {hasDescription && (
            <p className="text-xs text-muted-foreground/70 line-clamp-2 leading-relaxed">
              {task.description}
            </p>
          )}
        </div>
      )}
      {/* Generation confirm dialog */}
      <GenerationConfirmDialog
        open={!!pendingHint}
        artifactTitle={pendingHint?.title}
        onConfirm={confirmGeneration}
        onCancel={cancelPending}
      />
    </div>
  )
}

// =============================================================================
// HELPERS
// =============================================================================

function resolveProperties(
  task: Task,
  propertyDefinitions?: PropertyDefinition[],
): Array<{ label: string; value: string }> {
  if (!propertyDefinitions || !task.properties) return []

  const result: Array<{ label: string; value: string }> = []

  for (const def of propertyDefinitions) {
    if (def.is_system) continue

    const propValue = task.properties[def.id]
    if (!propValue) continue

    let displayValue = ''
    if (propValue.option) {
      displayValue = propValue.option.label
    } else if (propValue.options && propValue.options.length > 0) {
      displayValue = propValue.options.map((o) => o.label).join(', ')
    } else if (propValue.value !== undefined && propValue.value !== null && propValue.value !== '') {
      displayValue = String(propValue.value)
    }

    if (displayValue) {
      result.push({ label: def.name, value: displayValue })
    }
  }

  return result
}
