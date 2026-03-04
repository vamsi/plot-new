// =============================================================================
// ARTIFACT RENDERERS
// Main entry point for artifact rendering. Delegates to the block registry
// for type-specific renderers, with fallback for unknown/edited content.
// =============================================================================

import { MarkdownMessage } from '@/components/task-detail/markdown-message'
import { useEffect, useState } from 'react'
import { hydrateRemoteBlocks } from '@/blocks/hydrate-remote-blocks'
import { blockRegistry } from '@/lib/block-registry'
import { extractText } from '@/lib/artifact-text'
import { GenericRenderer } from '@/blocks/generic-renderer'

// =============================================================================
// FALLBACK RENDERER
// Converts any content structure to readable markdown via extractText().
// Never shows raw JSON to users.
// =============================================================================

function FallbackRenderer({ content }: { content: Record<string, unknown> }) {
  const text = extractText(content)
  if (text) {
    return <MarkdownMessage content={text} />
  }
  return <span className="text-muted-foreground italic text-sm">No content</span>
}

// =============================================================================
// MAIN RENDERER (registry-based)
// =============================================================================

interface ArtifactRendererProps {
  type: string
  content: Record<string, unknown> | null | undefined
}

export function ArtifactRenderer({ type, content }: ArtifactRendererProps) {
  const [, setHydratedVersion] = useState(0)

  useEffect(() => {
    if (blockRegistry.getArtifactType(type)) return
    let active = true
    void hydrateRemoteBlocks().then(() => {
      if (active) {
        setHydratedVersion((v) => v + 1)
      }
    })
    return () => {
      active = false
    }
  }, [type])

  if (!content) return <span className="text-muted-foreground italic text-sm">No content</span>

  // Check if content was overwritten by the editor (has {body: string} format)
  // In that case, always use fallback markdown rendering regardless of type
  if (typeof content.body === 'string' && Object.keys(content).length === 1) {
    return <FallbackRenderer content={content} />
  }

  // Try block registry for a registered renderer
  const Renderer = blockRegistry.getArtifactRenderer(type)
  if (Renderer) {
    return <Renderer content={content} />
  }

  // Try registry for a JSON-declarative block with render config
  const blockType = blockRegistry.getArtifactType(type)
  if (blockType?.renderConfig) {
    return <GenericRenderer content={content} renderConfig={blockType.renderConfig} />
  }

  // Fallback
  return <FallbackRenderer content={content} />
}
