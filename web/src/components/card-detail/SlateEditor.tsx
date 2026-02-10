// =============================================================================
// SLATE EDITOR
// TipTap-based rich text editor for card quick notes
// =============================================================================

import { useEffect, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { toast } from 'sonner'
import { useWorkspace } from '@/providers/workspace-provider'
import { api } from '@/lib/api'

interface SlateEditorProps {
  cardId: string
  initialContent?: string
  onSlateChange?: (slate: string) => void
}

export function SlateEditor({ cardId, initialContent, onSlateChange }: SlateEditorProps) {
  const { workspaceSlug } = useWorkspace()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const editor = useEditor({
    extensions: [StarterKit],
    content: initialContent || '',
    editorProps: {
      attributes: {
        class: 'prose prose-sm dark:prose-invert max-w-none outline-hidden min-h-[80px] text-sm',
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(() => {
        const html = ed.getHTML()
        api.updateCard(workspaceSlug, cardId, { slate: html })
          .catch(() => toast.error('Failed to save notes'))
        onSlateChange?.(html)
      }, 800)
    },
  }, [cardId])

  useEffect(() => {
    if (editor && !editor.isDestroyed) {
      editor.commands.setContent(initialContent || '')
    }
  }, [cardId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    }
  }, [])

  if (!editor) return null

  return <EditorContent editor={editor} />
}
