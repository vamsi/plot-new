// =============================================================================
// SLASH COMMAND MENU
// Notion-like "/" command palette using @tiptap/suggestion
// =============================================================================

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  forwardRef,
  useImperativeHandle,
} from 'react'
import { Extension, ReactRenderer } from '@tiptap/react'
import { Suggestion } from '@tiptap/suggestion'
import type { SuggestionProps } from '@tiptap/suggestion'
import {
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Code,
  Minus,
  ImageIcon,
  Table,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

// =============================================================================
// COMMAND DEFINITIONS
// =============================================================================

interface SlashCommandItem {
  title: string
  description: string
  icon: LucideIcon
  command: (props: { editor: any; range: any }) => void
}

const COMMANDS: SlashCommandItem[] = [
  {
    title: 'Heading 1',
    description: 'Large section heading',
    icon: Heading1,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 1 }).run()
    },
  },
  {
    title: 'Heading 2',
    description: 'Medium section heading',
    icon: Heading2,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 2 }).run()
    },
  },
  {
    title: 'Heading 3',
    description: 'Small section heading',
    icon: Heading3,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).setHeading({ level: 3 }).run()
    },
  },
  {
    title: 'Bullet List',
    description: 'Unordered list of items',
    icon: List,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).toggleBulletList().run()
    },
  },
  {
    title: 'Numbered List',
    description: 'Ordered list of items',
    icon: ListOrdered,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).toggleOrderedList().run()
    },
  },
  {
    title: 'Task List',
    description: 'Checklist with to-dos',
    icon: CheckSquare,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).toggleTaskList().run()
    },
  },
  {
    title: 'Quote',
    description: 'Blockquote for emphasis',
    icon: Quote,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).toggleBlockquote().run()
    },
  },
  {
    title: 'Code Block',
    description: 'Syntax-highlighted code',
    icon: Code,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).toggleCodeBlock().run()
    },
  },
  {
    title: 'Horizontal Rule',
    description: 'Visual section divider',
    icon: Minus,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).setHorizontalRule().run()
    },
  },
  {
    title: 'Table',
    description: 'Insert a table',
    icon: Table,
    command: ({ editor, range }) => {
      editor.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
    },
  },
  {
    title: 'Image',
    description: 'Insert an image from URL',
    icon: ImageIcon,
    command: ({ editor, range }) => {
      const url = window.prompt('Enter image URL:')
      if (url) {
        editor.chain().focus().deleteRange(range).setImage({ src: url }).run()
      }
    },
  },
]

// =============================================================================
// SLASH COMMAND LIST COMPONENT
// =============================================================================

interface SlashCommandListProps {
  items: SlashCommandItem[]
  command: (item: SlashCommandItem) => void
}

interface SlashCommandListRef {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean
}

const SlashCommandList = forwardRef<SlashCommandListRef, SlashCommandListProps>(
  ({ items, command }, ref) => {
    const [selectedIndex, setSelectedIndex] = useState(0)
    const containerRef = useRef<HTMLDivElement>(null)

    useEffect(() => {
      setSelectedIndex(0)
    }, [items])

    // Scroll selected item into view
    useEffect(() => {
      const container = containerRef.current
      if (!container) return
      const selected = container.children[selectedIndex] as HTMLElement | undefined
      if (selected) {
        selected.scrollIntoView({ block: 'nearest' })
      }
    }, [selectedIndex])

    const selectItem = useCallback(
      (index: number) => {
        const item = items[index]
        if (item) command(item)
      },
      [items, command]
    )

    useImperativeHandle(ref, () => ({
      onKeyDown: ({ event }: { event: KeyboardEvent }) => {
        if (event.key === 'ArrowUp') {
          setSelectedIndex((i) => (i + items.length - 1) % items.length)
          return true
        }
        if (event.key === 'ArrowDown') {
          setSelectedIndex((i) => (i + 1) % items.length)
          return true
        }
        if (event.key === 'Enter') {
          selectItem(selectedIndex)
          return true
        }
        if (event.key === 'Escape') {
          return true
        }
        return false
      },
    }))

    if (items.length === 0) {
      return (
        <div className="slash-command-popup">
          <div className="px-3 py-2 text-xs text-muted-foreground">No results</div>
        </div>
      )
    }

    return (
      <div className="slash-command-popup" ref={containerRef}>
        {items.map((item, index) => {
          const Icon = item.icon
          return (
            <button
              key={item.title}
              className={`slash-command-item ${index === selectedIndex ? 'is-selected' : ''}`}
              onClick={() => selectItem(index)}
              onMouseEnter={() => setSelectedIndex(index)}
            >
              <div className="slash-command-icon">
                <Icon size={16} />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <div className="text-sm text-foreground">{item.title}</div>
                <div className="text-xs text-muted-foreground">{item.description}</div>
              </div>
            </button>
          )
        })}
      </div>
    )
  }
)

