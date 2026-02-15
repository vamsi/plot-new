// =============================================================================
// OVERVIEW VIEW
// Plan document page with Tiptap editor (left) and attachments panel (right)
// =============================================================================

import { useEffect, useMemo } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import { FileText, Paperclip } from 'lucide-react'
import { ATTACHMENT_ICONS } from '@/constants'
import type { AttachmentIconType } from '@/constants'
import type { Attachment } from '@/types'
import { createEditorExtensions, createSlashCommand, BubbleToolbar, FixedToolbar } from './editor'
import type { OverviewData } from '@/hooks/use-overview'

// =============================================================================
// PROPS
// =============================================================================

interface AttachmentGroup {
  cardId: string
  cardTitle: string
  attachments: Attachment[]
}

interface OverviewViewProps {
  planId: string
  initialContent: string
  initialBlob?: Record<string, unknown>
  attachmentsByCard: AttachmentGroup[]
  isLoadingAttachments: boolean
  onContentChange: (data: OverviewData) => void
  onCardClick?: (cardId: string) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function OverviewView({
  initialContent,
  initialBlob,
  attachmentsByCard,
  isLoadingAttachments,
  onContentChange,
  onCardClick,
}: OverviewViewProps) {
  const slashCommand = useMemo(() => createSlashCommand(), [])
  const extensions = useMemo(() => createEditorExtensions(slashCommand), [slashCommand])

  const editor = useEditor({
    extensions,
    content: initialBlob || initialContent || '',
    editorProps: {
      attributes: {
        class: 'overview-editor focus:outline-none min-h-[calc(100vh-8rem)] px-10 py-6',
      },
    },
    onUpdate: ({ editor }) => {
      onContentChange({
        blob: editor.getJSON(),
        text: editor.getText(),
        html: editor.getHTML(),
      })
    },
  })

  // Sync content when initialBlob/initialContent changes (e.g. plan reload)
  useEffect(() => {
    if (!editor || editor.isFocused) return

    if (initialBlob) {
      const currentBlob = JSON.stringify(editor.getJSON())
      const newBlob = JSON.stringify(initialBlob)
      if (currentBlob !== newBlob) {
        editor.commands.setContent(initialBlob)
      }
    } else if (initialContent !== undefined) {
      const currentContent = editor.getHTML()
      if (currentContent !== initialContent) {
        editor.commands.setContent(initialContent || '')
      }
    }
  }, [initialBlob, initialContent]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-full overflow-hidden">
      {/* Left: Editor */}
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        {/* Fixed toolbar */}
        {editor && <FixedToolbar editor={editor} />}

        {/* Editor content */}
        <div className="flex-1 overflow-y-auto relative">
          {editor && <BubbleToolbar editor={editor} />}
          <EditorContent editor={editor} />
        </div>
      </div>

      {/* Right: Attachments panel */}
      <aside className="w-72 border-l border-border bg-muted/20 flex flex-col flex-shrink-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-border flex items-center gap-2">
          <Paperclip size={14} className="text-muted-foreground" />
          <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
            Attachments
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2">
          {isLoadingAttachments ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          ) : attachmentsByCard.length === 0 ? (
            <div className="text-center py-8">
              <Paperclip size={20} className="text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">
                Attachments from cards will appear here
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {attachmentsByCard.map((group) => (
                <div key={group.cardId}>
                  <button
                    onClick={() => onCardClick?.(group.cardId)}
                    className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors truncate w-full text-left mb-1.5 px-1"
                    title={group.cardTitle}
                  >
                    {group.cardTitle}
                  </button>
                  <div className="space-y-0.5">
                    {group.attachments.map((att) => (
                      <AttachmentItem key={att.id} attachment={att} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  )
}

// =============================================================================
// SUB-COMPONENTS
// =============================================================================

function AttachmentItem({ attachment }: { attachment: Attachment }) {
  const iconKey = attachment.type_label as AttachmentIconType | undefined
  const IconComponent = iconKey && ATTACHMENT_ICONS[iconKey]
    ? ATTACHMENT_ICONS[iconKey]
    : FileText

  return (
    <div className="flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-accent/50 transition-colors group">
      <div
        className="w-5 h-5 rounded flex items-center justify-center flex-shrink-0"
        style={{ backgroundColor: attachment.type_color ? `${attachment.type_color}20` : undefined }}
      >
        <IconComponent
          size={12}
          style={{ color: attachment.type_color || undefined }}
          className={attachment.type_color ? '' : 'text-muted-foreground'}
        />
      </div>
      <span className="text-xs text-foreground truncate flex-1">
        {attachment.title}
      </span>
      {attachment.type_label && (
        <span
          className="text-[10px] px-1.5 py-0.5 rounded-full flex-shrink-0"
          style={{
            backgroundColor: attachment.type_color ? `${attachment.type_color}15` : undefined,
            color: attachment.type_color || undefined,
          }}
        >
          {attachment.type_label}
        </span>
      )}
    </div>
  )
}
