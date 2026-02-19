import { useState, useRef, useEffect } from 'react'
import { ChevronUp, ChevronDown, Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ColorPicker } from './color-picker'
import type { PhaseConfig, Task } from '@/types'

export interface PhaseRowProps {
  phase: PhaseConfig
  index: number
  total: number
  tasks: Task[]
  onUpdate: (phaseId: string, data: { name?: string; color?: string }) => Promise<boolean>
  onDelete: (phaseId: string) => Promise<boolean>
  onMove: (index: number, direction: -1 | 1) => Promise<void>
  isLast: boolean
}

export function PhaseRow({ phase, index, total, tasks, onUpdate, onDelete, onMove, isLast }: PhaseRowProps) {
  const [editingName, setEditingName] = useState(phase.name)
  const [isEditing, setIsEditing] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const taskCount = tasks.filter(c => c.phase_id === phase.id).length

  useEffect(() => {
    if (deleteConfirm) {
      deleteTimerRef.current = setTimeout(() => setDeleteConfirm(false), 3000)
      return () => {
        if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
      }
    }
  }, [deleteConfirm])

  useEffect(() => {
    if (!isEditing) setEditingName(phase.name)
  }, [phase.name, isEditing])

  const handleNameBlur = async () => {
    setIsEditing(false)
    const trimmed = editingName.trim()
    if (trimmed && trimmed !== phase.name) {
      await onUpdate(phase.id, { name: trimmed })
    } else {
      setEditingName(phase.name)
    }
  }

  const handleDelete = async () => {
    if (!deleteConfirm) {
      setDeleteConfirm(true)
      return
    }
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
    await onDelete(phase.id)
  }

  return (
    <div className={cn(
      'flex items-center gap-3 px-3 h-11 group hover:bg-muted/40 transition-colors',
      !isLast && 'border-b border-border'
    )}>
      {/* Color dot with picker */}
      <ColorPicker
        color={phase.color || '#3B82F6'}
        onChange={(color) => onUpdate(phase.id, { color })}
      />

      {/* Name */}
      {isEditing ? (
        <Input
          ref={inputRef}
          value={editingName}
          onChange={(e) => setEditingName(e.target.value)}
          onBlur={handleNameBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') inputRef.current?.blur()
            if (e.key === 'Escape') {
              setEditingName(phase.name)
              setIsEditing(false)
            }
          }}
          className="h-7 text-sm flex-1 -ml-1"
          autoFocus
        />
      ) : (
        <button
          onClick={() => {
            setIsEditing(true)
            setTimeout(() => inputRef.current?.focus(), 0)
          }}
          className="text-sm text-foreground flex-1 text-left truncate"
          title="Click to edit"
        >
          {phase.name}
        </button>
      )}

      {/* Task count */}
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
        {taskCount} {taskCount === 1 ? 'task' : 'tasks'}
      </span>

      {/* Actions — visible on hover */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onMove(index, -1)}
          disabled={index === 0}
          aria-label="Move up"
        >
          <ChevronUp className="size-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onMove(index, 1)}
          disabled={index === total - 1}
          aria-label="Move down"
        >
          <ChevronDown className="size-3.5" />
        </Button>

        {deleteConfirm ? (
          <Button
            variant="destructive"
            size="xs"
            onClick={handleDelete}
            className="ml-0.5"
          >
            Confirm
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={handleDelete}
            className="text-muted-foreground hover:text-destructive"
            aria-label="Delete phase"
          >
            <Trash2 className="size-3.5" />
          </Button>
        )}
      </div>
    </div>
  )
}
