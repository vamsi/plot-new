// =============================================================================
// CREATE AGENT DIALOG — Modal for creating a new agent
// =============================================================================

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { EmojiPickerPopover } from '@/components/emoji-picker-popover'
import { useAgentStore } from '@/stores/agent-store'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import { Search } from 'lucide-react'
import type { Plot } from '@/types'

interface CreateAgentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultPlotId?: string
}

export function CreateAgentDialog({ open, onOpenChange, defaultPlotId }: CreateAgentDialogProps) {
  const navigate = useNavigate()
  const createAgent = useAgentStore((s) => s.createAgent)
  const { plots, fetchPlots } = usePlotLibraryStore()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState('\u{1f916}')
  const [allPlots, setAllPlots] = useState(!defaultPlotId)
  const [selectedPlotIds, setSelectedPlotIds] = useState<string[]>(defaultPlotId ? [defaultPlotId] : [])
  const [plotSearch, setPlotSearch] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (open && plots.length === 0) {
      fetchPlots({ lifecycle: 'active' })
    }
  }, [open, plots.length, fetchPlots])

  useEffect(() => {
    if (defaultPlotId) {
      setAllPlots(false)
      setSelectedPlotIds((prev) =>
        prev.includes(defaultPlotId) ? prev : [defaultPlotId]
      )
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- only reset when defaultPlotId changes, not on selectedPlotIds
  }, [defaultPlotId])

  const filteredPlots = useMemo(() => {
    if (!plotSearch.trim()) return plots
    const q = plotSearch.toLowerCase()
    return plots.filter((p: Plot) => p.name.toLowerCase().includes(q))
  }, [plots, plotSearch])

  const togglePlot = useCallback((plotId: string) => {
    setSelectedPlotIds((prev) =>
      prev.includes(plotId) ? prev.filter((id) => id !== plotId) : [...prev, plotId]
    )
  }, [])

  const handleAllPlotsToggle = useCallback(() => {
    setAllPlots((prev) => {
      if (!prev) {
        // Switching to "all plots" — clear specific selections
        setSelectedPlotIds([])
      }
      return !prev
    })
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    if (!allPlots && selectedPlotIds.length === 0) {
      toast.error('Select at least one plot or choose "All plots"')
      return
    }

    setCreating(true)
    const agent = await createAgent({
      name: name.trim(),
      description: description.trim() || undefined,
      icon: icon || undefined,
      plot_ids: allPlots ? undefined : selectedPlotIds,
    })
    setCreating(false)

    if (agent) {
      onOpenChange(false)
      setName('')
      setDescription('')
      setIcon('\u{1f916}')
      setAllPlots(true)
      setSelectedPlotIds([])
      setPlotSearch('')
      navigate(`/agents/${agent.id}`)
    } else {
      toast.error('Failed to create agent')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>New Agent</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 overflow-y-auto min-h-0">
          {/* Icon + Name */}
          <div className="flex gap-3 items-end">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Icon</label>
              <div className="flex items-center justify-center w-10 h-10 rounded-lg border border-input bg-background">
                <EmojiPickerPopover
                  value={icon}
                  onChange={setIcon}
                  size="sm"
                />
              </div>
            </div>
            <div className="space-y-1.5 flex-1">
              <label className="text-sm font-medium">Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bug Triage Bot"
                required
                maxLength={200}
                autoFocus
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Description</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this agent do?"
              maxLength={1000}
            />
          </div>

          {/* Plots */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Plots</label>

            {/* All plots toggle */}
            <button
              type="button"
              onClick={handleAllPlotsToggle}
              className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-muted cursor-pointer w-full text-left border border-input"
            >
              <div
                className={cn(
                  'w-4 h-4 rounded-sm border flex items-center justify-center flex-shrink-0 transition-colors',
                  allPlots ? 'bg-primary border-primary' : 'border-muted-foreground/30'
                )}
              >
                {allPlots && (
                  <svg width="10" height="10" viewBox="0 0 12 12" fill="none" className="text-primary-foreground">
                    <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="font-medium">All plots</span>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Includes any plots you create in the future
                </p>
              </div>
            </button>

            {/* Specific plots list */}
            {!allPlots && (
              <div className="rounded-md border border-input overflow-hidden">
                {/* Search */}
                {plots.length > 5 && (
                  <div className="relative border-b border-input">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
                    <input
                      type="text"
                      value={plotSearch}
                      onChange={(e) => setPlotSearch(e.target.value)}
                      placeholder="Search plots..."
                      className="w-full pl-8 pr-3 py-2 text-sm bg-transparent outline-none placeholder:text-muted-foreground"
                    />
                  </div>
                )}

                <div className="max-h-40 overflow-y-auto p-1 space-y-0.5">
                  {filteredPlots.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-3 text-center">
                      {plotSearch ? 'No plots match your search' : 'No plots available'}
                    </p>
                  ) : (
                    filteredPlots.map((p: Plot) => (
                      <button
                        type="button"
                        key={p.id}
                        onClick={() => togglePlot(p.id)}
                        className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted cursor-pointer w-full text-left"
                      >
                        <div
                          className={cn(
                            'w-3.5 h-3.5 rounded-sm border flex items-center justify-center flex-shrink-0 transition-colors',
                            selectedPlotIds.includes(p.id)
                              ? 'bg-primary border-primary'
                              : 'border-muted-foreground/30'
                          )}
                        >
                          {selectedPlotIds.includes(p.id) && (
                            <svg width="8" height="8" viewBox="0 0 12 12" fill="none" className="text-primary-foreground">
                              <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                          )}
                        </div>
                        <span className="truncate">
                          {p.icon ? `${p.icon} ` : ''}{p.name}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              {allPlots
                ? 'This agent can work on all your plots, including new ones.'
                : selectedPlotIds.length === 0
                  ? 'Select at least one plot'
                  : `${selectedPlotIds.length} plot${selectedPlotIds.length !== 1 ? 's' : ''} selected`}
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim() || creating || (!allPlots && selectedPlotIds.length === 0)}>
              {creating ? 'Creating...' : 'Create Agent'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
