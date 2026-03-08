import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Search, Plus, Loader2 } from 'lucide-react'
import { api } from '@/lib/api'
import { useSpaceStore } from '@/stores/space-store'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { Plot, Space } from '@/types'

interface AddPlotDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  space: Space
  sectionId?: string | null
}

export function AddPlotDialog({ open, onOpenChange, space, sectionId }: AddPlotDialogProps) {
  const navigate = useNavigate()
  const addPlot = useSpaceStore((s) => s.addPlot)
  const [search, setSearch] = useState('')
  const [plots, setPlots] = useState<Plot[]>([])
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)

  // Get all plot IDs already in the space
  const existingPlotIds = new Set([
    ...space.unsectioned_plots.map((p) => p.plot_id),
    ...space.sections.flatMap((s) => s.plots.map((p) => p.plot_id)),
  ])

  useEffect(() => {
    if (open) {
      setSearch('')
      setAdding(null)
      setLoading(true)
      // Fetch all plots in pages (API max is 100 per request)
      const fetchAll = async () => {
        let all: Plot[] = []
        let offset = 0
        const pageSize = 100
        try {
          while (true) {
            const data = await api.getPlots({ limit: pageSize, offset })
            all = all.concat(data.items)
            if (all.length >= data.total || data.items.length < pageSize) break
            offset += pageSize
          }
          setPlots(all)
        } catch {
          setPlots([])
        } finally {
          setLoading(false)
        }
      }
      fetchAll()
    }
  }, [open])

  const filtered = plots.filter((p) => {
    if (existingPlotIds.has(p.id)) return false
    if (!search.trim()) return true
    return p.name.toLowerCase().includes(search.toLowerCase())
  })

  const handleAdd = async (plotId: string) => {
    if (adding) return
    setAdding(plotId)
    try {
      await addPlot(space.id, plotId, sectionId || undefined)
      toast.success('Plot added to space')
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add plot')
      setAdding(null)
    }
  }

  const handleCreateNew = () => {
    onOpenChange(false)
    navigate('/new')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-0">
          <DialogTitle>Add a plot</DialogTitle>
        </DialogHeader>

        {/* Search */}
        <div className="px-5 pt-3 pb-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search your plots..."
              className="pl-9"
              autoFocus
            />
          </div>
        </div>

        {/* List */}
        <div className="max-h-[360px] overflow-y-auto px-2 py-1">
          {loading && (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="py-12 text-center text-sm text-muted-foreground">
              {search ? 'No matching plots' : plots.length === 0 ? 'No plots found' : 'All your plots are already in this space'}
            </div>
          )}
          {!loading && filtered.map((plot) => (
            <button
              key={plot.id}
              onClick={() => handleAdd(plot.id)}
              disabled={adding !== null}
              className="flex items-center gap-3 w-full px-3 py-2.5 rounded-lg hover:bg-accent transition-colors text-left disabled:opacity-50"
            >
              <span className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center shrink-0">
                {plot.icon ? (
                  <span className="text-sm">{plot.icon}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">{plot.name.charAt(0)}</span>
                )}
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-foreground truncate">{plot.name}</div>
                {plot.description && (
                  <div className="text-xs text-muted-foreground truncate">{plot.description}</div>
                )}
              </div>
              <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{plot.total_tasks} tasks</span>
              {adding === plot.id && (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground shrink-0" />
              )}
            </button>
          ))}
        </div>

        {/* Footer */}
        <div className="border-t border-border px-5 py-3">
          <button
            onClick={handleCreateNew}
            className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          >
            <Plus className="w-4 h-4" />
            Create new plot
          </button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
