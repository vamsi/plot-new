// =============================================================================
// SHARE DIALOG COMPONENT
// Dialog for creating and managing public share links for plans
// =============================================================================

import { useState, useEffect } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X, Link2, Copy, Check, Eye, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { PlanShare } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planId: string
  planName: string
  workspaceSlug: string
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ShareDialog({
  open,
  onOpenChange,
  planId,
  planName,
  workspaceSlug,
}: ShareDialogProps) {
  const [share, setShare] = useState<PlanShare | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Fetch existing share when dialog opens
  useEffect(() => {
    if (open) {
      fetchShare()
    }
  }, [open, planId, workspaceSlug])

  const fetchShare = async () => {
    try {
      setIsLoading(true)
      setError(null)
      const existingShare = await api.getShare(workspaceSlug, planId)
      setShare(existingShare)
    } catch (err) {
      console.error('Failed to fetch share:', err)
      setError('Failed to load share settings')
    } finally {
      setIsLoading(false)
    }
  }

  const createShare = async () => {
    try {
      setIsLoading(true)
      setError(null)
      const newShare = await api.createShare(workspaceSlug, planId)
      setShare(newShare)
    } catch (err) {
      console.error('Failed to create share:', err)
      setError('Failed to create share link')
    } finally {
      setIsLoading(false)
    }
  }

  const revokeShare = async () => {
    try {
      setIsLoading(true)
      setError(null)
      await api.deleteShare(workspaceSlug, planId)
      setShare(null)
    } catch (err) {
      console.error('Failed to revoke share:', err)
      setError('Failed to revoke share link')
    } finally {
      setIsLoading(false)
    }
  }

  const copyLink = async () => {
    if (!share) return
    const shareUrl = `${window.location.origin}/share/${share.token}`
    try {
      await navigator.clipboard.writeText(shareUrl)
      setIsCopied(true)
      setTimeout(() => setIsCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  const shareUrl = share ? `${window.location.origin}/share/${share.token}` : ''

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md bg-popover border border-border rounded-xl shadow-2xl z-50 p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <Dialog.Title className="text-lg font-semibold">
              Share Plan
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                className="p-1 rounded-md hover:bg-muted transition-colors"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <Dialog.Description className="text-sm text-muted-foreground mb-6">
            Share "{planName}" with anyone using a public link. They'll be able to view the plan and cards in read-only mode.
          </Dialog.Description>

          {/* Content */}
          {isLoading && !share ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : share ? (
            <div className="space-y-4">
              {/* Share Link */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Share Link</label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-muted rounded-lg text-sm overflow-hidden">
                    <Link2 className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                    <span className="truncate text-muted-foreground">{shareUrl}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={copyLink}
                    aria-label={isCopied ? 'Copied!' : 'Copy link'}
                  >
                    {isCopied ? (
                      <Check className="w-4 h-4 text-green-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>

              {/* View Count */}
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Eye className="w-4 h-4" />
                <span>{share.view_count} {share.view_count === 1 ? 'view' : 'views'}</span>
              </div>

              {/* Revoke Button */}
              <div className="pt-4 border-t border-border">
                <Button
                  variant="outline"
                  className="w-full text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={revokeShare}
                  disabled={isLoading}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Stop Sharing
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="text-center py-6">
                <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
                  <Link2 className="w-6 h-6 text-muted-foreground" />
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                  This plan is not shared yet. Create a public link to share it with others.
                </p>
                <Button onClick={createShare} disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4 mr-2" />
                      Create Share Link
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="mt-4 p-3 bg-destructive/10 text-destructive text-sm rounded-lg">
              {error}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
