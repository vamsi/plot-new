import { useState, useRef, useEffect, useCallback } from 'react'
import { Plus } from 'lucide-react'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { usePlotConfigStore } from '@/stores/plot-config-store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { PHASE_COLORS } from '@/components/plot-views/shared'
import { PhaseRow } from './phase-row'

export function PhasesSection({ plotId }: { plotId: string }) {
  const { currentPlot, tasks } = useActivePlotStore()
  const { createPhase, updatePhase, deletePhase, reorderPhases } = usePlotConfigStore()

  const phases = [...(currentPlot?.phases || [])].sort((a, b) => a.order - b.order)

  // Add phase form
  const [newPhaseName, setNewPhaseName] = useState('')
  const [isAdding, setIsAdding] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const addInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (showAddForm) addInputRef.current?.focus()
  }, [showAddForm])

  const handleAddPhase = async () => {
    const trimmed = newPhaseName.trim()
    if (!trimmed) return
    setIsAdding(true)
    const slug = trimmed.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
    await createPhase(plotId, {
      name: trimmed,
      slug,
      order: phases.length,
      color: PHASE_COLORS[phases.length % PHASE_COLORS.length],
    })
    setNewPhaseName('')
    setIsAdding(false)
    addInputRef.current?.focus()
  }

  const handleMove = useCallback(async (index: number, direction: -1 | 1) => {
    const newIndex = index + direction
    if (newIndex < 0 || newIndex >= phases.length) return
    const reordered = [...phases]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(newIndex, 0, moved)
    const items = reordered.map((p, i) => ({ id: p.id, order: i }))
    await reorderPhases(plotId, items)
  }, [phases, plotId, reorderPhases])

  return (
    <div className="p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold">Phases</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage the phases of your plot. Phases organize tasks into columns on the board.
        </p>
      </div>

      <Separator />

      {/* Phase list */}
      {phases.length > 0 ? (
        <div className="rounded-lg border border-border overflow-hidden">
          {phases.map((phase, index) => (
            <PhaseRow
              key={phase.id}
              phase={phase}
              index={index}
              total={phases.length}
              tasks={tasks}
              onUpdate={updatePhase}
              onDelete={deletePhase}
              onMove={handleMove}
              isLast={index === phases.length - 1}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-8 text-center">
          <p className="text-sm text-muted-foreground">No phases yet</p>
          <p className="text-xs text-muted-foreground mt-1">Add a phase to organize your plot into columns</p>
        </div>
      )}

      {/* Add phase */}
      {showAddForm ? (
        <div className="flex items-center gap-2">
          <div className="size-3 rounded-full flex-shrink-0 ml-3" style={{ backgroundColor: PHASE_COLORS[phases.length % PHASE_COLORS.length] }} />
          <Input
            ref={addInputRef}
            value={newPhaseName}
            onChange={(e) => setNewPhaseName(e.target.value)}
            placeholder="Phase name"
            className="h-8 text-sm"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddPhase()
              if (e.key === 'Escape') {
                setShowAddForm(false)
                setNewPhaseName('')
              }
            }}
          />
          <Button size="sm" onClick={handleAddPhase} disabled={isAdding || !newPhaseName.trim()}>
            {isAdding ? 'Adding...' : 'Add'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setShowAddForm(false); setNewPhaseName('') }}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <button
          onClick={() => setShowAddForm(true)}
          className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors py-1"
        >
          <Plus className="size-4" />
          Add phase
        </button>
      )}
    </div>
  )
}
