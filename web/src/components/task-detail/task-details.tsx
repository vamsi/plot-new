// =============================================================================
// TASK DETAILS COMPONENT
// Displays task info with fully editable properties
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Progress } from '@/components/ui/progress'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from '@/components/ui/tooltip'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover'
import {
  CheckIcon,
  PlusIcon,
  TextIcon,
  ChecklistIcon,
  XIcon,
  TrashIcon,
  Logo,
  SparkIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { api } from '@/lib/api'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { AttachmentGrid } from './attachment-grid'
import type { TaskDetail, ChecklistItem as ChecklistItemType, Attachment, PhaseConfig, PropertyDefinition, PlotCollaborator, Task } from '@/types'
import { CustomPropertyEditor, AddPropertyPopover } from '@/components/plot-views/shared'

// =============================================================================
// PROPS
// =============================================================================

interface TaskDetailsProps {
  task: TaskDetail
  onUpdate?: (updates: Partial<TaskDetail>) => void
  taskId?: string
  attachments?: Attachment[]
  phases?: PhaseConfig[]
  onAttachmentGenerated?: () => void
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  plotId?: string
  collaborators?: PlotCollaborator[]
  rawTask?: Task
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
// PROPERTY ROW HELPER
// =============================================================================

function PropertyRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center min-h-[36px] px-3 mx-1 rounded-lg hover:bg-muted/50 transition-colors">
      <span className="text-[13px] text-muted-foreground w-24 flex-shrink-0">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  )
}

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
  const [open, setOpen] = useState(false)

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

  const toDateString = (d: Date) => d.toISOString().split('T')[0]

  const selectAndClose = (value: string) => {
    onSelect(value)
    setOpen(false)
  }

  const shortcuts = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: tomorrow },
    { label: 'Next week', date: nextWeek },
    { label: 'Next month', date: nextMonth },
  ]

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button className="text-sm text-foreground hover:text-primary transition-colors focus:outline-hidden">
          {formattedDate}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-0">
        <div className="px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">Set due date</span>
        </div>
        <Separator />
        <div className="p-1">
          {shortcuts.map((s) => (
            <button
              key={s.label}
              onClick={() => selectAndClose(toDateString(s.date))}
              className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors"
            >
              <span className="flex-1 text-left">{s.label}</span>
              <span className="text-xs text-muted-foreground">
                {s.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
              </span>
            </button>
          ))}
        </div>
        <Separator />
        <div className="p-2">
          <input
            type="date"
            value={date || ''}
            onChange={(e) => {
              if (e.target.value) selectAndClose(e.target.value)
            }}
            className="w-full h-8 px-2 rounded-md border border-border bg-transparent text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary cursor-pointer"
          />
        </div>
      </PopoverContent>
    </Popover>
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

  const autoResize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = el.scrollHeight + 'px'
  }

  useEffect(() => {
    if (isEditing && textareaRef.current) {
      textareaRef.current.focus()
      autoResize(textareaRef.current)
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
          onChange={(e) => {
            setEditValue(e.target.value)
            autoResize(e.target)
          }}
          className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm text-foreground resize-none overflow-hidden min-h-[120px] focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary leading-relaxed"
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
    <TooltipProvider delayDuration={0}>
      <div>
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <ChecklistIcon size={16} className="text-muted-foreground" />
              Sub-tasks
            </div>
            <p className="text-[11px] text-muted-foreground/60 ml-6 mt-0.5">Track your progress on this task</p>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="xs" className="text-muted-foreground hover:text-destructive">
                <TrashIcon size={14} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delete checklist</TooltipContent>
          </Tooltip>
        </div>

        {/* Progress Bar */}
        <div className="flex items-center gap-3 mb-4 pl-6">
          <span className="text-xs text-muted-foreground w-8">{progress}%</span>
          <Progress value={progress} className="flex-1 h-1.5" />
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
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => deleteItem(item.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                  >
                    <XIcon size={14} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>Remove item</TooltipContent>
              </Tooltip>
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
              className="flex-1 h-9 px-3 rounded-lg border border-border bg-transparent text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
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
    </TooltipProvider>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function TaskDetails({ task, onUpdate, taskId, attachments, phases = [], onAttachmentGenerated, propertyDefinitions = [], onPropertyValueChange, plotId, collaborators, rawTask }: TaskDetailsProps) {
  const [localTask, setLocalTask] = useState(task)
  const [generatingHint, setGeneratingHint] = useState<string | null>(null)

  const handleUpdate = (updates: Partial<TaskDetail>) => {
    setLocalTask((prev) => ({ ...prev, ...updates }))
    onUpdate?.(updates)
  }

  const hasLabels = localTask.labels.length > 0

  return (
    <ScrollArea className="flex-1 min-h-0">
      <div className="p-6">
        {/* 1. TITLE */}
        <div className="flex items-start gap-4 mb-6">
          <button
            onClick={() => handleUpdate({ status: localTask.status === 'done' ? 'todo' : 'done' })}
            className={cn(
              'w-7 h-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors',
              localTask.status === 'done' ? 'bg-green-500 border-green-500' : 'border-muted-foreground/40 hover:border-primary'
            )}
          >
            {localTask.status === 'done' && <CheckIcon size={14} className="text-white" />}
          </button>
          <div className="flex-1">
            <EditableTitle
              value={localTask.title}
              onChange={(title) => handleUpdate({ title })}
            />
          </div>
        </div>

        {/* 2. PROPERTIES — Contained box with separator rows */}
        <div className="border border-border rounded-xl py-1 mb-8">
          {phases.length > 0 && (
            <PropertyRow label="Phase">
              <PhaseSelector
                phaseId={localTask.phase_id}
                phaseName={localTask.phaseName}
                phaseColor={localTask.phaseColor}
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
            </PropertyRow>
          )}

          <PropertyRow label="Status">
            <StatusSelector
              status={localTask.status}
              onSelect={(status) => handleUpdate({ status })}
            />
          </PropertyRow>

          <PropertyRow label="Priority">
            <PrioritySelector
              priority={localTask.priority}
              onSelect={(priority) => handleUpdate({ priority })}
            />
          </PropertyRow>

          <PropertyRow label="Due Date">
            <DateSelector
              date={localTask.dueDate}
              onSelect={(dueDate) => handleUpdate({ dueDate })}
            />
          </PropertyRow>

          {localTask.estimatedTime && (
            <PropertyRow label="Estimate">
              <span className="text-sm text-foreground">{localTask.estimatedTime}</span>
            </PropertyRow>
          )}

          {localTask.role && (
            <PropertyRow label="Role">
              <span className="text-sm text-foreground">{localTask.role}</span>
            </PropertyRow>
          )}

          {hasLabels && (
            <PropertyRow label="Labels">
              <div className="flex items-center gap-2 flex-wrap">
                {localTask.labels.map((label) => (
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
            </PropertyRow>
          )}

          {/* Custom Properties */}
          {propertyDefinitions
            .filter(pd => !pd.is_system)
            .sort((a, b) => a.order - b.order)
            .map(pd => {
              return (
                <PropertyRow key={pd.id} label={pd.name}>
                  <CustomPropertyEditor
                    definition={pd}
                    value={rawTask?.properties?.[pd.id]}
                    onValueChange={(data) => {
                      if (taskId && onPropertyValueChange) {
                        onPropertyValueChange(taskId, pd.id, data)
                      }
                    }}
                    variant="full"
                    collaborators={collaborators}
                  />
                </PropertyRow>
              )
            })
          }

          {/* Add a property */}
          {plotId && (
            <div className="px-3 py-2">
              <AddPropertyPopover
                plotId={plotId}
                existingProperties={propertyDefinitions}
                trigger={
                  <button className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                    <PlusIcon size={12} /> Add a property
                  </button>
                }
              />
            </div>
          )}
        </div>

        {/* 3. DESCRIPTION */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <TextIcon size={16} className="text-muted-foreground" />
              Description
            </div>
          </div>
          <div className="pl-6">
            <EditableDescription
              value={localTask.description}
              onChange={(description) => handleUpdate({ description })}
            />
          </div>
        </div>

        {/* 4. ATTACHMENTS GRID + GENERATE */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <Logo size={16} />
              Attachments
            </div>
            {taskId && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="xs" className="gap-1.5 text-muted-foreground hover:text-foreground">
                    <SparkIcon size={14} />
                    <span className="text-xs">Generate</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-56 p-0" align="end">
                  <div className="px-3 py-2">
                    <span className="text-xs font-medium text-muted-foreground">Generate deliverable</span>
                  </div>
                  <Separator />
                  <div className="p-1">
                    {/* Quick options from attachment hints */}
                    {localTask.attachmentHints?.map((hint, i) => (
                      <button
                        key={i}
                        disabled={generatingHint === hint.title}
                        onClick={async () => {
                          setGeneratingHint(hint.title)
                          try {
                            await api.generateAttachmentAI(taskId, { attachment_type: hint.type as 'document' | 'spreadsheet' | 'checklist' | 'email' | 'code', title: hint.title })
                            toast.success(`Generated: ${hint.title}`)
                            onAttachmentGenerated?.()
                          } catch {
                            toast.error('Failed to generate')
                          } finally {
                            setGeneratingHint(null)
                          }
                        }}
                        className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors disabled:opacity-50"
                      >
                        <SparkIcon size={12} className="mr-2 text-primary flex-shrink-0" />
                        <span className="flex-1 text-left truncate">{hint.title}</span>
                        <Badge variant="secondary" className="text-[10px] ml-2">{hint.type}</Badge>
                      </button>
                    ))}
                    {localTask.attachmentHints && localTask.attachmentHints.length > 0 && <Separator className="my-1" />}
                    {/* Standard type options */}
                    {(['document', 'spreadsheet', 'checklist', 'email', 'code'] as const).map((type) => (
                      <button
                        key={type}
                        disabled={generatingHint !== null}
                        onClick={async () => {
                          const title = `${localTask.title} - ${type.charAt(0).toUpperCase() + type.slice(1)}`
                          setGeneratingHint(title)
                          try {
                            await api.generateAttachmentAI(taskId, { attachment_type: type, title })
                            toast.success(`Generated: ${title}`)
                            onAttachmentGenerated?.()
                          } catch {
                            toast.error('Failed to generate')
                          } finally {
                            setGeneratingHint(null)
                          }
                        }}
                        className="flex items-center w-full px-2 py-1.5 text-sm rounded-md hover:bg-accent transition-colors capitalize disabled:opacity-50"
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
          {attachments && attachments.length > 0 && (
            <div className="pl-6">
              <AttachmentGrid attachments={attachments} taskId={taskId!} />
            </div>
          )}
          {(!attachments || attachments.length === 0) && !localTask.attachmentHints?.length && (
            <p className="pl-6 text-sm text-muted-foreground/50 italic">No attachments yet</p>
          )}
        </div>

        {/* 5. SUB-TASKS */}
        <div className="mb-8">
          <ChecklistSection
            items={localTask.checklist}
            onUpdate={(checklist) => handleUpdate({ checklist })}
          />
        </div>
      </div>
    </ScrollArea>
  )
}
