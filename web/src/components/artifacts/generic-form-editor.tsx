// =============================================================================
// GENERIC FORM EDITOR
// Form editor driven by renderConfig from block registry for community/custom types.
// Maps each `as` value to an appropriate form input.
// =============================================================================

import { useState, useCallback } from 'react'
import { PlusIcon, Trash2 } from 'lucide-react'
import { ArtifactMarkdownEditor } from './artifact-rich-editor'

interface RenderFieldConfig {
  field: string
  as: string
  label?: string
  title?: string
  body?: string
}

interface GenericFormEditorProps {
  content: Record<string, unknown>
  renderConfig: RenderFieldConfig[]
  onChange: (content: Record<string, unknown>) => void
}

export function GenericFormEditor({ content, renderConfig, onChange }: GenericFormEditorProps) {
  const [localContent, setLocalContent] = useState<Record<string, unknown>>({ ...content })

  const updateField = useCallback(
    (field: string, value: unknown) => {
      setLocalContent((prev) => {
        const next = { ...prev, [field]: value }
        onChange(next)
        return next
      })
    },
    [onChange],
  )

  return (
    <div className="space-y-4">
      {renderConfig.map((config) => (
        <FieldEditor
          key={config.field}
          config={config}
          value={localContent[config.field]}
          onChange={(v) => updateField(config.field, v)}
        />
      ))}
    </div>
  )
}

// =============================================================================
// FIELD EDITOR DISPATCH
// =============================================================================

function FieldEditor({
  config,
  value,
  onChange,
}: {
  config: RenderFieldConfig
  value: unknown
  onChange: (value: unknown) => void
}) {
  switch (config.as) {
    case 'heading':
    case 'text':
      return (
        <TextFieldEditor
          label={config.label || config.field}
          value={typeof value === 'string' ? value : ''}
          onChange={onChange}
          isHeading={config.as === 'heading'}
        />
      )

    case 'markdown':
      return (
        <MarkdownFieldEditor
          label={config.label || config.field}
          value={typeof value === 'string' ? value : ''}
          onChange={onChange}
        />
      )

    case 'tags':
      return (
        <TagsFieldEditor
          label={config.label || config.field}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
        />
      )

    case 'numbered-list':
      return (
        <ListFieldEditor
          label={config.label || config.field}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
          ordered
        />
      )

    case 'checklist':
      return (
        <ChecklistFieldEditor
          label={config.label || config.field}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
        />
      )

    case 'cards':
      return (
        <CardsFieldEditor
          label={config.label || config.field}
          value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []}
          onChange={onChange}
          titleKey={config.title}
          bodyKey={config.body}
        />
      )

    case 'table':
      return (
        <TableFieldEditor
          label={config.label || config.field}
          value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []}
          onChange={onChange}
        />
      )

    default:
      return (
        <TextFieldEditor
          label={config.label || config.field}
          value={typeof value === 'string' ? value : JSON.stringify(value ?? '', null, 2)}
          onChange={onChange}
        />
      )
  }
}

// =============================================================================
// FIELD EDITORS
// =============================================================================

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="block text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1.5">
      {children}
    </label>
  )
}

