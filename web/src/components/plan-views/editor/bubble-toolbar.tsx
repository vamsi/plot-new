// =============================================================================
// BUBBLE TOOLBAR
// Floating formatting toolbar shown on text selection
// =============================================================================

import { useCallback } from 'react'
import { BubbleMenu } from '@tiptap/react/menus'
import type { Editor } from '@tiptap/react'
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Code,
  Link,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// =============================================================================
// PROPS
// =============================================================================

interface BubbleToolbarProps {
  editor: Editor
}

// =============================================================================
// COMPONENT
// =============================================================================

export function BubbleToolbar({ editor }: BubbleToolbarProps) {
  const toggleLink = useCallback(() => {
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
      return
    }
    const url = window.prompt('Enter URL:')
    if (url) {
      editor.chain().focus().setLink({ href: url }).run()
    }
  }, [editor])

  return (
    <BubbleMenu
      editor={editor}
      shouldShow={({ editor, state }) => {
        const { from, to } = state.selection
        if (from === to) return false
        if (editor.isActive('codeBlock')) return false
        return true
      }}
      options={{ placement: 'top', offset: 8 }}
    >
      <div className="bg-popover border border-border rounded-lg shadow-lg p-1 flex items-center gap-0.5">
        {/* Format group */}
        <BubbleButton
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
        >
          <Bold size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
        >
          <Italic size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline"
        >
          <Underline size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Strikethrough"
        >
          <Strikethrough size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
          title="Code"
        >
          <Code size={14} />
        </BubbleButton>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Insert group */}
        <BubbleButton
          active={editor.isActive('link')}
          onClick={toggleLink}
          title="Link"
        >
          <Link size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive('highlight')}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
          title="Highlight"
        >
          <Highlighter size={14} />
        </BubbleButton>

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Alignment group */}
        <BubbleButton
          active={editor.isActive({ textAlign: 'left' })}
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          title="Align left"
        >
          <AlignLeft size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive({ textAlign: 'center' })}
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          title="Align center"
        >
          <AlignCenter size={14} />
        </BubbleButton>
        <BubbleButton
          active={editor.isActive({ textAlign: 'right' })}
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          title="Align right"
        >
          <AlignRight size={14} />
        </BubbleButton>
      </div>
    </BubbleMenu>
  )
}

// =============================================================================
// BUTTON
// =============================================================================

function BubbleButton({
  active,
  onClick,
  title,
  children,
}: {
  active: boolean
  onClick: () => void
  title: string
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        'p-1.5 rounded transition-colors',
        active
          ? 'bg-accent text-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-accent/50'
      )}
    >
      {children}
    </button>
  )
}
