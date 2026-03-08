import { useState, useRef, useEffect } from 'react'
import { ChevronDown, ChevronRight, Plus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { SpacePlotCard } from './space-plot-card'
import { useSpaceStore } from '@/stores/space-store'
import type { SpaceSection } from '@/types'

interface SectionGroupProps {
  section: SpaceSection
  onAddPlot: (sectionId: string) => void
  onRemovePlot: (plotId: string) => void
}

export function SectionGroup({ section, onAddPlot, onRemovePlot }: SectionGroupProps) {
  const updateSection = useSpaceStore((s) => s.updateSection)
  const deleteSection = useSpaceStore((s) => s.deleteSection)
  const [collapsed, setCollapsed] = useState(false)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(section.name)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { setName(section.name) }, [section.name])
  useEffect(() => { if (editing) inputRef.current?.focus() }, [editing])

  const saveName = () => {
    setEditing(false)
    if (name.trim() && name !== section.name) {
      updateSection(section.id, { name: name.trim() })
    } else {
      setName(section.name)
    }
  }

  return (
    <div>
      {/* Section header */}
      <div className="flex items-center justify-between mb-4 group">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {editing ? (
            <input
              ref={inputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveName()
                if (e.key === 'Escape') { setName(section.name); setEditing(false) }
              }}
              className="text-sm font-semibold bg-transparent border-b border-primary outline-none text-foreground"
            />
          ) : (
            <h2 className="text-sm font-semibold">{section.name}</h2>
          )}

          <span className="text-xs text-muted-foreground">
            {section.plots.length} plot{section.plots.length !== 1 ? 's' : ''}
          </span>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity">
                <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <Pencil className="w-4 h-4 mr-2" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onClick={() => deleteSection(section.id)}>
                <Trash2 className="w-4 h-4 mr-2" />
                Delete section
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <button
          onClick={() => onAddPlot(section.id)}
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          New Plot <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Plot cards */}
      {!collapsed && (
        <>
          {section.plots.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {section.plots.map((plot) => (
                <SpacePlotCard
                  key={plot.plot_id}
                  plot={plot}
                  onRemove={() => onRemovePlot(plot.plot_id)}
                />
              ))}
            </div>
          ) : (
            <button
              onClick={() => onAddPlot(section.id)}
              className="flex items-center gap-2 w-full px-4 py-8 rounded-lg border border-dashed border-border text-sm text-muted-foreground hover:border-primary/30 hover:bg-muted/30 transition-colors justify-center"
            >
              <Plus className="w-4 h-4" />
              Add a plot
            </button>
          )}
        </>
      )}
    </div>
  )
}