function TextFieldEditor({
  label,
  value,
  onChange,
  isHeading,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  isHeading?: boolean
}) {
  return (
    <div>
      {!isHeading && <FieldLabel>{label}</FieldLabel>}
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full bg-transparent outline-none border-b border-transparent focus:border-border px-1 py-1 ${
          isHeading ? 'text-lg font-semibold' : 'text-sm'
        }`}
        placeholder={label}
      />
    </div>
  )
}

function MarkdownFieldEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <ArtifactMarkdownEditor
        initialContent={value}
        onChange={onChange}
        placeholder={`Enter ${label.toLowerCase()}...`}
      />
    </div>
  )
}

function TagsFieldEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: string[]
  onChange: (v: string[]) => void
}) {
  const [inputValue, setInputValue] = useState('')

  const addTag = () => {
    const tag = inputValue.trim()
    if (tag && !value.includes(tag)) {
      onChange([...value, tag])
      setInputValue('')
    }
  }

  const removeTag = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {value.map((tag, i) => (
          <span
            key={i}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-muted text-xs"
          >
            {tag}
            <button
              onClick={() => removeTag(i)}
              className="text-muted-foreground hover:text-destructive"
            >
              ×
            </button>
          </span>
        ))}
      </div>
      <input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault()
            addTag()
          }
        }}
        className="text-sm px-2 py-1.5 rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary w-full"
        placeholder="Type and press Enter..."
      />
    </div>
  )
}

function ListFieldEditor({
  label,
  value,
  onChange,
  ordered,
}: {
  label: string
  value: string[]
  onChange: (v: string[]) => void
  ordered?: boolean
}) {
  const updateItem = (idx: number, text: string) => {
    const next = [...value]
    next[idx] = text
    onChange(next)
  }

  const removeItem = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  const addItem = () => {
    onChange([...value, ''])
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="space-y-1">
        {value.map((item, i) => (
          <div key={i} className="flex items-center gap-2 group">
            <span className="text-xs text-muted-foreground w-5 text-right flex-shrink-0">
              {ordered ? `${i + 1}.` : '•'}
            </span>
            <input
              type="text"
              value={item}
              onChange={(e) => updateItem(i, e.target.value)}
              className="flex-1 text-sm bg-transparent outline-none border-b border-transparent focus:border-border px-1 py-0.5"
              placeholder="Item text..."
            />
            <button
              onClick={() => removeItem(i)}
              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
      <button
        onClick={addItem}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-1 py-1 mt-1 rounded hover:bg-muted transition-colors"
      >
        <PlusIcon size={12} />
        Add item
      </button>
    </div>
  )
}

function ChecklistFieldEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: string[]
  onChange: (v: string[]) => void
}) {
  const updateItem = (idx: number, text: string) => {
    const next = [...value]
    next[idx] = text
    onChange(next)
  }

  const removeItem = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  const addItem = () => {
    onChange([...value, ''])
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="space-y-1">
        {value.map((item, i) => (
          <div key={i} className="flex items-center gap-2 group">
            <div className="w-4 h-4 rounded border border-border flex-shrink-0" />
            <input
              type="text"
              value={item}
              onChange={(e) => updateItem(i, e.target.value)}
              className="flex-1 text-sm bg-transparent outline-none border-b border-transparent focus:border-border px-1 py-0.5"
              placeholder="Checklist item..."
            />
            <button
              onClick={() => removeItem(i)}
              className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
      <button
        onClick={addItem}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-1 py-1 mt-1 rounded hover:bg-muted transition-colors"
      >
        <PlusIcon size={12} />
        Add item
      </button>
    </div>
  )
}

function CardsFieldEditor({
  label,
  value,
  onChange,
  titleKey = 'title',
  bodyKey = 'body',
}: {
  label: string
  value: Record<string, unknown>[]
  onChange: (v: Record<string, unknown>[]) => void
  titleKey?: string
  bodyKey?: string
}) {
  const updateCard = (idx: number, patch: Record<string, unknown>) => {
    const next = value.map((card, i) => (i === idx ? { ...card, ...patch } : card))
    onChange(next)
  }

  const removeCard = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  const addCard = () => {
    onChange([...value, { [titleKey]: '', [bodyKey]: '' }])
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="space-y-2">
        {value.map((card, i) => (
          <div key={i} className="border border-border rounded-lg p-3 space-y-2 group relative">
            <button
              onClick={() => removeCard(i)}
              className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5"
            >
              <Trash2 size={12} />
            </button>
            <input
              type="text"
              value={typeof card[titleKey] === 'string' ? card[titleKey] as string : ''}
              onChange={(e) => updateCard(i, { [titleKey]: e.target.value })}
              className="w-full text-sm font-medium bg-transparent outline-none"
              placeholder="Card title..."
            />
            <textarea
              value={typeof card[bodyKey] === 'string' ? card[bodyKey] as string : ''}
              onChange={(e) => updateCard(i, { [bodyKey]: e.target.value })}
              className="w-full text-sm bg-transparent outline-none resize-none min-h-[60px]"
              placeholder="Card content..."
            />
          </div>
        ))}
      </div>
      <button
        onClick={addCard}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-1 py-1 mt-2 rounded hover:bg-muted transition-colors"
      >
        <PlusIcon size={12} />
        Add card
      </button>
    </div>
  )
}

function TableFieldEditor({
  label,
  value,
  onChange,
}: {
  label: string
  value: Record<string, unknown>[]
  onChange: (v: Record<string, unknown>[]) => void
}) {
  // Derive headers from object keys
  const allKeys = Array.from(
    new Set(value.flatMap((row) => Object.keys(row))),
  )
  const headers = allKeys.length > 0 ? allKeys : ['key', 'value']

  const updateCell = (rowIdx: number, key: string, val: string) => {
    const next = value.map((row, i) => (i === rowIdx ? { ...row, [key]: val } : row))
    onChange(next)
  }

  const addRow = () => {
    const emptyRow: Record<string, unknown> = {}
    headers.forEach((k) => (emptyRow[k] = ''))
    onChange([...value, emptyRow])
  }

  const removeRow = (idx: number) => {
    onChange(value.filter((_, i) => i !== idx))
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50">
              {headers.map((h) => (
                <th key={h} className="px-3 py-2 text-xs font-semibold text-left">
                  {h}
                </th>
              ))}
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {value.map((row, ri) => (
              <tr key={ri} className="border-t border-border group/row">
                {headers.map((h) => (
                  <td key={h} className="px-0 py-0">
                    <input
                      type="text"
                      value={typeof row[h] === 'string' ? (row[h] as string) : String(row[h] ?? '')}
                      onChange={(e) => updateCell(ri, h, e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-transparent outline-none"
                    />
                  </td>
                ))}
                <td className="w-8 px-1">
                  <button
                    onClick={() => removeRow(ri)}
                    className="opacity-0 group-hover/row:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-1"
                  >
                    <Trash2 size={10} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        onClick={addRow}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-1 py-1 mt-1 rounded hover:bg-muted transition-colors"
      >
        <PlusIcon size={12} />
        Add row
      </button>
    </div>
  )
}
