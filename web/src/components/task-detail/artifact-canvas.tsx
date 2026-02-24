// =============================================================================
// ARTIFACT CANVAS
// Tabbed artifact viewer with inline Write/Preview editing.
// Replaces the old ArtifactGrid + ArtifactEditorModal pattern.
// =============================================================================

import { useState, useEffect, useRef } from 'react'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { CopyIcon, PlusIcon, SparkIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { ArtifactRenderer } from './artifact-renderers'
import { extractText } from './artifact-editor-modal'
import { ARTIFACT_ICONS } from '@/constants'
import type { ArtifactIconType } from '@/constants'
import type { Artifact } from '@/types'

// =============================================================================
// ARTIFACT TAB
// =============================================================================

function ArtifactTab({
  artifact,
  isActive,
  onClick,
}: {
  artifact: Artifact
  isActive: boolean
  onClick: () => void
}) {
  const iconKey = (artifact.artifact_type.charAt(0).toUpperCase() + artifact.artifact_type.slice(1)) as ArtifactIconType
  const Icon = ARTIFACT_ICONS[iconKey] || ARTIFACT_ICONS.Document

  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap flex-shrink-0',
        isActive
          ? 'border-primary text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
      )}
    >
      <Icon size={12} style={{ color: artifact.type_color || '#6B7280' }} className="flex-shrink-0" />
      <span className="truncate max-w-[140px]">{artifact.title}</span>
    </button>
  )
}

// =============================================================================
// INLINE ARTIFACT EDITOR
// =============================================================================

const PREVIEW_COLLAPSED_HEIGHT = 320

