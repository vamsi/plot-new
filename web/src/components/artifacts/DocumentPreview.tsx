// =============================================================================
// DOCUMENT PREVIEW COMPONENT
// Renders a simple markdown-like preview for document-type attachments
// =============================================================================

interface DocumentPreviewProps {
  data: {
    content: string
  }
}

export function DocumentPreview({ data }: DocumentPreviewProps) {
  const lines = data.content.split('\n').filter(Boolean)

  return (
    <div className="p-4 text-sm space-y-2">
      {lines.map((line, i) => {
        if (line.startsWith('# ')) {
          return (
            <h1 key={i} className="font-semibold text-foreground">
              {line.slice(2)}
            </h1>
          )
        }
        if (line.startsWith('## ')) {
          return (
            <h2 key={i} className="font-medium text-foreground mt-3">
              {line.slice(3)}
            </h2>
          )
        }
        return (
          <p key={i} className="text-muted-foreground">
            {line}
          </p>
        )
      })}
    </div>
  )
}
