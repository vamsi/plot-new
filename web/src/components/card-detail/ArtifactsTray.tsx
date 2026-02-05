// =============================================================================
// ARTIFACTS TRAY COMPONENT
// Collapsible right sidebar for viewing and generating artifacts
// =============================================================================

import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { SparkIcon, CopyIcon, DownloadIcon } from '@/components/icons'
import { TablePreview, ChecklistPreview, DocumentPreview } from '@/components/artifacts'
import { cn } from '@/lib/utils'
import { ARTIFACT_ICONS } from '@/constants'
import type { Artifact } from '@/data'

// =============================================================================
// PROPS
// =============================================================================

interface ArtifactsTrayProps {
  artifacts: Artifact[]
  activeArtifactId: string | null
  onArtifactSelect: (id: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ArtifactsTray({ artifacts, activeArtifactId, onArtifactSelect }: ArtifactsTrayProps) {
  const activeArtifact = artifacts.find((a) => a.id === activeArtifactId)

  return (
    <aside className="w-96 border-l border-border flex flex-col bg-card/30">
      {/* Header */}
      <div className="h-11 px-4 flex items-center justify-between border-b border-border">
        <span className="text-sm font-medium text-foreground">Artifacts</span>
        {activeArtifact && (
          <div className="flex gap-1">
            <Button variant="ghost" size="icon-sm">
              <CopyIcon size={14} />
            </Button>
            <Button variant="ghost" size="icon-sm">
              <DownloadIcon size={14} />
            </Button>
          </div>
        )}
      </div>

      {/* Artifact Tabs */}
      <div className="px-3 py-2.5 border-b border-border flex gap-2 flex-wrap">
        {artifacts.map((artifact) => {
          const Icon = ARTIFACT_ICONS[artifact.type]
          return (
            <button
              key={artifact.id}
              onClick={() => onArtifactSelect(artifact.id)}
              className={cn(
                'flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors',
                activeArtifactId === artifact.id
                  ? 'border-primary/50 bg-primary/5'
                  : 'border-border hover:border-primary/30'
              )}
            >
              <Icon size={12} style={{ color: artifact.color }} />
              <span className="font-medium">{artifact.title}</span>
            </button>
          )
        })}
      </div>

      {/* Preview */}
      <ScrollArea className="flex-1">
        {activeArtifact?.preview && (
          <div>
            {activeArtifact.preview.type === 'table' && <TablePreview data={activeArtifact.preview} />}
            {activeArtifact.preview.type === 'checklist' && <ChecklistPreview data={activeArtifact.preview} />}
            {activeArtifact.preview.type === 'document' && <DocumentPreview data={activeArtifact.preview} />}
          </div>
        )}
      </ScrollArea>

      {/* Generate Button */}
      <div className="p-3 border-t border-border">
        <button className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-primary/5 border border-primary/20 hover:bg-primary/10 text-sm font-medium text-primary transition-colors">
          <SparkIcon size={14} />
          Generate artifact
        </button>
      </div>
    </aside>
  )
}
