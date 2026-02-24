// =============================================================================
// ARTIFACT PAGE
// Full-page artifact viewer/editor with breadcrumb, Write/Preview tabs
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ChevronRight, Loader2 } from 'lucide-react'
import { CopyIcon } from '@/components/icons'
import { AppLayout } from '@/components/app-layout'
import { ArtifactRenderer } from '@/components/task-detail'
import { extractText } from '@/components/task-detail/artifact-editor-modal'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { toast } from 'sonner'
import type { Artifact } from '@/types'

export function ArtifactPage() {
  const { artifactId } = useParams<{ artifactId: string }>()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [rawContent, setRawContent] = useState<Record<string, unknown> | null>(null)
  const [editContent, setEditContent] = useState('')
  const [hasEdited, setHasEdited] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)

  // Breadcrumb context
  const [plotName, setPlotName] = useState<string | null>(null)
  const [taskTitle, setTaskTitle] = useState<string | null>(null)
  const [plotId, setPlotId] = useState<string | null>(null)

  // Fetch artifact
  useEffect(() => {
    if (!artifactId) return
    setLoading(true)
    setError(null)

    api.getArtifact(artifactId)
      .then((full) => {
        setArtifact(full)
        setRawContent(full.content)
        setEditContent(extractText(full.content))

        // Fetch task for breadcrumb context
        return api.getTask(full.task_id).then((task) => {
          setTaskTitle(task.title)
          setPlotId(task.plot_id)
          return api.getPlot(task.plot_id)
        }).then((plot) => {
          setPlotName(plot.name)
        }).catch(() => {
          // Breadcrumb fetch failed — non-critical
        })
      })
      .catch((e) => setError(e.message || 'Artifact not found'))
      .finally(() => setLoading(false))
  }, [artifactId])

  // Cleanup save timer
  useEffect(() => {
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [])

  // Auto-resize textarea
  useEffect(() => {
    if (editing && textareaRef.current) {
      textareaRef.current.focus()
      const el = textareaRef.current
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
  }, [editing])

  const handleContentChange = (value: string) => {
    setEditContent(value)
    setHasEdited(true)
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      if (!artifactId) return
      const newContent = { body: value }
      api.updateArtifact(artifactId, { content: newContent })
        .catch(() => toast.error('Failed to save artifact'))
      setRawContent(newContent)
    }, 800)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editContent)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* noop */ }
  }

  if (loading) {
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

        {/* Tab bar */}
        <div className="flex items-center justify-between border-b border-border mb-0">
          <div className="flex gap-1">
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
          {editing ? (
            <textarea
              ref={textareaRef}
              value={editContent}
              onChange={(e) => handleContentChange(e.target.value)}
              placeholder="Write your content here using Markdown..."
              className="w-full text-sm text-foreground bg-transparent resize-none outline-hidden leading-relaxed font-mono min-h-[400px]"
            />
          ) : (
            <div className="text-sm leading-relaxed min-h-[400px]">
              {rawContent ? (
                <ArtifactRenderer
                  type={artifact.artifact_type}
                  content={hasEdited ? { body: editContent } : rawContent}
                />
              ) : (
                <span className="text-muted-foreground italic">Nothing to preview</span>
              )}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  )
}
