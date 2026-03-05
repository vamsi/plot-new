// =============================================================================
// PROPERTY COLUMN HEADER
// Grid column header for custom properties with sort/rename/hide/delete actions.
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu'
import { ChevronDownIcon } from '@/components/icons'
import { ArrowUp, ArrowDown, EyeOff, Trash2, Pencil, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PropertyDefinition } from '@/types'
import { PROPERTY_TYPE_CONFIG } from './constants'

// =============================================================================
// PROPS
// =============================================================================

interface PropertyColumnHeaderProps {
  definition: PropertyDefinition
  sortField?: string
  onSort: (field: string, direction: 'asc' | 'desc') => void
  onRename: (name: string) => void
  onHide: () => void
  onDelete: () => void
  onAIFill?: () => void
  isAIFilling?: boolean
}

// =============================================================================
// COMPONENT
// =============================================================================

export function PropertyColumnHeader({
  definition,
  sortField,
  onSort,
  onRename,
  onHide,
  onDelete,
  onAIFill,
  isAIFilling,
}: PropertyColumnHeaderProps) {
  const [isRenaming, setIsRenaming] = useState(false)
  const [nameValue, setNameValue] = useState(definition.name)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const typeConfig = PROPERTY_TYPE_CONFIG[definition.property_type]
  const field = `prop:${definition.id}`
  const isActive = sortField === field

  useEffect(() => {
    setNameValue(definition.name)
  }, [definition.name])

  useEffect(() => {
    if (isRenaming) {
      inputRef.current?.focus()
      inputRef.current?.select()
    }
  }, [isRenaming])

  useEffect(() => {
    if (deleteConfirm) {
      deleteTimerRef.current = setTimeout(() => setDeleteConfirm(false), 3000)
      return () => { if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current) }
    }
  }, [deleteConfirm])

  const handleRenameBlur = () => {
    setIsRenaming(false)
    const trimmed = nameValue.trim()
    if (trimmed && trimmed !== definition.name) {
      onRename(trimmed)
    } else {
      setNameValue(definition.name)
    }
  }

  const handleDeleteClick = () => {
    if (!deleteConfirm) {
      setDeleteConfirm(true)
      return
    }
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
    onDelete()
    setDeleteConfirm(false)
  }

  if (isRenaming) {
    return (
      <input
        ref={inputRef}
        value={nameValue}
        onChange={e => setNameValue(e.target.value)}
        onBlur={handleRenameBlur}
        onKeyDown={e => {
          if (e.key === 'Enter') inputRef.current?.blur()
          if (e.key === 'Escape') { setNameValue(definition.name); setIsRenaming(false) }
        }}
        className="text-[10px] font-medium uppercase tracking-wider bg-transparent outline-none border-b border-primary w-full px-1"
      />
    )
  }

  const Icon = typeConfig?.icon

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          className={cn(
            'group flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider w-full h-full px-2',
            'text-muted-foreground hover:text-foreground transition-colors',
            isActive && 'text-foreground'
          )}
        >
          {Icon && <Icon size={10} className="opacity-60 flex-shrink-0" />}
          <span className="truncate">{definition.name}</span>
          <ChevronDownIcon size={8} className="opacity-0 group-hover:opacity-50 flex-shrink-0 ml-auto" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        <DropdownMenuItem onClick={() => onSort(field, 'asc')}>
          <ArrowUp size={12} className="mr-2" />
          Sort ascending
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSort(field, 'desc')}>
          <ArrowDown size={12} className="mr-2" />
          Sort descending
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setIsRenaming(true)}>
          <Pencil size={12} className="mr-2" />
          Rename
        </DropdownMenuItem>
        {onAIFill && definition.property_type !== 'person' && (
          <DropdownMenuItem onClick={onAIFill} disabled={isAIFilling}>
            <Sparkles size={12} className="mr-2" />
            {isAIFilling ? 'Filling...' : 'Fill empty with AI'}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onHide}>
          <EyeOff size={12} className="mr-2" />
          Hide column
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {deleteConfirm ? (
          <DropdownMenuItem
            onClick={handleDeleteClick}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 size={12} className="mr-2" />
            Confirm delete
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={handleDeleteClick}
            onSelect={e => e.preventDefault()}
            className="text-destructive focus:text-destructive"
          >
            <Trash2 size={12} className="mr-2" />
            Delete property
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
