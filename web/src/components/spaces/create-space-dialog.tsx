import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSpaceStore } from '@/stores/space-store'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

interface CreateSpaceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const EMOJI_PICKS = ['📁', '🚀', '💡', '📊', '🎯', '🏗️', '📝', '🎨', '🔬', '🌍']

export function CreateSpaceDialog({ open, onOpenChange }: CreateSpaceDialogProps) {
  const navigate = useNavigate()
  const createSpace = useSpaceStore((s) => s.createSpace)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState<string>('')
  const [loading, setLoading] = useState(false)

  const handleCreate = async () => {
    if (!name.trim()) return
    setLoading(true)
    try {
      const space = await createSpace({
        name: name.trim(),
        description: description.trim() || undefined,
        icon: icon || undefined,
      })
      if (space) {
        onOpenChange(false)
        setName('')
        setDescription('')
        setIcon('')
        navigate(`/spaces/${space.id}`)
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create space')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create a Space</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          {/* Icon picker */}
          <div>
            <label className="text-sm font-medium text-muted-foreground mb-2 block">Icon</label>
            <div className="flex gap-1.5 flex-wrap">
              {EMOJI_PICKS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(icon === emoji ? '' : emoji)}
                  className={`w-9 h-9 rounded-lg border text-lg flex items-center justify-center transition-colors ${
                    icon === emoji ? 'border-primary bg-primary/10' : 'border-border hover:bg-accent'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground mb-1.5 block">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Q1 Campaigns"
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
            />
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground mb-1.5 block">
              Description <span className="text-muted-foreground/60">(optional)</span>
            </label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's this space for?"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleCreate} disabled={!name.trim() || loading}>
            {loading ? 'Creating...' : 'Create Space'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
