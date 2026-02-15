// =============================================================================
// VIEW TABS COMPONENT
// All tabs are views - "Board", "List", etc. are just default views
// Handles overflow: tabs that don't fit collapse into a "more" dropdown
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { LAYOUTS } from '@/constants'
import { PenLine, Trash2, Check, Ellipsis } from 'lucide-react'
import { FileText } from 'lucide-react'
import {
  PlusIcon,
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
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import { useOverflowTabs } from '@/hooks/use-overflow-tabs'
import type { LayoutType } from '@/types'
import type { View } from './view-toolbar'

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
  overviewEnabled?: boolean
  isOverviewActive?: boolean
  onOverviewSelect?: () => void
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
  overviewEnabled,
  isOverviewActive,
  onOverviewSelect,
}: ViewTabsProps) {
  const [isAddingView, setIsAddingView] = useState(false)
  const [newViewName, setNewViewName] = useState('')
  const [newViewLayout, setNewViewLayout] = useState<LayoutType>('board')
  const [editingViewId, setEditingViewId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)

  // Overflow measurement
  const {
    containerRef,
    getMeasureRef,
    visibleItems: visibleViews,
    overflowItems: overflowViews,
  } = useOverflowTabs({ items: views, activeId: activeViewId })

  useEffect(() => {
    if (isAddingView && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isAddingView])

  useEffect(() => {
    if (editingViewId && renameInputRef.current) {
      renameInputRef.current.focus()
      renameInputRef.current.select()
    }
  }, [editingViewId])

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

  const handleAddViewOpenChange = (open: boolean) => {
    setIsAddingView(open)
    if (!open) {
      setNewViewName('')
      setNewViewLayout('board')
    }
  }

  const handleRenameCommit = (viewId: string, originalName: string) => {
    const trimmed = editingName.trim()
    if (trimmed && trimmed !== originalName) {
      onViewUpdate(viewId, { name: trimmed })
    }
    setEditingViewId(null)
    setEditingName('')
  }

  const handleRenameCancel = () => {
    setEditingViewId(null)
    setEditingName('')
  }

  const startRename = (view: View) => {
    setEditingViewId(view.id)
    setEditingName(view.name)
  }

  const renderTab = (view: View) => {
    const isActive = activeViewId === view.id && !isOverviewActive
    const isEditing = editingViewId === view.id
    const LayoutIcon = LAYOUT_ICONS[view.layout]

    const tabContent = (
      <div
        className={cn(
          'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors',
          isActive
            ? 'bg-muted text-foreground font-medium'
            : 'text-muted-foreground hover:text-foreground'
        )}
      >
        <LayoutIcon size={15} />
        {isEditing ? (
          <div className="relative">
            {/* Invisible span maintains original tab width */}
            <span className="invisible whitespace-pre">{view.name}</span>
            <input
              ref={renameInputRef}
              type="text"
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleRenameCommit(view.id, view.name)
                if (e.key === 'Escape') handleRenameCancel()
              }}
              onBlur={() => handleRenameCommit(view.id, view.name)}
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-0 bg-transparent border-none outline-hidden text-sm font-medium p-0 focus:ring-0"
            />
          </div>
        ) : (
          <span>{view.name}</span>
        )}
      </div>
    )

    // Active tab (not editing): wrap in dropdown menu
    if (isActive && !isEditing) {
      return (
        <DropdownMenu key={view.id}>
          <DropdownMenuTrigger asChild>
            <button className="cursor-pointer">{tabContent}</button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            <DropdownMenuItem onClick={() => startRename(view)}>
              <PenLine size={14} />
              Rename
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <LayoutIcon size={14} />
                Change layout
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {LAYOUTS.map((layout) => {
                  const Icon = LAYOUT_ICONS[layout.id]
                  return (
                    <DropdownMenuItem
                      key={layout.id}
                      onClick={() =>
                        onViewUpdate(view.id, { layout: layout.id })
                      }
                      className="flex items-center gap-2"
                    >
                      <Icon size={14} />
                      {layout.label}
                      {view.layout === layout.id && (
                        <Check
                          size={14}
                          className="ml-auto text-primary"
                        />
                      )}
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {!view.isDefault && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onViewDelete(view.id)}
                >
                  <Trash2 size={14} />
                  Delete view
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }

    // Inactive tab or editing: plain button
    if (isEditing) {
      return <div key={view.id}>{tabContent}</div>
    }

    return (
      <button
        key={view.id}
        onClick={() => onViewSelect(view.id)}
        className="cursor-pointer"
      >
        {tabContent}
      </button>
    )
  }

  return (
    <div ref={containerRef} className="flex-1 min-w-0 relative">
      {/* Hidden measurement row — all tabs always measurable */}
      <div
        className="absolute top-0 left-0 flex items-center gap-1 invisible pointer-events-none h-0 overflow-hidden"
        aria-hidden="true"
      >
        {views.map((view) => {
          const LayoutIcon = LAYOUT_ICONS[view.layout]
          return (
            <div
              key={view.id}
              ref={getMeasureRef(view.id)}
              className="flex items-center gap-2 px-3 py-1.5 text-sm whitespace-nowrap"
            >
              <LayoutIcon size={15} />
              <span>{view.name}</span>
            </div>
          )
        })}
      </div>

      {/* Visible row */}
      <nav className="flex items-center gap-1">
        {/* Pinned overview tab */}
        {overviewEnabled && (
          <button
            onClick={onOverviewSelect}
            className={cn(
              'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors cursor-pointer',
              isOverviewActive
                ? 'bg-muted text-foreground font-medium'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <FileText size={15} />
            <span>Overview</span>
          </button>
        )}

        {/* Only tabs that fit */}
        {visibleViews.map(renderTab)}

        {/* Overflow "more" dropdown */}
        {overflowViews.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-sm text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title={`${overflowViews.length} more view${overflowViews.length > 1 ? 's' : ''}`}
              >
                <Ellipsis size={15} />
                <span className="text-xs">+{overflowViews.length}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {overflowViews.map((view) => {
                const LayoutIcon = LAYOUT_ICONS[view.layout]
                return (
                  <DropdownMenuItem
                    key={view.id}
                    onClick={() => onViewSelect(view.id)}
                    className="flex items-center gap-2"
                  >
                    <LayoutIcon size={14} />
                    <span>{view.name}</span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {/* Add View Button (popover form) */}
        <Popover open={isAddingView} onOpenChange={handleAddViewOpenChange}>
          <PopoverTrigger asChild>
            <button
              className="flex items-center gap-1 px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors flex-shrink-0"
              title="Add view"
            >
              <PlusIcon size={14} />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="p-3 w-auto">
            <div className="flex items-center gap-2">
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
            </div>
          </PopoverContent>
        </Popover>
      </nav>
    </div>
  )
}
