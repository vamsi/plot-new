import { useState, useRef, useEffect } from 'react'
import { Trash2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { PROPERTY_TYPE_CONFIG } from '@/components/plot-views/shared'
import { SelectOptionEditor } from '@/components/plot-views/shared/select-option-editor'
import type { PropertyDefinition } from '@/types'

export function PropertyRow({
  property,
  onUpdate,
  onDelete,
  isLast,
}: {
  property: PropertyDefinition
  onUpdate: (id: string, data: { name?: string }) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
  isLast: boolean
}) {
  const isSystem = property.is_system
  const [editingName, setEditingName] = useState(property.name)
  const [isEditing, setIsEditing] = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const deleteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const typeConfig = PROPERTY_TYPE_CONFIG[property.property_type]
  const Icon = typeConfig?.icon
  const isSelect = property.property_type === 'select' || property.property_type === 'multi_select'

  useEffect(() => {
    if (deleteConfirm) {
      deleteTimerRef.current = setTimeout(() => setDeleteConfirm(false), 3000)
      return () => { if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current) }
    }
  }, [deleteConfirm])

  useEffect(() => {
    if (!isEditing) setEditingName(property.name)
  }, [property.name, isEditing])

  const handleNameBlur = async () => {
    setIsEditing(false)
    const trimmed = editingName.trim()
    if (trimmed && trimmed !== property.name) {
      await onUpdate(property.id, { name: trimmed })
    } else {
      setEditingName(property.name)
    }
  }

  const handleDelete = async () => {
    if (!deleteConfirm) {
      setDeleteConfirm(true)
      return
    }
    if (deleteTimerRef.current) clearTimeout(deleteTimerRef.current)
    await onDelete(property.id)
  }

  return (
    <div className={cn(!isLast && 'border-b border-border')}>
      <div className="flex items-center gap-3 px-3 h-11 group hover:bg-muted/40 transition-colors">
        {/* Type icon badge */}
        <div className="flex items-center justify-center w-6 h-6 rounded bg-muted/60 flex-shrink-0">
          {Icon && <Icon size={12} className="text-muted-foreground" />}
        </div>

        {/* Name */}
        {isEditing && !isSystem ? (
          <Input
            ref={inputRef}
            value={editingName}
            onChange={(e) => setEditingName(e.target.value)}
            onBlur={handleNameBlur}
            onKeyDown={(e) => {
              if (e.key === 'Enter') inputRef.current?.blur()
              if (e.key === 'Escape') { setEditingName(property.name); setIsEditing(false) }
            }}
            className="h-7 text-sm flex-1 -ml-1"
            autoFocus
          />
        ) : (
          <button
            onClick={() => {
              if (!isSystem) {
                setIsEditing(true)
                setTimeout(() => inputRef.current?.focus(), 0)
              }
            }}
            className={cn(
              'text-sm text-foreground flex-1 text-left truncate',
              isSystem && 'cursor-default',
            )}
            title={isSystem ? 'System property' : 'Click to edit'}
          >
            {property.name}
            {isSystem && <span className="ml-1.5 text-[10px] text-muted-foreground font-normal">(system)</span>}
          </button>
        )}

        {/* Type label */}
        <span className="text-xs text-muted-foreground flex-shrink-0">{typeConfig?.label}</span>

        {/* Actions */}
        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
          {isSelect && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setShowOptions(prev => !prev)}
              className="text-xs"
            >
              {showOptions ? 'Hide options' : 'Options'}
            </Button>
          )}

          {!isSystem && (
            deleteConfirm ? (
              <Button variant="destructive" size="xs" onClick={handleDelete} className="ml-0.5">
                Confirm
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon-xs"
                onClick={handleDelete}
                className="text-muted-foreground hover:text-destructive"
                aria-label="Delete property"
              >
                <Trash2 className="size-3.5" />
              </Button>
            )
          )}
        </div>
      </div>

      {/* Expanded options editor */}
      {isSelect && showOptions && (
        <div className="px-10 py-3 bg-muted/20">
          <SelectOptionEditor
            propertyId={property.id}
            options={property.options || []}
          />
        </div>
      )}
    </div>
  )
}
