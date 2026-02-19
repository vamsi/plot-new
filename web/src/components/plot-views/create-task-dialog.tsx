// =============================================================================
// CREATE TASK DIALOG
// Modal for creating a task with full details
// =============================================================================

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Phase, TaskPriority, TaskStatus, PropertyDefinition, PlotCollaborator } from '@/types'
import { CustomPropertyEditor } from './shared/custom-property-editor'
import { PROPERTY_TYPE_CONFIG } from './shared/constants'

// =============================================================================
// PROPS
// =============================================================================

interface CreateTaskDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  phases: Phase[]
  /** Pre-selected phase (from the column/group the user clicked "Add new" in) */
  defaultPhase?: string
  /** Pre-fill defaults for any form field (overrides defaultPhase when set) */
  defaults?: Partial<CreateTaskFormData>
  onSubmit: (data: CreateTaskFormData) => Promise<void>
  propertyDefinitions?: PropertyDefinition[]
  collaborators?: PlotCollaborator[]
  /** Called after task is created for each custom property value */
  onPropertyValues?: (taskId: string, values: Record<string, Record<string, unknown>>) => void
}

export interface CreateTaskFormData {
  title: string
  description?: string
  phase_id?: string
  priority?: TaskPriority
  status?: TaskStatus
  due_date?: string
  budget?: number
  customPropertyValues?: Record<string, Record<string, unknown>>
}

// =============================================================================
// CONSTANTS
// =============================================================================

const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'done', label: 'Done' },
  { value: 'blocked', label: 'Blocked' },
] as const

const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical' },
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
] as const

// =============================================================================
// COMPONENT
// =============================================================================

export function CreateTaskDialog({
  open,
  onOpenChange,
  phases,
  defaultPhase,
  defaults,
  onSubmit,
  propertyDefinitions,
  collaborators,
}: CreateTaskDialogProps) {
  const effectivePhase = defaults?.phase_id ?? defaultPhase ?? phases[0]?.id ?? ''
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [phase, setPhase] = useState(effectivePhase)
  const [priority, setPriority] = useState<string>(defaults?.priority ?? 'medium')
  const [status, setStatus] = useState<string>(defaults?.status ?? 'todo')
  const [dueDate, setDueDate] = useState('')
  const [budget, setBudget] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [customValues, setCustomValues] = useState<Record<string, Record<string, unknown>>>({})

  const customProps = (propertyDefinitions ?? []).filter(pd => !pd.is_system).sort((a, b) => a.order - b.order)

  // Reset form when dialog opens with new defaults
  const resetForm = () => {
    setTitle('')
    setDescription('')
    setPhase(defaults?.phase_id ?? defaultPhase ?? phases[0]?.id ?? '')
    setPriority(defaults?.priority ?? 'medium')
    setStatus(defaults?.status ?? 'todo')
    setDueDate('')
    setBudget('')
    setCustomValues(defaults?.customPropertyValues ?? {})
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) resetForm()
    onOpenChange(nextOpen)
  }

  const handleSubmit = async () => {
    const trimmedTitle = title.trim()
    if (!trimmedTitle || isSubmitting) return

    setIsSubmitting(true)
    try {
      await onSubmit({
        title: trimmedTitle,
        description: description.trim() || undefined,
        phase_id: phase || undefined,
        priority: priority as TaskPriority,
        status: status as TaskStatus,
        due_date: dueDate || undefined,
        budget: budget ? parseFloat(budget) : undefined,
        customPropertyValues: Object.keys(customValues).length > 0 ? customValues : undefined,
      })
      onOpenChange(false)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New Task</DialogTitle>
        </DialogHeader>

        {/* Form */}
        <div className="space-y-4">
          {/* Title */}
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">
              Title <span className="text-destructive">*</span>
            </label>
            <input
              autoFocus
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSubmit() } }}
              placeholder="What needs to be done?"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add more details..."
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary resize-none"
            />
          </div>

          {/* Two-column row: Phase + Priority */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Phase</label>
              <select
                value={phase}
                onChange={(e) => setPhase(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
              >
                {phases.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Two-column row: Status + Due Date */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-medium text-foreground mb-1.5 block">Due Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
              />
            </div>
          </div>

          {/* Budget */}
          <div>
            <label className="text-sm font-medium text-foreground mb-1.5 block">Budget</label>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              placeholder="0.00"
              min="0"
              step="0.01"
              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
            />
          </div>

          {/* Custom Properties */}
          {customProps.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-border">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Custom Properties</p>
              {customProps.map(pd => {
                const typeConfig = PROPERTY_TYPE_CONFIG[pd.property_type]
                return (
                  <div key={pd.id}>
                    <label className="text-sm font-medium text-foreground mb-1.5 flex items-center gap-1.5">
                      {typeConfig?.icon && <typeConfig.icon size={12} className="text-muted-foreground" />}
                      {pd.name}
                    </label>
                    <CustomPropertyEditor
                      definition={pd}
                      value={customValues[pd.id] ? { value: customValues[pd.id] } as never : undefined}
                      onValueChange={data => {
                        if (data) {
                          setCustomValues(prev => ({ ...prev, [pd.id]: data }))
                        } else {
                          setCustomValues(prev => {
                            const next = { ...prev }
                            delete next[pd.id]
                            return next
                          })
                        }
                      }}
                      variant="full"
                      collaborators={collaborators}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
          <DialogClose asChild>
            <Button variant="ghost" size="sm">Cancel</Button>
          </DialogClose>
          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={!title.trim() || isSubmitting}
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin mr-2" />
                Creating...
              </>
            ) : (
              'Create Task'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
