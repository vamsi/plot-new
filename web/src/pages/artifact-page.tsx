// =============================================================================
// ARTIFACT PAGE
// Full-page artifact viewer/editor with breadcrumb, Preview/Write tabs
// =============================================================================

import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ChevronRight, Loader2 } from 'lucide-react'
import { CopyIcon } from '@/components/icons'
import { AppLayout } from '@/components/app-layout'
import { ArtifactRenderer, ArtifactTypeEditor } from '@/components/artifacts'
import { useArtifactEditor } from '@/hooks/use-artifact-editor'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import type { Artifact } from '@/types'

export function ArtifactPage() {
  const { artifactId } = useParams<{ artifactId: string }>()

  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [pageLoading, setPageLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Breadcrumb context
  const [plotName, setPlotName] = useState<string | null>(null)
  const [taskTitle, setTaskTitle] = useState<string | null>(null)
  const [plotId, setPlotId] = useState<string | null>(null)

  // Fetch artifact metadata
  useEffect(() => {
    if (!artifactId) return
    setPageLoading(true)
    setError(null)

    api.getArtifact(artifactId)
      .then((full) => {
        setArtifact(full)
        return api.getTask(full.task_id).then((task) => {
          setTaskTitle(task.title)
          setPlotId(task.plot_id)
          return api.getPlot(task.plot_id)
        }).then((plot) => {
          setPlotName(plot.name)
        }).catch(() => {})
      })
      .catch((e) => setError(e.message || 'Artifact not found'))
      .finally(() => setPageLoading(false))
  }, [artifactId])

  if (pageLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      </AppLayout>
    )
  }

  if (error || !artifact) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-64 gap-2">
          <p className="text-sm text-destructive">{error || 'Artifact not found'}</p>
          <Link to="/artifacts" className="text-sm text-primary hover:underline">
            Back to artifacts
          </Link>
        </div>
      </AppLayout>
    )
  }

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-6xl mx-auto">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-1.5 text-xs text-muted-foreground mb-5 min-w-0 overflow-hidden">
          <Link to="/artifacts" className="hover:text-foreground transition-colors flex-shrink-0">
            Artifacts
          </Link>
          {plotName && plotId && (
            <>
              <ChevronRight className="w-3 h-3 flex-shrink-0" />
              <Link to={`/artifacts#plot-${plotId}`} className="hover:text-foreground transition-colors truncate max-w-[180px]">
                {plotName}
              </Link>
            </>
          )}
          {taskTitle && artifact.task_id && (
            <>
              <ChevronRight className="w-3 h-3 flex-shrink-0" />
              <span className="truncate max-w-[180px]">{taskTitle}</span>
            </>
          )}
        </nav>

        {/* Title + type badge */}
        <div className="flex items-center gap-3 mb-5">
          <h1 className="text-lg font-semibold">{artifact.title}</h1>
          {artifact.type_label && (
            <span
              className="text-[10px] font-medium px-2 py-0.5 rounded-full uppercase tracking-wider flex-shrink-0"
              style={{
                color: artifact.type_color || '#6B7280',
                backgroundColor: `${artifact.type_color || '#6B7280'}15`,
              }}
            >
              {artifact.type_label}
            </span>
          )}
        </div>

        <ArtifactPageEditor artifact={artifact} />
      </div>
    </AppLayout>
  )
}

// =============================================================================
// INNER EDITOR (uses the shared hook)
// =============================================================================

function ArtifactPageEditor({ artifact }: { artifact: Artifact }) {
  const {
    rawContent,
    loading,
    editing,
    copied,
    setEditing,
    handleStructuredChange,
    handleCopy,
  } = useArtifactEditor({ artifactId: artifact.id, initialContent: artifact.content })

  return (
    <>
      {/* Tab bar — Preview first, Write second */}
      <div className="flex items-center justify-between border-b border-border mb-0">
        <div className="flex gap-1">
          <button
            onClick={() => setEditing(false)}
            className={cn(
              'px-4 py-2 text-sm font-medium transition-colors relative',
              !editing
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Preview
            {!editing && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t" />
            )}
          </button>
          <button
            onClick={() => setEditing(true)}
            className={cn(
              'px-4 py-2 text-sm font-medium transition-colors relative',
              editing
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Write
            {editing && (
              <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t" />
            )}
          </button>
        </div>
        <button
          onClick={handleCopy}
          className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors px-2 py-1 rounded-md hover:bg-muted mb-1"
        >
          <CopyIcon size={12} />
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>

      {/* Content */}
      <div className="py-6 min-h-[400px]">
        {loading ? (
          <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">Loading...</div>
        ) : editing ? (
          rawContent ? (
            <ArtifactTypeEditor
              artifactType={artifact.artifact_type}
              rawContent={rawContent}
              onStructuredChange={handleStructuredChange}
            />
          ) : (
            <span className="text-muted-foreground italic">Nothing to edit</span>
          )
        ) : (
          <div className="text-sm leading-relaxed min-h-[400px]">
            {rawContent ? (
              <ArtifactRenderer
                type={artifact.artifact_type}
                content={rawContent}
              />
            ) : (
              <span className="text-muted-foreground italic">Nothing to preview</span>
            )}
          </div>
        )}
      </div>
    </>
  )
}
