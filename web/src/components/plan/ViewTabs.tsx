// =============================================================================
// VIEW TABS COMPONENT
// All tabs are views - "Board", "List", etc. are just default views
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { LAYOUTS } from '@/constants'
import {
  PlusIcon,
  XIcon,
  ChevronDownIcon,
  BoardIcon,
  ListIcon,
  CalendarIcon,
  TimelineIcon,
  GridIcon,
} from '@/components/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import type { LayoutType } from '@/types'
import type { View } from './ViewToolbar'

// =============================================================================
// CONSTANTS
// =============================================================================

const LAYOUT_ICONS: Record<LayoutType, typeof BoardIcon> = {
  board: BoardIcon,
  list: ListIcon,
  calendar: CalendarIcon,
  timeline: TimelineIcon,
  grid: GridIcon,
}

// =============================================================================
// PROPS
// =============================================================================

interface ViewTabsProps {
  views: View[]
  activeViewId: string
  onViewSelect: (viewId: string) => void
  onViewUpdate: (viewId: string, updates: Partial<View>) => void
  onViewCreate: (name: string, layout: LayoutType) => void
  onViewDelete: (viewId: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function ViewTabs({
  views,
  activeViewId,
  onViewSelect,
  onViewUpdate,
  onViewCreate,
  onViewDelete,
}: ViewTabsProps) {
  const [isAddingView, setIsAddingView] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewLayout, setNewViewLayout] = useState<LayoutType>('board')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isAddingView && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isAddingView])

  const handleCreateView = () => {
    if (newViewName.trim()) {
      onViewCreate(newViewName.trim(), newViewLayout)
      setNewViewName('')
      setNewViewLayout('board')
      setIsAddingView(false)
    }
  }

  const handleCancel = () => {
    setNewViewName('')
    setNewViewLayout('board')
    setIsAddingView(false)
  }

  return (
    <nav className="border-b border-border px-5 flex items-center gap-1 bg-background">
      {/* All Views */}
      {views.map((view) => {
        const isActive = activeViewId === view.id
        const LayoutIcon = LAYOUT_ICONS[view.layout]

        return (
          <div
            key={view.id}
            className={cn(
              'flex items-center gap-1 text-sm font-medium transition-colors relative group',
              isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {/* View Tab */}
            <button
              onClick={() => onViewSelect(view.id)}
              className="flex items-center gap-2 px-3 py-3"
            >
              <LayoutIcon size={16} />
              {view.name}
            </button>

            {/* Layout Dropdown (change layout of this view) */}
            {isActive && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="p-1 rounded hover:bg-muted opacity-0 group-hover:opacity-100 transition-opacity">
                    <ChevronDownIcon size={12} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-40">
                  <DropdownMenuLabel className="text-xs">Change Layout</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {LAYOUTS.map((layout) => {
                    const Icon = LAYOUT_ICONS[layout.id]
                    return (
                      <DropdownMenuItem
                        key={layout.id}
                        onClick={() => onViewUpdate(view.id, { layout: layout.id })}
                        className="flex items-center gap-2"
                      >
                        <Icon size={14} />
                        {layout.label}
                        {view.layout === layout.id && (
                          <span className="ml-auto text-primary">✓</span>
                        )}
                      </DropdownMenuItem>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            {/* Delete Button (not for default views) */}
            {!view.isDefault && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onViewDelete(view.id)
                }}
                className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <XIcon size={12} />
              </button>
            )}

            {/* Active Indicator */}
            {isActive && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-foreground" />}
          </div>
        )
      })}

      {/* Add View Button / Input */}
      {isAddingView ? (
        <div className="flex items-center gap-2 px-2 py-2">
          <input
            ref={inputRef}
            type="text"
            value={newViewName}
            onChange={(e) => setNewViewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateView()
              if (e.key === 'Escape') handleCancel()
            }}
            placeholder="View name..."
            className="h-7 w-28 px-2 text-sm bg-secondary rounded border-none outline-hidden focus:ring-2 focus:ring-primary/50"
          />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-1 h-7 px-2 text-sm bg-secondary rounded hover:bg-muted">
                {(() => {
                  const Icon = LAYOUT_ICONS[newViewLayout]
                  return <Icon size={14} />
                })()}
                <ChevronDownIcon size={10} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-36">
              {LAYOUTS.map((layout) => {
                const Icon = LAYOUT_ICONS[layout.id]
                return (
                  <DropdownMenuItem
                    key={layout.id}
                    onClick={() => setNewViewLayout(layout.id)}
                    className="flex items-center gap-2"
                  >
                    <Icon size={14} />
                    {layout.label}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            onClick={handleCreateView}
            disabled={!newViewName.trim()}
            className="text-xs text-primary hover:text-primary/80 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Add
          </button>
          <button
            onClick={handleCancel}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={() => setIsAddingView(true)}
          className="flex items-center gap-1 px-3 py-3 text-sm text-muted-foreground hover:text-foreground transition-colors"
          title="Add view"
        >
          <PlusIcon size={14} />
        </button>
      )}
    </nav>
  )
}