SlashCommandList.displayName = 'SlashCommandList'

// =============================================================================
// POSITIONING HELPER
// =============================================================================

const POPUP_HEIGHT = 340 // max-height (320) + padding
const POPUP_WIDTH = 280

function positionPopup(
  popup: HTMLDivElement,
  clientRect: () => DOMRect | null,
) {
  const rect = clientRect()
  if (!rect) return

  const viewportHeight = window.innerHeight
  const viewportWidth = window.innerWidth

  // Flip above cursor if not enough space below
  const spaceBelow = viewportHeight - rect.bottom
  if (spaceBelow < POPUP_HEIGHT && rect.top > POPUP_HEIGHT) {
    popup.style.top = `${rect.top - POPUP_HEIGHT}px`
  } else {
    popup.style.top = `${rect.bottom + 4}px`
  }

  // Clamp horizontally so it doesn't overflow right edge
  const left = Math.min(rect.left, viewportWidth - POPUP_WIDTH - 8)
  popup.style.left = `${Math.max(8, left)}px`
}

// =============================================================================
// SUGGESTION EXTENSION
// =============================================================================

export function createSlashCommand() {
  let popup: HTMLDivElement | null = null
  let renderer: ReactRenderer | null = null

  return Extension.create({
    name: 'slashCommand',

    addProseMirrorPlugins() {
      return [
        Suggestion({
          editor: this.editor,
          char: '/',
          allowSpaces: false,
          startOfLine: false,

          items: ({ query }: { query: string }) => {
            return COMMANDS.filter((item) =>
              item.title.toLowerCase().includes(query.toLowerCase())
            )
          },

          render: () => ({
            onStart: (props: SuggestionProps) => {
              renderer = new ReactRenderer(SlashCommandList, {
                props: {
                  items: props.items,
                  command: (item: SlashCommandItem) => {
                    item.command({ editor: props.editor, range: props.range })
                  },
                },
                editor: props.editor,
              })

              popup = document.createElement('div')
              popup.style.position = 'fixed'
              popup.style.zIndex = '50'
              document.body.appendChild(popup)
              popup.appendChild(renderer.element)

              if (props.clientRect) {
                positionPopup(popup, props.clientRect)
              }
            },

            onUpdate: (props: SuggestionProps) => {
              renderer?.updateProps({
                items: props.items,
                command: (item: SlashCommandItem) => {
                  item.command({ editor: props.editor, range: props.range })
                },
              })

              if (popup && props.clientRect) {
                positionPopup(popup, props.clientRect)
              }
            },

            onKeyDown: (props: { event: KeyboardEvent }) => {
              if (props.event.key === 'Escape') {
                popup?.remove()
                popup = null
                renderer?.destroy()
                renderer = null
                return true
              }
              return (renderer?.ref as SlashCommandListRef)?.onKeyDown(props) ?? false
            },

            onExit: () => {
              popup?.remove()
              popup = null
              renderer?.destroy()
              renderer = null
            },
          }),
        }),
      ]
    },
  })
}
