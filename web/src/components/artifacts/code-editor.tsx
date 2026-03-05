// =============================================================================
// CODE EDITOR
// Enhanced code textarea with filename/language fields and tab support.
// Saves as { filename, language, content } to preserve structured format.
//
// NOTE: Uncontrolled component — props are only read on mount. The parent
// hook resets editing on artifactId change, unmounting/remounting this
// component with fresh props. See artifact-rich-editor.tsx for details.
// =============================================================================

import { useState, useCallback, useRef, useEffect } from 'react'

interface CodeEditorProps {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
}

export function CodeEditor({ content, onChange }: CodeEditorProps) {
  const [filename, setFilename] = useState(
    typeof content.filename === 'string' ? content.filename : '',
  )
  const [language, setLanguage] = useState(
    typeof content.language === 'string' ? content.language : '',
  )
  const [code, setCode] = useState(
    typeof content.content === 'string' ? content.content : '',
  )
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const emit = useCallback(
    (f: string, l: string, c: string) => {
      onChange({ filename: f, language: l, content: c })
    },
    [onChange],
  )

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = textareaRef.current.scrollHeight + 'px'
    }
  }, [code])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const ta = textareaRef.current
      if (!ta) return
      const start = ta.selectionStart
      const end = ta.selectionEnd
      const newCode = code.substring(0, start) + '  ' + code.substring(end)
      setCode(newCode)
      emit(filename, language, newCode)
      // Restore cursor
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2
      })
    }
  }

  return (
    <div className="space-y-3">
      {/* File metadata */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 flex-1">
          <label className="text-xs font-medium text-muted-foreground flex-shrink-0">File</label>
          <input
            type="text"
            value={filename}
            onChange={(e) => {
              setFilename(e.target.value)
              emit(e.target.value, language, code)
            }}
            className="flex-1 text-sm px-2 py-1.5 rounded-md border border-border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="filename.ext"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-muted-foreground flex-shrink-0">Language</label>
          <input
            type="text"
            value={language}
            onChange={(e) => {
              setLanguage(e.target.value)
              emit(filename, e.target.value, code)
            }}
            className="w-28 text-sm px-2 py-1.5 rounded-md border border-border bg-background focus:outline-none focus:ring-1 focus:ring-primary"
            placeholder="e.g. python"
          />
        </div>
      </div>

      {/* Code textarea */}
      <div className="border border-border rounded-lg overflow-hidden bg-muted/30">
        <div className="px-3 py-1.5 border-b border-border bg-muted/50 flex items-center gap-2">
          {filename && (
            <span className="text-xs font-mono text-muted-foreground">{filename}</span>
          )}
          {language && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground uppercase">
              {language}
            </span>
          )}
        </div>
        <textarea
          ref={textareaRef}
          value={code}
          onChange={(e) => {
            setCode(e.target.value)
            emit(filename, language, e.target.value)
          }}
          onKeyDown={handleKeyDown}
          className="w-full px-4 py-3 text-sm font-mono bg-transparent resize-none outline-none leading-relaxed min-h-[200px] overflow-hidden"
          placeholder="// Write your code here..."
          spellCheck={false}
        />
      </div>
    </div>
  )
}
