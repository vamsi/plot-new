// =============================================================================
// ARTIFACT MARKDOWN EDITOR
// Styled textarea for editing markdown content (document, email, fallback).
//
// NOTE: This is an intentionally uncontrolled component — `initialContent` is
// only used on mount. The parent (useArtifactEditor hook) resets `editing` to
// false on artifactId change, which unmounts and remounts this component with
// fresh initialContent. If collaborative editing is added in the future, this
// component should be converted to a controlled pattern or accept a `key` prop.
// =============================================================================

import { useState, useRef, useEffect, useCallback } from 'react'

interface ArtifactMarkdownEditorProps {
  /** Initial content — markdown string (only read on mount) */
  initialContent: string
  /** Called with markdown string on each change (no internal debounce — the
   *  parent hook handles save debouncing) */
  onChange: (text: string) => void
  /** Placeholder text */
  placeholder?: string
}

export function ArtifactMarkdownEditor({
  initialContent,
  onChange,
  placeholder = 'Start writing...',
}: ArtifactMarkdownEditorProps) {
  const [value, setValue] = useState(initialContent)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
  }, [value])

  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const text = e.target.value
    setValue(text)
    onChangeRef.current(text)
  }, [])

  return (
    <div className="border border-border rounded-lg overflow-hidden">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        className="w-full px-4 py-3 text-[13px] font-mono bg-transparent resize-none outline-none leading-relaxed min-h-[200px] overflow-hidden"
        placeholder={placeholder}
      />
    </div>
  )
}

// =============================================================================
// EMAIL EDITOR WRAPPER
// Adds subject/to fields above the markdown editor for email artifacts.
// =============================================================================

interface EmailEditorProps {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
}

export function EmailEditor({ content, onChange }: EmailEditorProps) {
  const subject = typeof content.subject === 'string' ? content.subject : ''
  const to = typeof content.to === 'string' ? content.to : ''
  const body = typeof content.body === 'string' ? content.body : ''

  // Use a ref for content to avoid recreating the handler on every render.
  // `content` is a new object on every parent render (from setRawContent),
  // so putting it in useCallback deps would defeat memoization.
  const contentRef = useRef(content)
  contentRef.current = content

  const handleFieldChange = useCallback(
    (field: string, value: string) => {
      onChange({ ...contentRef.current, [field]: value })
    },
    [onChange],
  )

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground w-16 flex-shrink-0">Subject</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => handleFieldChange('subject', e.target.value)}
            className="flex-1 text-sm px-2 py-1.5 rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="Email subject..."
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground w-16 flex-shrink-0">To</label>
          <input
            type="text"
            value={to}
            onChange={(e) => handleFieldChange('to', e.target.value)}
            className="flex-1 text-sm px-2 py-1.5 rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="Recipient..."
          />
        </div>
      </div>
      <div className="border-t border-border pt-3">
        <ArtifactMarkdownEditor
          initialContent={body}
          onChange={(text) => handleFieldChange('body', text)}
          placeholder="Write your email body..."
        />
      </div>
    </div>
  )
}
