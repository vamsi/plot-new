// =============================================================================
// TASK DETAILS COMPONENT
// Artifact-centric layout: Title → Primary Props → Extended Props → Description
// (collapsible) → Artifact Canvas → Acceptance Criteria → Checklist
// =============================================================================

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
// NOTE: We intentionally do NOT use Radix ScrollArea here.
// Its viewport uses `display: table; min-width: 100%` which lets content
// expand wider than the visible area, causing horizontal overflow that is
// clipped with no way to scroll. A plain overflow-y-auto div avoids this.
import { Progress } from '@/components/ui/progress'
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
  TooltipProvider,
} from '@/components/ui/tooltip'
import {
  CheckIcon,
  TextIcon,
  ChecklistIcon,
  XIcon,
  ChevronDownIcon,
  SparkIcon,
} from '@/components/icons'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { PrimaryPropertiesBar } from './primary-properties-bar'
import { ExtendedProperties } from './extended-properties'
import { ArtifactCanvas } from './artifact-canvas'
import { ResearchPanel } from './research-panel'
import { DependencySection } from './dependency-section'
import type { TaskDetail, ChecklistItem as ChecklistItemType, Artifact, PhaseConfig, PropertyDefinition, PlotCollaborator, Task, ResearchResult } from '@/types'
import { Loader2 } from 'lucide-react'

// =============================================================================
// PROPS
// =============================================================================

interface TaskDetailsProps {
  task: TaskDetail
  onUpdate?: (updates: Partial<TaskDetail>) => void
  taskId?: string
  artifacts?: Artifact[]
  phases?: PhaseConfig[]
  onArtifactGenerated?: () => void
  onDependencyChanged?: () => void
  propertyDefinitions?: PropertyDefinition[]
  onPropertyValueChange?: (taskId: string, propertyId: string, data: Record<string, unknown> | null) => void
  plotId?: string
  collaborators?: PlotCollaborator[]
  rawTask?: Task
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
        className="w-full text-xl font-semibold text-foreground bg-transparent border-b-2 border-primary outline-hidden"
      />
    )
  }

  return (
    <h1
      onClick={() => {
        setEditValue(value)
        setIsEditing(true)
      }}
      className="text-xl font-semibold text-foreground cursor-text hover:bg-muted/30 rounded px-1 -mx-1 transition-colors"
    >
      {value}
    </h1>
  )
}

// =============================================================================
// COLLAPSIBLE DESCRIPTION
// =============================================================================

