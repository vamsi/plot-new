import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { X, Send, Loader } from 'lucide-react'
import { useSpaceStore } from '@/stores/space-store'
import { toast } from 'sonner'

interface ShareSpaceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  spaceId: string
}

export function ShareSpaceDialog({ open, onOpenChange, spaceId }: ShareSpaceDialogProps) {
  const {
    collaborators,
    collaboratorsLoading,
    fetchCollaborators,
    addCollaborator,
    updateCollaborator,
    removeCollaborator,
  } = useSpaceStore()

  const [email, setEmail] = useState('')
  const [role, setRole] = useState('editor')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (open) {
      fetchCollaborators(spaceId)
    }
  }, [open, spaceId, fetchCollaborators])

  const handleInvite = async () => {
    if (!email.trim()) return
    setSending(true)
    try {
      await addCollaborator(spaceId, email.trim(), role)
      setEmail('')
      toast.success('Invite sent')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send invite')
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share Space</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* Invite row */}
          <div className="flex gap-2">
            <Input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="flex-1"
              onKeyDown={(e) => e.key === 'Enter' && handleInvite()}
            />
            <Select value={role} onChange={(e) => setRole(e.target.value)} className="w-32">
              <option value="editor">Can edit</option>
              <option value="viewer">Can view</option>
            </Select>
            <Button size="icon" onClick={handleInvite} disabled={!email.trim() || sending}>
              {sending ? <Loader className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </Button>
          </div>

          {/* People with access */}
          <div>
            <h4 className="text-sm font-medium text-muted-foreground mb-2">People with access</h4>
            {collaboratorsLoading ? (
              <div className="py-4 text-center text-sm text-muted-foreground">Loading...</div>
            ) : collaborators.length === 0 ? (
              <div className="py-4 text-center text-sm text-muted-foreground">No collaborators yet</div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {collaborators.map((collab) => (
                  <div key={collab.id} className="flex items-center gap-3 py-1.5">
                    <Avatar className="w-7 h-7">
                      <AvatarImage src={collab.user?.avatar_url || undefined} />
                      <AvatarFallback className="text-xs">
                        {(collab.user?.full_name || collab.email)?.[0]?.toUpperCase() || '?'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-foreground truncate">
                        {collab.user?.full_name || collab.email}
                      </div>
                      {collab.is_pending && (
                        <div className="text-xs text-muted-foreground">Pending invite</div>
                      )}
                    </div>
                    <Select
                      value={collab.role}
                      onChange={(e) => updateCollaborator(spaceId, collab.id, e.target.value)}
                      className="w-28 h-8 text-xs"
                    >
                      <option value="editor">Can edit</option>
                      <option value="viewer">Can view</option>
                    </Select>
                    <button
                      onClick={() => removeCollaborator(spaceId, collab.id)}
                      className="w-6 h-6 flex items-center justify-center rounded-sm text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Collaborators get access to all plots in this space.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