function InlineArtifactViewer({ artifact }: { artifact: Artifact }) {
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const [rawContent, setRawContent] = useState<Record<string, unknown> | null>(null)
  const [editContent, setEditContent] = useState('')
  const [hasEdited, setHasEdited] = useState(false)
  const [loading, setLoading] = useState(false)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [isOverflowing, setIsOverflowing] = useState(false)

  // Fetch full artifact content
  useEffect(() => {
    if (!artifact.id) return
    setLoading(true)
    setEditing(false)
    setHasEdited(false)
    setExpanded(false)
    api.getArtifact(artifact.id)
      .then(full => {
        setRawContent(full.content)
        setEditContent(extractText(full.content))
      })
      .catch(() => toast.error('Failed to load artifact'))
      .finally(() => setLoading(false))
  }, [artifact.id])

  // Detect if preview content overflows the collapsed height
  useEffect(() => {
    if (!editing && previewRef.current) {
      const check = () => {
        if (previewRef.current) {
          setIsOverflowing(previewRef.current.scrollHeight > PREVIEW_COLLAPSED_HEIGHT)
        }
      }
      // Check after render + images/tables settle
      check()
      const timer = setTimeout(check, 100)
      return () => clearTimeout(timer)
    }
  }, [rawContent, hasEdited, editing])

  useEffect(() => {
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current) }
  }, [])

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
      const newContent = { body: value }
      api.updateArtifact(artifact.id, { content: newContent })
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

  return (
    <div className="flex flex-col border border-border rounded-lg overflow-hidden min-w-0">
      {/* Write/Preview tab bar */}
      <div className="flex items-center justify-between border-b border-border bg-muted/20 px-3">
        <div className="flex gap-0">
          <button
            onClick={() => setEditing(false)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium border-b-2 -mb-px transition-colors',
              !editing
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            Preview
          </button>
          <button
            onClick={() => setEditing(true)}
            className={cn(
              'px-3 py-1.5 text-xs font-medium border-b-2 -mb-px transition-colors',
              editing
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            Write
          </button>
        </div>
        <button
          onClick={handleCopy}
          className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors px-1.5 py-0.5 rounded hover:bg-muted"
        >
          <CopyIcon size={11} />
          {copied ? 'Copied!' : 'Copy'}
        </button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center h-32 text-sm text-muted-foreground">Loading...</div>
      ) : editing ? (
        <div className="p-4 min-w-0">
          <textarea
            ref={textareaRef}
            value={editContent}
            onChange={e => handleContentChange(e.target.value)}
            placeholder="Write your content here using Markdown..."
            className="w-full text-sm text-foreground bg-transparent resize-none outline-hidden leading-relaxed font-mono min-h-[180px] max-h-[400px] overflow-y-auto"
          />
        </div>
      ) : (
        <div className="relative min-w-0">
          {/* Preview with collapsible height */}
          <div
            ref={previewRef}
            className={cn(
              'p-4 text-sm leading-relaxed overflow-hidden min-w-0',
              !expanded && isOverflowing && 'max-h-[320px]'
            )}
            style={!expanded && isOverflowing ? { maxHeight: PREVIEW_COLLAPSED_HEIGHT } : undefined}
          >
            <div className="min-w-0 overflow-x-auto">
              {rawContent ? (
                <ArtifactRenderer
                  type={artifact.artifact_type}
                  content={hasEdited ? { body: editContent } : rawContent}
                />
              ) : (
                <span className="text-muted-foreground italic">Nothing to preview</span>
              )}
            </div>
          </div>

          {/* Fade gradient + expand button when collapsed and overflowing */}
          {isOverflowing && !expanded && (
            <div className="absolute bottom-0 left-0 right-0">
              <div className="h-16 bg-gradient-to-t from-background to-transparent" />
              <div className="bg-background px-4 pb-3 flex justify-center">
                <button
                  onClick={() => setExpanded(true)}
                  className="text-xs text-primary hover:text-primary/80 font-medium flex items-center gap-1 px-3 py-1.5 rounded-md hover:bg-primary/5 transition-colors"
                >
                  Show full artifact
                </button>
              </div>
            </div>
          )}

          {/* Collapse button when expanded */}
          {isOverflowing && expanded && (
            <div className="px-4 pb-3 flex justify-center border-t border-border/50">
              <button
                onClick={() => setExpanded(false)}
                className="text-xs text-muted-foreground hover:text-foreground font-medium flex items-center gap-1 px-3 py-1.5 rounded-md hover:bg-muted/50 transition-colors mt-2"
              >
                Collapse
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// GENERATE BUTTON (+ tab)
// =============================================================================

function GeneratePopover({
  taskId,
  taskTitle,
  artifactHints,
  onGenerated,
}: {
  taskId: string
  taskTitle: string
  artifactHints?: Array<{ type: string; title: string }>
  onGenerated: () => void
}) {
  const [generating, setGenerating] = useState<string | null>(null)

  const generate = async (type: string, title: string) => {
    setGenerating(title)
    try {
      await api.generateArtifactAI(taskId, {
        artifact_type: type as 'document' | 'spreadsheet' | 'checklist' | 'email' | 'code',
        title,
      })
      toast.success(`Generated: ${title}`)
      onGenerated()
    } catch {
      toast.error('Failed to generate')
    } finally {
      setGenerating(null)
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button className={cn(
          'flex items-center gap-1 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap flex-shrink-0',
          'border-transparent text-muted-foreground hover:text-foreground hover:border-border'
        )}>
          <PlusIcon size={12} />
          <span>Generate</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0" align="end">
        <div className="px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">Generate artifact</span>
        </div>
        <Separator />
        <div className="p-1">
          {artifactHints?.map((hint, i) => (
            <button
              key={i}
              disabled={generating === hint.title}
              onClick={() => generate(hint.type, hint.title)}
              className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors disabled:opacity-50"
            >
              <SparkIcon size={12} className="mr-2 text-primary flex-shrink-0" />
              <span className="flex-1 text-left truncate">{hint.title}</span>
              <Badge variant="secondary" className="text-[10px] ml-2">{hint.type}</Badge>
            </button>
          ))}
          {artifactHints && artifactHints.length > 0 && <Separator className="my-1" />}
          {(['document', 'spreadsheet', 'checklist', 'email', 'code'] as const).map(type => (
            <button
              key={type}
              disabled={generating !== null}
              onClick={() => generate(type, `${taskTitle} - ${type.charAt(0).toUpperCase() + type.slice(1)}`)}
              className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors capitalize disabled:opacity-50"
            >
              {type}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

interface ArtifactCanvasProps {
  artifacts: Artifact[]
  taskId: string
  taskTitle: string
  artifactHints?: Array<{ type: string; title: string }>
  onArtifactGenerated?: () => void
}

export function ArtifactCanvas({
  artifacts,
  taskId,
  taskTitle,
  artifactHints,
  onArtifactGenerated,
}: ArtifactCanvasProps) {
  const [activeIndex, setActiveIndex] = useState(0)
  const tabsRef = useRef<HTMLDivElement>(null)

  // Reset active index when artifacts change
  useEffect(() => {
    if (activeIndex >= artifacts.length && artifacts.length > 0) {
      setActiveIndex(artifacts.length - 1)
    }
  }, [artifacts.length, activeIndex])

  // Auto-select newly added artifact
  useEffect(() => {
    if (artifacts.length > 0) {
      setActiveIndex(artifacts.length - 1)
    }
  }, [artifacts.length])

  const activeArtifact = artifacts[activeIndex]

  // Empty state
  if (artifacts.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-muted/20 py-6 px-4 flex flex-col items-center gap-3">
        <p className="text-sm text-muted-foreground">No artifacts yet</p>
        {taskId && (
          <GeneratePopover
            taskId={taskId}
            taskTitle={taskTitle}
            artifactHints={artifactHints}
            onGenerated={() => onArtifactGenerated?.()}
          />
        )}
      </div>
    )
  }

  return (
    <div className="min-w-0">
      {/* Tab bar */}
      <div className="flex items-center border-b border-border overflow-x-auto min-w-0" ref={tabsRef}>
        <div className="flex items-center flex-1 min-w-0">
          {artifacts.map((artifact, i) => (
            <ArtifactTab
              key={artifact.id}
              artifact={artifact}
              isActive={i === activeIndex}
              onClick={() => setActiveIndex(i)}
            />
          ))}
        </div>
        {taskId && (
          <GeneratePopover
            taskId={taskId}
            taskTitle={taskTitle}
            artifactHints={artifactHints}
            onGenerated={() => onArtifactGenerated?.()}
          />
        )}
      </div>

      {/* Active artifact — inline viewer */}
      {activeArtifact && (
        <div className="mt-3 min-w-0">
          <InlineArtifactViewer key={activeArtifact.id} artifact={activeArtifact} />
        </div>
      )}
    </div>
  )
}
