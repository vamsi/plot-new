import { ExpandIcon, CopyIcon, TextIcon, SaveIcon } from '@/components/icons'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { stripMarkdown } from './types'

interface MessageActionsProps {
  content: string
  taskId: string
  onExpand?: () => void
  onTaskUpdated?: () => void
  onArtifactCreated?: () => void
}

export function MessageActions({ content, taskId, onExpand, onTaskUpdated, onArtifactCreated }: MessageActionsProps) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      toast.success('Copied!')
    } catch {
      toast.error('Failed to copy')
    }
  }

  const handleUseAsDescription = async () => {
    try {
      await api.updateTask(taskId, { description: content })
      onTaskUpdated?.()
      toast.success('Description updated')
    } catch {
      toast.error('Failed to update description')
    }
  }

  const handleSaveAsArtifact = async () => {
    const title = stripMarkdown(content.split('\n')[0]).slice(0, 80) || 'Untitled'
    try {
      await api.createArtifact(taskId, {
        title,
        artifact_type: 'document',
        content: { body: content },
        type_label: 'Document',
        type_color: '#3B82F6',
        icon: 'file-text',
      })
      onArtifactCreated?.()
      toast.success('Saved as artifact')
    } catch {
      toast.error('Failed to save artifact')
    }
  }

  return (
    <div className="flex items-center gap-0.5">
      <button
        onClick={onExpand}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Expand"
      >
        <ExpandIcon size={13} />
      </button>
      <button
        onClick={handleCopy}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Copy"
      >
        <CopyIcon size={13} />
      </button>
      <button
        onClick={handleUseAsDescription}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Use as description"
      >
        <TextIcon size={13} />
      </button>
      <button
        onClick={handleSaveAsArtifact}
        className="p-1 rounded hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
        aria-label="Save as artifact"
      >
        <SaveIcon size={13} />
      </button>
    </div>
  )
}
