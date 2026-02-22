// =============================================================================
// CUSTOM PROPERTY EDITOR
// Renders the correct inline editor per property_type.
// Also handles system properties (status, priority, due_date, assigned_to)
// when task + onTaskUpdate are provided, delegating to the specialized editors.
// =============================================================================

import type { PropertyDefinition, PropertyValueData, PlotCollaborator, Task } from '@/types'
import type { EditorVariant } from './types'
import { PROPERTY_TYPE_CONFIG, getStatusOptions, getPriorityOptions } from './constants'
import {
  TextEditor,
  NumberEditor,
  UrlEditor,
  DateEditor,
  CheckboxEditor,
  SelectEditor,
  MultiSelectEditor,
  PersonEditor,
} from './editors'
import {
  StatusEditor,
  PriorityEditor,
  DueDateEditor,
  AssigneeEditor,
} from './property-editors'

// =============================================================================
// PROPS
// =============================================================================

interface CustomPropertyEditorProps {
  definition: PropertyDefinition
  value?: PropertyValueData
  onValueChange: (data: Record<string, unknown> | null) => void
  variant?: EditorVariant
  collaborators?: PlotCollaborator[]
  /** Task object — required for system property rendering */
  task?: Task
  /** Callback to update the task — required for system property rendering */
  onTaskUpdate?: (updates: Partial<Task>) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function CustomPropertyEditor({
  definition,
  value,
  onValueChange,
  variant = 'full',
  collaborators = [],
  task,
  onTaskUpdate,
}: CustomPropertyEditorProps) {
  // ---------------------------------------------------------------------------
  // System property dispatch
  // When a definition has a system_key and we have task + onTaskUpdate,
  // delegate to the specialized system editors instead of custom editors.
  // ---------------------------------------------------------------------------
  if (definition.system_key && task && onTaskUpdate) {
    let editor: React.ReactNode = null

    // Build a minimal PropertyDefinition array for the helper functions
    const defsForLookup = [definition]

    switch (definition.system_key) {
      case 'status':
        editor = (
          <StatusEditor
            status={task.status}
            onSelect={s => onTaskUpdate({ status: s })}
            options={definition.options?.length ? getStatusOptions(defsForLookup) : undefined}
          />
        )
        break
      case 'priority':
        editor = (
          <PriorityEditor
            priority={task.priority}
            onSelect={p => onTaskUpdate({ priority: p })}
            variant={variant === 'cell' ? 'compact' : variant}
            options={definition.options?.length ? getPriorityOptions(defsForLookup) : undefined}
          />
        )
        break
      case 'due_date':
        editor = (
          <DueDateEditor
            dueDate={task.due_date}
            status={task.status}
            onSelect={d => onTaskUpdate({ due_date: d ?? undefined })}
            variant={variant === 'cell' ? 'compact' : variant}
          />
        )
        break
      case 'assigned_to':
        editor = (
          <AssigneeEditor
            assignedToId={task.assigned_to_id}
            onSelect={id => onTaskUpdate({ assigned_to_id: id ?? undefined })}
            collaborators={collaborators}
            variant={variant === 'cell' ? 'avatar' : variant}
          />
        )
        break
      case 'phase':
        // Phase is always rendered separately by views (group headers, etc.)
        return null
      default:
        // Unknown system_key — fall through to custom rendering
        break
    }

    if (editor) {
      return (
        <div onClick={e => e.stopPropagation()}>
          {editor}
        </div>
      )
    }
  }

  const typeConfig = PROPERTY_TYPE_CONFIG[definition.property_type]
  if (!typeConfig) return null

  const baseProps = { value, onValueChange, variant }

  let editor: React.ReactNode = null

  switch (definition.property_type) {
    case 'select':
      editor = <SelectEditor definition={definition} {...baseProps} />
      break
    case 'multi_select':
      editor = (
        <MultiSelectEditor
          definition={definition}
          {...baseProps}
          onMultiSelectChange={optionIds => onValueChange({ option_ids: optionIds })}
        />
      )
      break
    case 'text':
      editor = <TextEditor {...baseProps} />
      break
    case 'number':
      editor = <NumberEditor {...baseProps} />
      break
    case 'date':
      editor = <DateEditor {...baseProps} />
      break
    case 'checkbox':
      editor = <CheckboxEditor {...baseProps} />
      break
    case 'url':
      editor = <UrlEditor {...baseProps} />
      break
    case 'person':
      editor = <PersonEditor {...baseProps} collaborators={collaborators} />
      break
    default:
      return null
  }

  // Single propagation boundary — prevents clicks from bubbling to parent rows/cards
  return (
    <div onClick={e => e.stopPropagation()}>
      {editor}
    </div>
  )
}
