// =============================================================================
// CUSTOM PROPERTY EDITOR
// Renders the correct inline editor per property_type.
// =============================================================================

import type { PropertyDefinition, PropertyValueData, PlanCollaborator } from '@/types'
import type { EditorVariant } from './types'
import { PROPERTY_TYPE_CONFIG } from './constants'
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

// =============================================================================
// PROPS
// =============================================================================

interface CustomPropertyEditorProps {
  definition: PropertyDefinition
  value?: PropertyValueData
  onValueChange: (data: Record<string, unknown> | null) => void
  variant?: EditorVariant
  collaborators?: PlanCollaborator[]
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
}: CustomPropertyEditorProps) {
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
