// =============================================================================
// EDITOR EXTENSIONS
// Central configuration for all Tiptap extensions used by the overview editor
// =============================================================================

import type { AnyExtension } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle } from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Image from '@tiptap/extension-image'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import Typography from '@tiptap/extension-typography'
import TextAlign from '@tiptap/extension-text-align'
import { TableKit } from '@tiptap/extension-table'
import { createLowlight, common } from 'lowlight'

const lowlight = createLowlight(common)

export function createEditorExtensions(slashCommandExtension?: AnyExtension): AnyExtension[] {
  const extensions: AnyExtension[] = [
    StarterKit.configure({
      codeBlock: false,
      heading: { levels: [1, 2, 3] },
    }),
    Placeholder.configure({
      showOnlyCurrent: true,
      placeholder: ({ node }) => {
        if (node.type.name === 'heading') {
          const level = node.attrs.level as number
          return `Heading ${level}`
        }
        return "Press '/' for commands..."
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    Image.configure({ inline: false, allowBase64: true }),
    CodeBlockLowlight.configure({ lowlight }),
    Typography,
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TableKit.configure({
      table: { resizable: true },
      tableHeader: { HTMLAttributes: { class: 'overview-table-header' } },
    }),
  ]

  if (slashCommandExtension) {
    extensions.push(slashCommandExtension)
  }

  return extensions
}
