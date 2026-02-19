import { useState } from 'react'
import { useActivePlotStore } from '@/stores/active-plot-store'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

export function GeneralSection({ plotId }: { plotId: string }) {
  const { currentPlot, updatePlot } = useActivePlotStore()
  const [name, setName] = useState(currentPlot?.name || '')
  const [description, setDescription] = useState(currentPlot?.description || '')
  const [isSaving, setIsSaving] = useState(false)
  const [notesEnabled, setNotesEnabled] = useState(
    !!((currentPlot?.settings as Record<string, unknown> | undefined)?.outline_notes_enabled ?? (currentPlot?.settings as Record<string, unknown> | undefined)?.overview_enabled)
  )
  const [isTogglingNotes, setIsTogglingNotes] = useState(false)

  const isDirty = name !== (currentPlot?.name || '') || description !== (currentPlot?.description || '')

  const handleSave = async () => {
    if (!isDirty) return
    setIsSaving(true)
    await updatePlot(plotId, { name, description })
    setIsSaving(false)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 space-y-5 flex-1">
        <div>
          <h3 className="text-lg font-semibold">General</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Basic plot information</p>
        </div>

        <Separator />

        <div className="space-y-1.5">
          <label htmlFor="plot-name" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Name
          </label>
          <Input
            id="plot-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Plot name"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="plot-description" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Description
          </label>
          <textarea
            id="plot-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            className={cn(
              'border-input dark:bg-input/30 w-full min-w-0 rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground resize-none',
              'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'
            )}
            placeholder="What is this plot about?"
          />
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium">Outline notes</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Show an editable notes section at the bottom of the Outline tab
            </p>
          </div>
          <button
            role="switch"
            aria-checked={notesEnabled}
            disabled={isTogglingNotes}
            onClick={async () => {
              const next = !notesEnabled
              setIsTogglingNotes(true)
              setNotesEnabled(next)
              const currentSettings = (currentPlot?.settings as Record<string, unknown>) || {}
              const newSettings = { ...currentSettings, outline_notes_enabled: next }
              // Optimistic update — bypass store.updatePlot to avoid isLoading flicker
              if (currentPlot) {
                useActivePlotStore.getState().setCurrentPlot({ ...currentPlot, settings: newSettings })
              }
              try {
                await api.updatePlot(plotId, { settings: newSettings })
              } catch {
                // Revert on failure
                setNotesEnabled(!next)
                if (currentPlot) {
                  useActivePlotStore.getState().setCurrentPlot({ ...currentPlot, settings: currentSettings })
                }
              }
              setIsTogglingNotes(false)
            }}
            className={cn(
              'relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out cursor-pointer disabled:opacity-50',
              notesEnabled ? 'bg-primary' : 'bg-muted-foreground/30'
            )}
          >
            <span
              className={cn(
                'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transform transition-transform duration-200 ease-in-out',
                notesEnabled ? 'translate-x-4' : 'translate-x-0'
              )}
            />
          </button>
        </div>
      </div>

      {/* Sticky save bar */}
      {isDirty && (
        <div className="border-t border-border px-6 py-3 flex items-center justify-between bg-muted/30">
          <p className="text-xs text-muted-foreground">You have unsaved changes</p>
          <Button size="sm" onClick={handleSave} disabled={isSaving || !name.trim()}>
            {isSaving ? 'Saving...' : 'Save changes'}
          </Button>
        </div>
      )}
    </div>
  )
}
