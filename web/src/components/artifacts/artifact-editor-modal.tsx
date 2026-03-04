// =============================================================================
// ARTIFACT EDITOR MODAL
// Full-screen modal with Preview/Write tabs for editing artifact content.
// Preview tab: type-aware structured rendering (tables, checklists, emails, etc.)
// Write tab: type-aware rich editors (editable table, checklist, code, markdown)
// =============================================================================

import { useState } from 'react'
import { Maximize2, Minimize2, X } from 'lucide-react'
import { CopyIcon } from '@/components/icons'
import { ArtifactRenderer } from './artifact-renderers'
import { ArtifactTypeEditor } from './artifact-type-editor'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { useArtifactEditor } from '@/hooks/use-artifact-editor'
import type { Artifact } from '@/types'

// =============================================================================
// COMPONENT
// =============================================================================

export function ArtifactEditorModal({ artifact, open, onClose }: { artifact: Artifact; open: boolean; onClose: () => void }) {
  const [maximized, setMaximized] = useState(false)
  const {
    rawContent,
    loading,
    editing,
    copied,
    setEditing,
    handleStructuredChange,
    handleCopy,
  } = useArtifactEditor({ artifactId: artifact.id, active: open })

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { setMaximized(false); onClose() } }}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'flex flex-col gap-0 p-0 transition-all duration-200',
          maximized
            ? 'sm:max-w-[calc(100vw-2rem)] h-[calc(100vh-2rem)]'
            : 'sm:max-w-4xl h-[85vh]'
        )}
      >
        {/* Title bar with type badge + window controls */}
        <div className="px-5 pt-4 pb-3 flex items-center gap-3">
          <DialogTitle className="text-base font-semibold truncate">{artifact.title}</DialogTitle>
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

          {/* Window controls — pushed to right */}
          <div className="ml-auto flex items-center gap-0.5 flex-shrink-0">
            <button
              onClick={() => setMaximized(m => !m)}
              className="rounded-sm p-1.5 opacity-70 hover:opacity-100 transition-opacity text-foreground"
              title={maximized ? 'Restore' : 'Maximize'}
              aria-label={maximized ? 'Restore window size' : 'Maximize window'}
            >
              {maximized ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            </button>
            <button
              onClick={() => { setMaximized(false); onClose() }}
              className="rounded-sm p-1.5 opacity-70 hover:opacity-100 transition-opacity text-foreground"
              title="Close"
              aria-label="Close dialog"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* GitHub-style tab bar — Preview first, Write second */}
        <div className="px-5 flex items-center justify-between border-b border-border">
          <div className="flex gap-0">
            <button
              onClick={() => setEditing(false)}
              className={cn(
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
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
                'px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors',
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
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors px-2 py-1 rounded-md hover:bg-muted mb-1"
          >
            <CopyIcon size={12} />
            {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>

        {/* Content area */}
        <div className="flex-1 overflow-y-auto px-5 py-4 min-h-[300px]">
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
            <div className="text-sm leading-relaxed min-h-[280px]">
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
      </DialogContent>
    </Dialog>
  )
}
