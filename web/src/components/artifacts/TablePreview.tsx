// =============================================================================
// TABLE PREVIEW COMPONENT
// Renders a table preview for spreadsheet-type attachments
// =============================================================================

interface TablePreviewProps {
  data: {
    headers: string[]
    rows: string[][]
  }
}

export function TablePreview({ data }: TablePreviewProps) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b border-border">
          {data.headers.map((h, i) => (
            <th key={i} className="px-3 py-2 text-left font-medium text-foreground">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {data.rows.map((row, i) => (
          <tr key={i} className="border-b border-border/50">
            {row.map((cell, j) => (
              <td key={j} className="px-3 py-2 text-muted-foreground">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
