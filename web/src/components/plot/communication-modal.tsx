// =============================================================================
// COMMUNICATION MODAL
// Displays AI-generated communication output with copy/download actions
// =============================================================================

import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { CopyIcon, DownloadIcon } from '@/components/icons'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import type { CommunicationOutput } from '@/types'
import { Loader2 } from 'lucide-react'

interface CommunicationModalProps {
  open: boolean
  onClose: () => void
  result: CommunicationOutput | null
  loading: boolean
  error?: string | null
}

export function CommunicationModal({ open, onClose, result, loading, error }: CommunicationModalProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    if (!result) return
    await navigator.clipboard.writeText(result.content)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownload = () => {
    if (!result) return
    const blob = new Blob([result.content], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${result.title.replace(/\s+/g, '-').toLowerCase()}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {result?.title || 'Generating...'}
            {result?.audience && (
              <Badge variant="outline" className="text-xs font-normal">
                For: {result.audience}
              </Badge>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto min-h-0">
          {loading && (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
              <span className="text-sm text-muted-foreground ml-2">Generating communication...</span>
            </div>
          )}

          {error && (
            <div className="text-sm text-destructive p-4 rounded-lg bg-destructive/5 border border-destructive/20">
              {error}
            </div>
          )}

          {result && !loading && (
            <div className="space-y-4">
              {/* Key Points */}
              {result.key_points.length > 0 && (
                <div className="bg-muted/30 rounded-lg p-3">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Key Points</span>
                  <ul className="mt-1.5 space-y-1">
                    {result.key_points.map((point, i) => (
                      <li key={i} className="text-sm text-foreground flex items-start gap-2">
                        <span className="text-primary flex-shrink-0 mt-0.5">&#8226;</span>
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Content */}
              <div className="text-sm text-foreground leading-relaxed prose prose-sm dark:prose-invert max-w-none">
                <MarkdownMessage content={result.content} />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {result && !loading && (
          <div className="flex items-center gap-2 pt-4 border-t border-border">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={handleCopy}>
              <CopyIcon size={14} />
              {copied ? 'Copied!' : 'Copy to Clipboard'}
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={handleDownload}>
              <DownloadIcon size={14} />
              Download
            </Button>
            <div className="flex-1" />
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
