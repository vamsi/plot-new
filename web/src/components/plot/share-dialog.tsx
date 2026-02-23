// =============================================================================
// SHARE DIALOG
// =============================================================================

import { useState, useEffect, useMemo } from 'react'
import { Link2, Copy, Check, Eye, Trash2, ChevronDown, X, Globe } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuCheckboxItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotCollaborationStore } from '@/stores/plot-collaboration-store'
import type { PlotShare } from '@/types'
import type { View } from '@/components/view-toolbar'

// =============================================================================

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
  plotName: string
}

export function ShareDialog({ open, onOpenChange, plotId, plotName }: ShareDialogProps) {
  const [share, setShare] = useState<PlotShare | null>(null)
  const [loadingShare, setLoadingShare] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedBrief, setCopiedBrief] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'editor' | 'viewer'>('editor')
  const [adding, setAdding] = useState(false)

  const { currentPlot } = useActivePlotStore()
  const {
    collaborators, collaboratorsLoading,
    fetchCollaborators, addCollaborator, updateCollaborator, removeCollaborator,
  } = usePlotCollaborationStore()

  // All saved views for this plot
  const plotViews = useMemo(() => {
    if (!currentPlot?.views || !Array.isArray(currentPlot.views)) return []
    return currentPlot.views as View[]
  }, [currentPlot?.views])

  // Total shareable items = plot views (Outline is always included)
  const totalShareable = plotViews.length

  // Whether all views are shared (empty allowed_views = all)
  const allViewsShared = !share?.allowed_views || share.allowed_views.length === 0

  // Count of shared views for display
  const sharedCount = allViewsShared ? totalShareable : share!.allowed_views.length

  useEffect(() => {
    if (!open) return
    setLoadingShare(true)
    api.getShare(plotId).then(setShare).catch(() => {}).finally(() => setLoadingShare(false))
    fetchCollaborators(plotId)
  }, [open, plotId, fetchCollaborators])

  const handleInvite = async () => {
    const t = email.trim()
    if (!t) return
    setAdding(true)
    try {
      await addCollaborator(plotId, t, role)
      setEmail('')
      toast.success('Invite sent')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to invite')
    } finally {
      setAdding(false)
    }
  }

  const handleCopy = async () => {
    if (!share) return
    await navigator.clipboard.writeText(`${location.origin}/share/${share.token}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
    toast.success('Link copied')
  }

  const toggleView = async (viewId: string) => {
    if (!share) return

    const currentAllowed = share.allowed_views || []
    const isAllShared = currentAllowed.length === 0
    let next: string[]

    // Build the full set of view IDs
    const allIds = plotViews.map(v => v.id)

    if (isAllShared) {
      // Switching from "all" to "all except this one"
      next = allIds.filter(id => id !== viewId)
    } else if (currentAllowed.includes(viewId)) {
      // Deselect — but keep at least 1
      next = currentAllowed.filter(id => id !== viewId)
      if (next.length === 0) return
    } else {
      // Select this view
      next = [...currentAllowed, viewId]
    }

    // If all are selected, store empty (= all)
    if (next.length === totalShareable) {
      next = []
    }

    setShare({ ...share, allowed_views: next })
    try {
      await api.updateShare(plotId, { allowed_views: next })
    } catch {
      setShare({ ...share, allowed_views: currentAllowed })
      toast.error('Failed to update shared views')
    }
  }

  const selectAll = async () => {
    if (!share) return
    const prev = share.allowed_views
    setShare({ ...share, allowed_views: [] })
    try {
      await api.updateShare(plotId, { allowed_views: [] })
    } catch {
      setShare({ ...share, allowed_views: prev })
      toast.error('Failed to update shared views')
    }
  }

  const initials = (name?: string, addr?: string) =>
    name ? name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) : (addr || '?')[0].toUpperCase()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader className="min-w-0">
          <DialogTitle className="truncate pr-8">Share "{plotName}"</DialogTitle>
        </DialogHeader>

        {/* ── Invite ── email full-width, controls below ── */}
        <div className="space-y-2">
          <Input
            type="email"
            placeholder="Email address"
            value={email}
            onChange={e => setEmail(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleInvite()}
          />
          <div className="flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1">
                  {role === 'editor' ? 'Can edit' : 'Can view'}
                  <ChevronDown className="size-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onClick={() => setRole('editor')}>
                  Can edit {role === 'editor' && <Check className="ml-auto size-3.5" />}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setRole('viewer')}>
                  Can view {role === 'viewer' && <Check className="ml-auto size-3.5" />}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" disabled={adding || !email.trim()} loading={adding} onClick={handleInvite}>
              Send invite
            </Button>
          </div>
        </div>

        {/* ── People with access ── */}
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">People with access</p>
          {collaboratorsLoading ? (
            <div className="flex justify-center py-4">
              <div className="size-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : collaborators.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-2">Only you have access</p>
          ) : (
            <div className="space-y-0.5 max-h-[160px] overflow-y-auto">
              {collaborators.map(c => (
                <div key={c.id} className="flex items-center gap-2 py-1.5 group">
                  <div className="size-7 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    {c.user?.avatar_url
                      ? <img src={c.user.avatar_url} alt="" className="size-7 rounded-full object-cover" />
                      : <span className="text-[10px] font-semibold text-primary">{initials(c.user?.full_name, c.email)}</span>
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">
                      {c.user?.full_name || c.email}
                      {c.is_pending && <span className="ml-1.5 text-[10px] text-warning">Pending</span>}
                    </p>
                    {c.user?.full_name && <p className="text-xs text-muted-foreground truncate">{c.email}</p>}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="xs" className="capitalize text-muted-foreground gap-0.5">
                        {c.role} <ChevronDown className="!size-2.5 opacity-50" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => updateCollaborator(plotId, c.id, 'editor').then(ok => ok ? toast.success('Updated') : toast.error('Failed'))}>
                        Can edit {c.role === 'editor' && <Check className="ml-auto size-3.5" />}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => updateCollaborator(plotId, c.id, 'viewer').then(ok => ok ? toast.success('Updated') : toast.error('Failed'))}>
                        Can view {c.role === 'viewer' && <Check className="ml-auto size-3.5" />}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button
                    variant="ghost" size="icon-xs"
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                    onClick={() => removeCollaborator(plotId, c.id).then(ok => ok ? toast.success('Removed') : toast.error('Failed'))}
                  >
                    <X />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <Separator />

        {/* ── Public link ── */}
        <div>
          <p className="text-xs text-muted-foreground mb-2">Public link</p>
          {loadingShare ? (
            <div className="flex justify-center py-3">
              <div className="size-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : share ? (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <p className="text-xs text-muted-foreground truncate select-all flex-1">
                  {location.origin}/share/{share.token}
                </p>
                <a
                  href={`${location.origin}/brief/${share.token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-primary hover:underline flex-shrink-0"
                >
                  Plan Brief
                </a>
              </div>

              {/* Shared views dropdown */}
              {totalShareable > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1.5">Shared content</p>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="gap-1.5 w-full justify-between">
                        <span className="truncate text-left">
                          {allViewsShared
                            ? `Everything (${totalShareable})`
                            : `${sharedCount} of ${totalShareable} items`
                          }
                        </span>
                        <ChevronDown className="size-3 opacity-60 shrink-0" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-[var(--radix-dropdown-menu-trigger-width)] max-h-[240px] overflow-y-auto">
                      {!allViewsShared && (
                        <>
                          <DropdownMenuItem onClick={selectAll}>
                            <Check className="size-3.5 mr-1.5" />
                            Select all
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                        </>
                      )}
                      {plotViews.map(view => {
                        const checked = allViewsShared || share.allowed_views.includes(view.id)
                        return (
                          <DropdownMenuCheckboxItem
                            key={view.id}
                            checked={checked}
                            onCheckedChange={() => toggleView(view.id)}
                            onSelect={e => e.preventDefault()}
                          >
                            {view.name}
                          </DropdownMenuCheckboxItem>
                        )
                      })}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              )}

              {/* List in Explore gallery toggle */}
              <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
                <div className="flex items-center gap-2">
                  <Globe className="size-3.5 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">List in Explore gallery</span>
                </div>
                <button
                  role="switch"
                  aria-checked={share.is_listed}
                  onClick={async () => {
                    const prev = share.is_listed
                    setShare({ ...share, is_listed: !prev })
                    try {
                      await api.updateShare(plotId, { is_listed: !prev })
                    } catch {
                      setShare({ ...share, is_listed: prev })
                      toast.error('Failed to update gallery listing')
                    }
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent transition-colors ${
                    share.is_listed ? 'bg-primary' : 'bg-muted'
                  }`}
                >
                  <span className={`pointer-events-none block size-4 rounded-full bg-background shadow-sm transition-transform ${
                    share.is_listed ? 'translate-x-4' : 'translate-x-0'
                  }`} />
                </button>
              </label>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="gap-1.5" onClick={handleCopy}>
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copied' : 'Copy link'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  onClick={async () => {
                    if (!share) return
                    await navigator.clipboard.writeText(`${location.origin}/brief/${share.token}`)
                    setCopiedBrief(true)
                    setTimeout(() => setCopiedBrief(false), 2000)
                    toast.success('Brief link copied')
                  }}
                >
                  {copiedBrief ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copiedBrief ? 'Copied' : 'Brief link'}
                </Button>
                <button
                  onClick={async () => {
                    setLoadingShare(true)
                    try { await api.deleteShare(plotId); setShare(null); toast.success('Link revoked') }
                    catch { toast.error('Failed') }
                    finally { setLoadingShare(false) }
                  }}
                  className="flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors"
                >
                  <Trash2 className="size-3" /> Remove
                </button>
                <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground">
                  <Eye className="size-3.5" /> {share.view_count}
                </span>
              </div>
            </div>
          ) : (
            <Button
              variant="outline" size="sm" className="gap-1.5"
              disabled={loadingShare}
              onClick={async () => {
                setLoadingShare(true)
                try { setShare(await api.createShare(plotId)); toast.success('Link created') }
                catch { toast.error('Failed') }
                finally { setLoadingShare(false) }
              }}
            >
              <Link2 className="size-3.5" /> Create public link
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