function CollapsibleDescription({
  value,
  onChange,
  hasArtifacts,
}: {
  value: string
  onChange: (value: string) => void
  hasArtifacts: boolean
}) {
  const [isEditing, setIsEditing] = useState(false)
  const [editValue, setEditValue] = useState(value)
  const [showFull, setShowFull] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [isTruncated, setIsTruncated] = useState(false)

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

  // Check if content is truncated
  useEffect(() => {
    if (contentRef.current && hasArtifacts) {
      setIsTruncated(contentRef.current.scrollHeight > contentRef.current.clientHeight)
    }
  }, [value, hasArtifacts])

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
          className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-sm text-foreground resize-none overflow-hidden min-h-[100px] focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary leading-relaxed"
        />
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleSave}>Save</Button>
          <Button variant="ghost" size="sm" onClick={() => { setEditValue(value); setIsEditing(false) }}>
            Cancel
          </Button>
        </div>
      </div>
    )
  }

  if (!value) {
    return (
      <div
        onClick={() => { setEditValue(''); setIsEditing(true) }}
        className="text-sm text-muted-foreground/50 italic cursor-text hover:bg-muted/30 rounded p-2 -m-2 transition-colors"
      >
        Add a description...
      </div>
    )
  }

  return (
    <div>
      <div
        ref={contentRef}
        onClick={() => { setEditValue(value); setIsEditing(true) }}
        className={cn(
          'text-sm text-muted-foreground leading-relaxed cursor-text hover:bg-muted/30 rounded p-2 -m-2 transition-colors',
          hasArtifacts && !showFull && 'line-clamp-3'
        )}
      >
        <MarkdownMessage content={value} />
      </div>
      {isTruncated && hasArtifacts && (
        <button
          onClick={(e) => { e.stopPropagation(); setShowFull(v => !v) }}
          className="text-xs text-primary hover:text-primary/80 mt-1 flex items-center gap-0.5"
        >
          <ChevronDownIcon size={12} className={cn('transition-transform', showFull && 'rotate-180')} />
          {showFull ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  )
}

// =============================================================================
// CHECKLIST SECTION (compact)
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
  const [expanded, setExpanded] = useState(false)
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

  const checked = items.filter((i) => i.checked).length
  const progress = items.length > 0 ? Math.round((checked / items.length) * 100) : 0

  return (
    <TooltipProvider delayDuration={0}>
      <div>
        {/* Compact header with toggle */}
        <button
          onClick={() => setExpanded(v => !v)}
          className="flex items-center gap-3 w-full group"
        >
          <div className="flex items-center gap-2 text-sm font-medium text-foreground">
            <ChecklistIcon size={16} className="text-muted-foreground" />
            Sub-tasks
          </div>
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Progress value={progress} className="flex-1 h-1.5" />
            <span className="text-xs text-muted-foreground flex-shrink-0">{checked}/{items.length}</span>
          </div>
          <ChevronDownIcon
            size={14}
            className={cn(
              'text-muted-foreground transition-transform flex-shrink-0',
              !expanded && '-rotate-90'
            )}
          />
        </button>

        {/* Expanded content */}
        {expanded && (
          <div className="mt-3">
            {/* Checklist Items */}
            <div className="space-y-1 mb-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 py-1.5 px-2 -mx-2 rounded-lg hover:bg-muted/30 group"
                >
                  <button
                    onClick={() => toggleItem(item.id)}
                    className={cn(
                      'w-4.5 h-4.5 rounded border-2 flex items-center justify-center transition-colors flex-shrink-0',
                      item.checked ? 'bg-primary border-primary' : 'border-muted-foreground/40 hover:border-primary'
                    )}
                  >
                    {item.checked && <CheckIcon size={10} className="text-white" />}
                  </button>
                  {editingId === item.id ? (
                    <input
                      autoFocus
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onBlur={saveEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveEdit()
                        if (e.key === 'Escape') { setEditingId(null); setEditText('') }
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
            <div className="flex items-center gap-2">
              <input
                ref={addInputRef}
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addItem()}
                placeholder="Add an item"
                className="flex-1 h-8 px-3 rounded-lg border border-border bg-transparent text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-hidden focus:ring-2 focus:ring-primary/50 focus:border-primary transition-colors"
              />
            </div>
            {newItemText && (
              <div className="flex items-center gap-2 mt-2">
                <Button size="sm" onClick={addItem}>Add</Button>
                <Button variant="ghost" size="sm" onClick={() => setNewItemText('')}>Cancel</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function TaskDetails({
  task,
  onUpdate,
  taskId,
  artifacts,
  phases = [],
  onArtifactGenerated,
  onDependencyChanged,
  propertyDefinitions = [],
  onPropertyValueChange,
  plotId,
  collaborators,
  rawTask,
}: TaskDetailsProps) {
  const [localTask, setLocalTask] = useState(task)
  const [researchResult, setResearchResult] = useState<ResearchResult | null>(null)
  const [researchLoading, setResearchLoading] = useState(false)

  useEffect(() => {
    setLocalTask(task)
  }, [task])

  const handleUpdate = (updates: Partial<TaskDetail>) => {
    setLocalTask((prev) => ({ ...prev, ...updates }))
    onUpdate?.(updates)
  }

  const handleResearch = async () => {
    if (!taskId) return
    setResearchLoading(true)
    try {
      const result = await api.researchTask(taskId)
      setResearchResult(result)
    } catch {
      // silently fail
    } finally {
      setResearchLoading(false)
    }
  }

  const handleApplyResearch = (result: ResearchResult) => {
    if (result.enhanced_description) {
      handleUpdate({ description: result.enhanced_description })
    }
    setResearchResult(null)
  }

  const hasArtifacts = (artifacts?.length ?? 0) > 0

  return (
    <div className="flex-1 min-h-0 overflow-y-auto">
      <div className="p-6 space-y-5 overflow-x-hidden">
        {/* 1. TITLE */}
        <div className="flex items-start gap-3">
          <button
            onClick={() => handleUpdate({ status: localTask.status === 'done' ? 'todo' : 'done' })}
            className={cn(
              'w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 mt-0.5 transition-colors',
              localTask.status === 'done' ? 'bg-green-500 border-green-500' : 'border-muted-foreground/40 hover:border-primary'
            )}
          >
            {localTask.status === 'done' && <CheckIcon size={12} className="text-white" />}
          </button>
          <div className="flex-1">
            <EditableTitle
              value={localTask.title}
              onChange={(title) => handleUpdate({ title })}
            />
          </div>
        </div>

        {/* 2. PRIMARY PROPERTIES — compact chip row */}
        <PrimaryPropertiesBar
          task={localTask}
          phases={phases}
          collaborators={collaborators}
          onUpdate={handleUpdate}
        />

        {/* 3. EXTENDED PROPERTIES — collapsible */}
        <ExtendedProperties
          task={localTask}
          propertyDefinitions={propertyDefinitions}
          onPropertyValueChange={onPropertyValueChange}
          taskId={taskId}
          plotId={plotId}
          collaborators={collaborators}
          rawTask={rawTask}
        />

        {/* 4. DESCRIPTION — brief, collapsible */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2 text-sm font-medium text-foreground">
              <TextIcon size={14} className="text-muted-foreground" />
              Description
            </div>
            {taskId && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-xs h-7"
                onClick={handleResearch}
                disabled={researchLoading}
              >
                {researchLoading ? <Loader2 className="size-3 animate-spin" /> : <SparkIcon size={12} />}
                Research
              </Button>
            )}
          </div>
          <CollapsibleDescription
            value={localTask.description}
            onChange={(description) => handleUpdate({ description })}
            hasArtifacts={hasArtifacts}
          />
        </div>

        {/* 4b. RESEARCH PANEL — AI research results */}
        {researchResult && (
          <ResearchPanel
            result={researchResult}
            onApply={handleApplyResearch}
            onDismiss={() => setResearchResult(null)}
          />
        )}

        {/* 5. ARTIFACT CANVAS — the star of the show */}
        <div className="min-w-0">
          <ArtifactCanvas
            artifacts={artifacts || []}
            taskId={taskId || ''}
            taskTitle={localTask.title}
            artifactHints={localTask.artifactHints}
            onArtifactGenerated={onArtifactGenerated}
          />
        </div>

        {/* 6. DEPENDENCIES — blocked-by / blocking */}
        {taskId && (
          <DependencySection
            taskId={taskId}
            dependsOn={localTask.dependsOn}
            blocking={localTask.blocking}
            onDependencyChange={onDependencyChanged}
          />
        )}

        {/* 7. SUB-TASKS — compact, collapsible */}
        {localTask.checklist.length > 0 && (
          <ChecklistSection
            items={localTask.checklist}
            onUpdate={(checklist) => handleUpdate({ checklist })}
          />
        )}
      </div>
    </div>
  )
}
