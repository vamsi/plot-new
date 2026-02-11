// =============================================================================
// CARD DETAILS COMPONENT
// Displays card info with fully editable properties
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import {
  CheckIcon,
  PlusIcon,
  CalendarIcon,
  ClockIcon,
  TextIcon,
  ChecklistIcon,
  SparkIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { MarkdownMessage } from '@/components/card-detail/MarkdownMessage'
import { AttachmentGrid } from './AttachmentGrid'
import type { CardDetail, ChecklistItem as ChecklistItemType, Attachment, PhaseConfig } from '@/types'

// =============================================================================
// PROPS
// =============================================================================

interface CardDetailsProps {
  card: CardDetail
  onUpdate?: (updates: Partial<CardDetail>) => void
  cardId?: string
  attachments?: Attachment[]
  phases?: PhaseConfig[]
}

// =============================================================================
// CONSTANTS
// =============================================================================

const STATUS_OPTIONS = [
  { value: 'todo', label: 'Backlog', variant: 'secondary' as const },
  { value: 'in_progress', label: 'In Progress', variant: 'default' as const },
  { value: 'done', label: 'Done', variant: 'success' as const },
  { value: 'blocked', label: 'Blocked', variant: 'destructive' as const },
] as const

const PRIORITY_OPTIONS = [
  { value: 'critical', label: 'Critical', variant: 'destructive' as const },
  { value: 'high', label: 'High', variant: 'warning' as const },
  { value: 'medium', label: 'Medium', variant: 'default' as const },
  { value: 'low', label: 'Low', variant: 'secondary' as const },
] as const

// =============================================================================
// EDITABLE TITLE
// =============================================================================

function EditableTitle({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const handleSave = () => {
    if (editValue.trim() && editValue.trim() !== value) {
      onChange(editValue.trim())
    } else {
      setEditValue(value)
    }
    setIsEditing(false)
  }

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="text"
        value={editValue}
        onChange={(e) => setEditValue(e.target.value)}
        onBlur={handleSave}
        onKeyDown={(e) => {
          if (e.key === 'Enter') handleSave()
          if (e.key === 'Escape') {
            setEditValue(value)
            setIsEditing(false)
          }
        }}
        className="w-full text-2xl font-semibold text-foreground bg-transparent border-b-2 border-primary outline-hidden"
      />
    )
  }

  return (
    <h1
      onClick={() => {
        setEditValue(value)
        setIsEditing(true)
      }}
      className="text-2xl font-semibold text-foreground cursor-text hover:bg-muted/30 rounded px-1 -mx-1 transition-colors"
    >
      {value}
    </h1>
  )
}

// =============================================================================
// STATUS SELECTOR
// =============================================================================

