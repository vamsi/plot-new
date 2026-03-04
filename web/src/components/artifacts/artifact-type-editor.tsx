// =============================================================================
// ARTIFACT TYPE EDITOR
// Dispatches to the correct editor based on artifact type.
// =============================================================================

import { useCallback, useMemo } from 'react'
import { blockRegistry } from '@/lib/block-registry'
import { ArtifactMarkdownEditor, EmailEditor } from './artifact-rich-editor'
import { SpreadsheetEditor } from './spreadsheet-editor'
import { ChecklistEditor } from './checklist-editor'
import { CodeEditor } from './code-editor'
import { GenericFormEditor } from './generic-form-editor'
import { extractText } from '@/lib/artifact-text'
import { prettifyMarkdown } from '@/lib/mdfmt'

interface ArtifactTypeEditorProps {
  artifactType: string
  rawContent: Record<string, unknown>
  onStructuredChange: (content: Record<string, unknown>) => void
}

export function ArtifactTypeEditor({
  artifactType,
  rawContent,
  onStructuredChange,
}: ArtifactTypeEditorProps) {
  const handleMarkdownChange = useCallback(
    (text: string) => {
      // For document type, try to split into sections on ## boundaries
      if (artifactType === 'document') {
        const sections = markdownToSections(text)
        if (sections.length > 0) {
          onStructuredChange({ sections })
          return
        }
      }
      onStructuredChange({ body: text })
    },
    [artifactType, onStructuredChange],
  )

  // Check for community/custom type with renderConfig
  const typeReg = useMemo(() => blockRegistry.getArtifactType(artifactType), [artifactType])
  const renderConfig = typeReg?.renderConfig

  switch (artifactType) {
    case 'document':
      return (
        <ArtifactMarkdownEditor
          initialContent={documentContentToMarkdown(rawContent)}
          onChange={handleMarkdownChange}
          placeholder="Start writing your document..."
        />
      )

    case 'email':
      return (
        <EmailEditor
          content={rawContent}
          onChange={onStructuredChange}
        />
      )

    case 'spreadsheet':
      return (
        <SpreadsheetEditor
          content={rawContent}
          onChange={onStructuredChange}
        />
      )

    case 'checklist':
      return (
        <ChecklistEditor
          content={rawContent}
          onChange={onStructuredChange}
        />
      )

    case 'code':
      return (
        <CodeEditor
          content={rawContent}
          onChange={onStructuredChange}
        />
      )

    default:
      // Community/custom type with renderConfig → GenericFormEditor
      if (renderConfig && renderConfig.length > 0) {
        return (
          <GenericFormEditor
            content={rawContent}
            renderConfig={renderConfig}
            onChange={onStructuredChange}
          />
        )
      }

      // Visual and unknown types → markdown textarea fallback
      return (
        <ArtifactMarkdownEditor
          initialContent={extractText(rawContent)}
          onChange={(text) => onStructuredChange({ body: text })}
          placeholder="Start writing..."
        />
      )
  }
}

// =============================================================================
// HELPERS
// =============================================================================

/** Convert document structured content to markdown for editing */
function documentContentToMarkdown(content: Record<string, unknown>): string {
  // If it has sections, convert each section to markdown
  if (Array.isArray(content.sections)) {
    const md = (content.sections as { heading?: string; content?: string }[])
      .map((s) => {
        const heading = s.heading ? `## ${s.heading}` : ''
        const body = s.content || ''
        return [heading, body].filter(Boolean).join('\n\n')
      })
      .join('\n\n')
    return prettifyMarkdown(md)
  }

  // If it has a body string, prettify it
  if (typeof content.body === 'string') {
    return prettifyMarkdown(content.body)
  }

  // Fallback: extractText already prettifies
  return extractText(content)
}

/** Split markdown on ## heading boundaries back into sections */
function markdownToSections(text: string): { heading: string; content: string }[] {
  const lines = text.split('\n')
  const sections: { heading: string; content: string }[] = []
  let currentHeading = ''
  let currentContent: string[] = []

  for (const line of lines) {
    const match = line.match(/^##\s+(.+)$/)
    if (match) {
      // Save previous section if any
      if (currentHeading || currentContent.length > 0) {
        sections.push({
          heading: currentHeading,
          content: currentContent.join('\n').trim(),
        })
      }
      currentHeading = match[1].trim()
      currentContent = []
    } else {
      currentContent.push(line)
    }
  }

  // Save last section
  if (currentHeading || currentContent.length > 0) {
    sections.push({
      heading: currentHeading,
      content: currentContent.join('\n').trim(),
    })
  }

  return sections
}
