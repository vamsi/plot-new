// =============================================================================
// PLAN SETTINGS DIALOG — Notion-style two-pane settings for plan + phases
// =============================================================================

import { useState, useRef, useEffect, useCallback } from 'react'
import { Settings2, Layers, SlidersHorizontal, ChevronUp, ChevronDown, Trash2, Plus } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { usePlanStore } from '@/stores/plan-store'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { PHASE_COLORS, PROPERTY_TYPE_CONFIG } from '@/components/plan-views/shared'
import { SelectOptionEditor } from '@/components/plan-views/shared/select-option-editor'
import { AddPropertyPopover } from '@/components/plan-views/shared/add-property-popover'
import type { PhaseConfig, Task, PropertyDefinition } from '@/types'

type SettingsSection = 'general' | 'phases' | 'properties'

const NAV_ITEMS: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'phases', label: 'Phases', icon: Layers },
  { id: 'properties', label: 'Properties', icon: SlidersHorizontal },
]

// =============================================================================
// PROPS
// =============================================================================

interface PlanSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  planId: string
}

// =============================================================================
// COMPONENT
// =============================================================================

export function PlanSettingsDialog({ open, onOpenChange, planId }: PlanSettingsDialogProps) {
  const [section, setSection] = useState<SettingsSection>('general')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl h-[70vh] p-0 gap-0 flex overflow-hidden"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Plan Settings</DialogTitle>

        {/* Left Nav */}
        <nav className="w-48 bg-muted/30 border-r border-border flex flex-col py-4 px-3 shrink-0">
          <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-2">
            Plan Settings
          </h2>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors w-full text-left',
                section === item.id
                  ? 'bg-accent text-foreground font-medium'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
              )}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </nav>

        {/* Right Content Pane */}
        <div className="flex-1 overflow-y-auto">
          {section === 'general' && <GeneralSection planId={planId} />}
          {section === 'phases' && <PhasesSection planId={planId} />}
          {section === 'properties' && <PropertiesSection planId={planId} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// GENERAL SECTION
// =============================================================================

function GeneralSection({ planId }: { planId: string }) {
  const { currentPlan, updatePlan } = usePlanStore()
  const [name, setName] = useState(currentPlan?.name || '')
  const [description, setDescription] = useState(currentPlan?.description || '')
  const [isSaving, setIsSaving] = useState(false)
  const [notesEnabled, setNotesEnabled] = useState(
    !!((currentPlan?.settings as Record<string, unknown> | undefined)?.outline_notes_enabled ?? (currentPlan?.settings as Record<string, unknown> | undefined)?.overview_enabled)
  )
  const [isTogglingNotes, setIsTogglingNotes] = useState(false)

  const isDirty = name !== (currentPlan?.name || '') || description !== (currentPlan?.description || '')

  const handleSave = async () => {
    if (!isDirty) return
    setIsSaving(true)
    await updatePlan(planId, { name, description })
    setIsSaving(false)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="p-6 space-y-5 flex-1">
        <div>
          <h3 className="text-lg font-semibold">General</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Basic plan information</p>
        </div>

        <Separator />

        <div className="space-y-1.5">
          <label htmlFor="plan-name" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Name
          </label>
          <Input
            id="plan-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Plan name"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="plan-description" className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Description
          </label>
          <textarea
            id="plan-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={5}
            className={cn(
              'border-input dark:bg-input/30 w-full min-w-0 rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground resize-none',
              'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]'
            )}
            placeholder="What is this plan about?"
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
              const currentSettings = (currentPlan?.settings as Record<string, unknown>) || {}
              const newSettings = { ...currentSettings, outline_notes_enabled: next }
              // Optimistic update — bypass store.updatePlan to avoid isLoading flicker
              if (currentPlan) {
                usePlanStore.getState().setCurrentPlan({ ...currentPlan, settings: newSettings })
              }
              try {
                await api.updatePlan(planId, { settings: newSettings })
              } catch {
                // Revert on failure
                setNotesEnabled(!next)
                if (currentPlan) {
                  usePlanStore.getState().setCurrentPlan({ ...currentPlan, settings: currentSettings })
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

// =============================================================================
// PHASES SECTION
// =============================================================================

function PhasesSection({ planId }: { planId: string }) {
  const { currentPlan, tasks, createPhase, updatePhase, deletePhase, reorderPhases } = usePlanStore()

  const phases = [...(currentPlan?.phases || [])].sort((a, b) => a.order - b.order)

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
    await createPhase(planId, {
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
    await reorderPhases(planId, items)
  }, [phases, planId, reorderPhases])

  return (
    <div className="p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold">Phases</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage the phases of your plan. Phases organize tasks into columns on the board.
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
          <p className="text-xs text-muted-foreground mt-1">Add a phase to organize your plan into columns</p>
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

// =============================================================================
// PHASE ROW
// =============================================================================

interface PhaseRowProps {
  phase: PhaseConfig
  index: number
  total: number
  tasks: Task[]
  onUpdate: (phaseId: string, data: { name?: string; color?: string }) => Promise<boolean>
  onDelete: (phaseId: string) => Promise<boolean>
  onMove: (index: number, direction: -1 | 1) => Promise<void>
  isLast: boolean
}

function PhaseRow({ phase, index, total, tasks, onUpdate, onDelete, onMove, isLast }: PhaseRowProps) {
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

// =============================================================================
// PROPERTIES SECTION
// =============================================================================

function PropertiesSection({ planId }: { planId: string }) {
  const { currentPlan, updateProperty, deleteProperty } = usePlanStore()

  const properties = [...(currentPlan?.property_definitions || [])]
    .filter(pd => !pd.is_system)
    .sort((a, b) => a.order - b.order)

  return (
    <div className="p-6 space-y-5">
      <div>
        <h3 className="text-lg font-semibold">Properties</h3>
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage custom properties for tasks in this plan.
        </p>
      </div>

      <Separator />

      {properties.length > 0 ? (
        <div className="rounded-lg border border-border overflow-hidden">
          {properties.map((prop, index) => (
            <PropertyRow
              key={prop.id}
              property={prop}
              onUpdate={updateProperty}
              onDelete={deleteProperty}
              isLast={index === properties.length - 1}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border py-8 text-center">
          <p className="text-sm text-muted-foreground">No custom properties yet</p>
          <p className="text-xs text-muted-foreground mt-1">Add a property to track custom data on tasks</p>
        </div>
      )}

      <AddPropertyPopover
        planId={planId}
        existingProperties={currentPlan?.property_definitions ?? []}
        trigger={
          <button className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors py-1">
            <Plus className="size-4" />
            Add property
          </button>
        }
      />
    </div>
  )
}

// =============================================================================
// PROPERTY ROW
// =============================================================================

function PropertyRow({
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
        {isEditing ? (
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
              setIsEditing(true)
              setTimeout(() => inputRef.current?.focus(), 0)
            }}
            className="text-sm text-foreground flex-1 text-left truncate"
            title="Click to edit"
          >
            {property.name}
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

          {deleteConfirm ? (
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

// =============================================================================
// COLOR PICKER
// =============================================================================

function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="size-3.5 rounded-full flex-shrink-0 ring-1 ring-black/10 transition-transform hover:scale-125"
          style={{ backgroundColor: color }}
          aria-label="Change color"
        />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2.5" align="start" sideOffset={8}>
        <div className="grid grid-cols-6 gap-1.5">
          {PHASE_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => {
                onChange(c)
                setOpen(false)
              }}
              className={cn(
                'size-6 rounded-full transition-all hover:scale-110',
                c === color
                  ? 'ring-2 ring-foreground ring-offset-2 ring-offset-background'
                  : 'ring-1 ring-black/10'
              )}
              style={{ backgroundColor: c }}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