function StatusSelector({
  status,
  onSelect,
}: {
  status: string
  onSelect: (status: string) => void
}) {
  const currentOption = STATUS_OPTIONS.find((o) => o.value === status) || STATUS_OPTIONS[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="focus:outline-hidden">
          <Badge variant={currentOption.variant} className="capitalize cursor-pointer hover:opacity-80">
            {currentOption.label}
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuLabel className="text-xs">Set status</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {STATUS_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onSelect(option.value)}
            className="flex items-center gap-2"
          >
            <Badge variant={option.variant} className="capitalize">
              {option.label}
            </Badge>
            {status === option.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// PRIORITY SELECTOR
// =============================================================================

function PrioritySelector({
  priority,
  onSelect,
}: {
  priority: string
  onSelect: (priority: string) => void
}) {
  const currentOption = PRIORITY_OPTIONS.find((o) => o.value === priority) || PRIORITY_OPTIONS[2]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="focus:outline-hidden">
          <Badge variant={currentOption.variant} className="capitalize cursor-pointer hover:opacity-80">
            {currentOption.label}
          </Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        <DropdownMenuLabel className="text-xs">Set priority</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {PRIORITY_OPTIONS.map((option) => (
          <DropdownMenuItem
            key={option.value}
            onClick={() => onSelect(option.value)}
            className="flex items-center gap-2"
          >
            <Badge variant={option.variant} className="capitalize">
              {option.label}
            </Badge>
            {priority === option.value && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// PHASE SELECTOR
// =============================================================================

function PhaseSelector({
  phaseId,
  phaseName,
  phaseColor,
  phases,
  onSelect,
}: {
  phaseId: string
  phaseName: string
  phaseColor: string
  phases: PhaseConfig[]
  onSelect: (phaseId: string) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 text-sm text-foreground hover:text-primary transition-colors focus:outline-hidden">
          <div
            className="w-2.5 h-2.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: phaseColor }}
          />
          {phaseName}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Set phase</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {phases.map((phase) => (
          <DropdownMenuItem
            key={phase.id}
            onClick={() => onSelect(phase.id)}
            className="flex items-center gap-2"
          >
            <div
              className="w-2.5 h-2.5 rounded-full flex-shrink-0"
              style={{ backgroundColor: phase.color || '#6B7280' }}
            />
            <span className="flex-1">{phase.name}</span>
            {phaseId === phase.id && <CheckIcon size={12} className="ml-auto text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// DATE SELECTOR
// =============================================================================

function DateSelector({
  date,
  onSelect,
}: {
  date: string
  onSelect: (date: string) => void
}) {
  const formattedDate = date
    ? new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : 'No date'

  const today = new Date()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const nextWeek = new Date(today)
  nextWeek.setDate(nextWeek.getDate() + 7)
  const nextMonth = new Date(today)
  nextMonth.setMonth(nextMonth.getMonth() + 1)

  const formatOption = (d: Date) => d.toISOString().split('T')[0]

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex items-center gap-2 text-sm text-foreground hover:text-primary transition-colors focus:outline-hidden">
          <CalendarIcon size={14} className="text-muted-foreground" />
          {formattedDate}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <DropdownMenuLabel className="text-xs">Set due date</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onSelect(formatOption(today))}>
          <span className="flex-1">Today</span>
          <span className="text-xs text-muted-foreground">{today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSelect(formatOption(tomorrow))}>
          <span className="flex-1">Tomorrow</span>
          <span className="text-xs text-muted-foreground">{tomorrow.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSelect(formatOption(nextWeek))}>
          <span className="flex-1">Next week</span>
          <span className="text-xs text-muted-foreground">{nextWeek.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onSelect(formatOption(nextMonth))}>
          <span className="flex-1">Next month</span>
          <span className="text-xs text-muted-foreground">{nextMonth.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// =============================================================================
// ESTIMATE SELECTOR
// =============================================================================

function EstimateInput({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [isEditing])

  const handleSave = () => {
    if (editValue.trim() !== value) {
      onChange(editValue.trim())
    }
    setIsEditing(false)
  }

  if (isEditing) {
    return (
      <div className="flex items-center gap-2">
        <ClockIcon size={14} className="text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={handleSave}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleSave()
            if (e.key === 'Escape') {
              setEditValue(value)
              setIsEditing(false)
            }
          }}
          className="text-sm text-foreground bg-transparent border-b border-primary outline-hidden w-24"
        />
      </div>
    )
  }

  return (
    <button
      onClick={() => {
        setEditValue(value)
        setIsEditing(true)
      }}
      className="flex items-center gap-2 text-sm text-foreground hover:text-primary transition-colors"
    >
      <ClockIcon size={14} className="text-muted-foreground" />
      {value}
    </button>
  )
}

// =============================================================================
// EDITABLE DESCRIPTION
// =============================================================================

function EditableDescription({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(value)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus()
      const len = textareaRef.current.value.length
      textareaRef.current.setSelectionRange(len, len)
    }
  }, [isEditing])

  const handleSave = () => {
    if (editValue.trim() !== value) {
      onChange(editValue.trim())
    }
    setIsEditing(false)
  }

  if (isEditing) {
    return (
      <div className="space-y-2">
        <textarea
          ref={textareaRef}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground resize-none focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary"
          rows={4}
        />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSave}>
            Save
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditValue(value)
              setIsEditing(false)
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      onClick={() => {
        setEditValue(value)
        setIsEditing(true)
      }}
      className="text-sm text-muted-foreground leading-relaxed cursor-text hover:bg-muted/30 rounded p-2 -m-2 transition-colors"
    >
      {value ? <MarkdownMessage content={value} /> : <span className="italic">Add a description...</span>}
    </div>
  )
}

// =============================================================================
// CHECKLIST SECTION
// =============================================================================

function ChecklistSection({
  items: initialItems,
  onUpdate,
}: {
  items: ChecklistItemType[]
  onUpdate?: (items: ChecklistItemType[]) => void
}) {
  const [items, setItems] = useState(initialItems)
  const [newItemText, setNewItemText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const addInputRef = useRef<HTMLInputElement>(null)

  const updateItems = (newItems: ChecklistItemType[]) => {
    setItems(newItems)
    onUpdate?.(newItems)
  }

  const toggleItem = (id: string) => {
    updateItems(items.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item)))
  }

  const addItem = () => {
    if (!newItemText.trim()) return
    updateItems([...items, { id: `${Date.now()}`, text: newItemText, checked: false }])
    setNewItemText('')
    requestAnimationFrame(() => {
      addInputRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    })
  }

  const deleteItem = (id: string) => {
    updateItems(items.filter((item) => item.id !== id))
  }

  const startEdit = (item: ChecklistItemType) => {
    setEditingId(item.id)
    setEditText(item.text)
  }

  const saveEdit = () => {
    if (editingId && editText.trim()) {
      updateItems(items.map((item) => (item.id === editingId ? { ...item, text: editText.trim() } : item)))
    }
    setEditingId(null)
    setEditText('')
  }

  const progress = items.length > 0 ? Math.round((items.filter((i) => i.checked).length / items.length) * 100) : 0

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 text-sm font-medium text-foreground">
          <ChecklistIcon size={16} className="text-muted-foreground" />
          Checklist
        </div>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
          Delete
        </Button>
      </div>

      {/* Progress Bar */}
      <div className="flex items-center gap-3 mb-4 pl-6">
        <span className="text-xs text-muted-foreground w-8">{progress}%</span>
        <div className="flex-1 h-2 bg-secondary rounded-full overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Checklist Items */}
      <div className="space-y-1 pl-6 mb-3">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex items-center gap-3 py-2 px-2 -mx-2 rounded-lg hover:bg-muted/30 group"
          >
            <button
              onClick={() => toggleItem(item.id)}
              className={cn(
                'w-5 h-5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0',
                item.checked ? 'bg-primary border-primary' : 'border-muted-foreground/40 hover:border-primary'
              )}
            >
              {item.checked && <CheckIcon size={12} className="text-white" />}
            </button>
            {editingId === item.id ? (
              <input
                autoFocus
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                onBlur={saveEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveEdit()
                  if (e.key === 'Escape') {
                    setEditingId(null)
                    setEditText('')
                  }
                }}
                className="flex-1 px-2 py-1 text-sm rounded border border-primary bg-background focus:outline-hidden"
              />
            ) : (
              <span
                onClick={() => startEdit(item)}
                className={cn(
                  'text-sm flex-1 cursor-text hover:bg-muted/50 rounded px-1 -mx-1 transition-colors',
                  item.checked ? 'text-muted-foreground line-through' : 'text-foreground'
                )}
              >
                {item.text}
              </span>
            )}
            <button
              onClick={() => deleteItem(item.id)}
              className="opacity-0 group-hover:opacity-100 text-xs text-muted-foreground hover:text-destructive transition-all"
            >
              Delete
            </button>
          </div>
        ))}
      </div>

      {/* Add Item */}
      <div className="pl-6">
        <div className="flex items-center gap-2">
          <input
            ref={addInputRef}
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addItem()}
            placeholder="Add an item"
            className="flex-1 h-9 px-3 rounded-lg border border-border bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50"
          />
        </div>
        {newItemText && (
          <div className="flex items-center gap-2 mt-2">
            <Button size="sm" onClick={addItem}>
              Add
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setNewItemText('')}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function CardDetails({ card, onUpdate, cardId, attachments, phases = [] }: CardDetailsProps) {
  const [localCard, setLocalCard] = useState(card)

  const handleUpdate = (updates: Partial<CardDetail>) => {
    setLocalCard((prev) => ({ ...prev, ...updates }))
    onUpdate?.(updates)
  }

  return (
    <ScrollArea className="flex-1 min-h-0">
      <div className="p-6">
        {/* 1. TITLE */}
        <div className="flex items-start gap-4 mb-5">
          <button
            onClick={() => handleUpdate({ status: localCard.status === 'done' ? 'todo' : 'done' })}
            className={cn(
              'w-7 h-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors',
              localCard.status === 'done' ? 'bg-green-500 border-green-500' : 'border-muted-foreground/40 hover:border-primary'
            )}
          >
            {localCard.status === 'done' && <CheckIcon size={14} className="text-white" />}
          </button>
          <div className="flex-1">
            <EditableTitle
              value={localCard.title}
              onChange={(title) => handleUpdate({ title })}
            />
          </div>
        </div>

        {/* 2. PROPERTIES */}
        <div className="bg-card border border-border rounded-xl p-4 mb-6">
          <div className="grid grid-cols-2 gap-x-8 gap-y-4">
            {/* Phase */}
            {phases.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground w-20">Phase</span>
                <PhaseSelector
                  phaseId={localCard.phase_id}
                  phaseName={localCard.phaseName}
                  phaseColor={localCard.phaseColor}
                  phases={phases}
                  onSelect={(phase_id) => {
                    const phase = phases.find(p => p.id === phase_id)
                    handleUpdate({
                      phase_id,
                      phaseName: phase?.name || 'Unassigned',
                      phaseColor: phase?.color || '#6B7280',
                    })
                  }}
                />
              </div>
            )}

            {/* Status */}
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground w-20">Status</span>
              <StatusSelector
                status={localCard.status}
                onSelect={(status) => handleUpdate({ status })}
              />
            </div>

            {/* Priority */}
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground w-20">Priority</span>
              <PrioritySelector
                priority={localCard.priority}
                onSelect={(priority) => handleUpdate({ priority })}
              />
            </div>

            {/* Due Date */}
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground w-20">Due Date</span>
              <DateSelector
                date={localCard.dueDate}
                onSelect={(dueDate) => handleUpdate({ dueDate })}
              />
            </div>

            {/* Estimate */}
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground w-20">Estimate</span>
              <EstimateInput
                value={localCard.estimatedTime}
                onChange={(estimatedTime) => handleUpdate({ estimatedTime })}
              />
            </div>

            {/* Labels */}
            <div className="flex items-center gap-3 col-span-2">
              <span className="text-sm text-muted-foreground w-20">Labels</span>
              <div className="flex items-center gap-2">
                {localCard.labels.map((label) => (
                  <div
                    key={label.id}
                    className="h-6 px-3 rounded-md text-xs font-medium text-white flex items-center cursor-pointer hover:opacity-80 transition-opacity"
                    style={{ backgroundColor: label.color }}
                  >
                    {label.name}
                  </div>
                ))}
                <button className="w-6 h-6 rounded-md border border-dashed border-border hover:border-muted-foreground flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                  <PlusIcon size={12} />
                </button>
              </div>
            </div>

            {/* Depends On */}
            <div className="flex items-start gap-3 col-span-2">
              <span className="text-sm text-muted-foreground w-20 pt-0.5">Depends on</span>
              <div className="flex items-center gap-2 flex-wrap">
                {localCard.dependsOn.map((dep) => (
                  <div
                    key={dep.id}
                    className={cn(
                      'flex items-center gap-1.5 px-2 py-1 rounded-md text-xs cursor-pointer hover:opacity-80 transition-opacity',
                      dep.done ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
                    )}
                  >
                    {dep.done && <CheckIcon size={10} />}
                    <span className={cn(dep.done && 'line-through')}>{dep.title}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Blocking */}
            <div className="flex items-start gap-3 col-span-2">
              <span className="text-sm text-muted-foreground w-20 pt-0.5">Blocking</span>
              <div className="flex items-center gap-2 flex-wrap">
                {localCard.blocking.map((dep) => (
                  <div key={dep.id} className="flex items-center gap-1.5 px-2 py-1 rounded-md text-xs bg-warning/10 text-warning cursor-pointer hover:opacity-80 transition-opacity">
                    <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                    {dep.title}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 4. DESCRIPTION */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <TextIcon size={16} className="text-muted-foreground" />
              Description
            </div>
          </div>
          <div className="pl-6">
            <EditableDescription
              value={localCard.description}
              onChange={(description) => handleUpdate({ description })}
            />
          </div>
        </div>

        {/* 5. CHECKLIST */}
        <ChecklistSection
          items={localCard.checklist}
          onUpdate={(checklist) => handleUpdate({ checklist })}
        />

        {/* 6. ATTACHMENTS GRID */}
        {attachments && attachments.length > 0 && (
          <div className="mt-6 pb-4">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground mb-3">
              <SparkIcon size={14} />
              Attachments
            </div>
            <div className="pl-6">
              <AttachmentGrid attachments={attachments} cardId={cardId!} />
            </div>
          </div>
        )}
      </div>
    </ScrollArea>
  )
}
