// =============================================================================
// SPREADSHEET EDITOR
// Editable HTML table with contentEditable cells, add/remove row/col.
// Saves as { headers: [...], rows: [[...]] } to preserve structured format.
// =============================================================================

import { useState, useCallback, useRef } from 'react'
import { PlusIcon, Trash2 } from 'lucide-react'

interface SpreadsheetEditorProps {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
}

/** Pad or trim a row to exactly `colCount` columns. */
function normalizeRow(row: string[], colCount: number): string[] {
  const padded = [...row]
  while (padded.length < colCount) padded.push('')
  return padded.slice(0, colCount)
}

export function SpreadsheetEditor({ content, onChange }: SpreadsheetEditorProps) {
  const nextId = useRef(0)

  const [headers, setHeaders] = useState<string[]>(() =>
    Array.isArray(content.headers) ? [...(content.headers as string[])] : ['Column 1']
  )
  const [rows, setRows] = useState<string[][]>(() => {
    const initHeaders = Array.isArray(content.headers) ? (content.headers as string[]) : ['Column 1']
    const raw = Array.isArray(content.rows) ? (content.rows as string[][]) : [['']]
    return raw.map((r) => normalizeRow([...r], initHeaders.length))
  })
  // Stable keys for each row — prevents React reconciliation issues on mid-list deletion
  const [rowKeys, setRowKeys] = useState<string[]>(() => {
    const raw = Array.isArray(content.rows) ? (content.rows as string[][]) : [['']]
    return raw.map(() => String(nextId.current++))
  })

  const emit = useCallback(
    (h: string[], r: string[][]) => {
      onChange({ headers: h, rows: r })
    },
    [onChange],
  )

  const updateHeader = (idx: number, value: string) => {
    const next = [...headers]
    next[idx] = value
    setHeaders(next)
    emit(next, rows)
  }

  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    const next = rows.map(r => [...r])
    next[rowIdx][colIdx] = value
    setRows(next)
    emit(headers, next)
  }

  const addColumn = () => {
    const nextH = [...headers, `Column ${headers.length + 1}`]
    const nextR = rows.map(r => [...r, ''])
    setHeaders(nextH)
    setRows(nextR)
    emit(nextH, nextR)
  }

  const removeColumn = (idx: number) => {
    if (headers.length <= 1) return
    const nextH = headers.filter((_, i) => i !== idx)
    const nextR = rows.map(r => r.filter((_, i) => i !== idx))
    setHeaders(nextH)
    setRows(nextR)
    emit(nextH, nextR)
  }

  const addRow = () => {
    const newRow = headers.map(() => '')
    const nextR = [...rows, newRow]
    setRows(nextR)
    setRowKeys((prev) => [...prev, String(nextId.current++)])
    emit(headers, nextR)
  }

  const removeRow = (idx: number) => {
    if (rows.length <= 1) return
    const nextR = rows.filter((_, i) => i !== idx)
    setRows(nextR)
    setRowKeys((prev) => prev.filter((_, i) => i !== idx))
    emit(headers, nextR)
  }

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto border border-border rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/50">
              {headers.map((h, i) => (
                <th key={i} className="relative group">
                  <input
                    type="text"
                    value={h}
                    onChange={(e) => updateHeader(i, e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold text-left bg-transparent outline-none"
                  />
                  {headers.length > 1 && (
                    <button
                      onClick={() => removeColumn(i)}
                      className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-0.5"
                      title="Remove column"
                    >
                      <Trash2 size={10} />
                    </button>
                  )}
                </th>
              ))}
              <th className="w-8 px-1">
                <button
                  onClick={addColumn}
                  className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted transition-colors"
                  title="Add column"
                >
                  <PlusIcon size={12} />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={rowKeys[ri]} className="border-t border-border group/row hover:bg-muted/20">
                {row.map((cell, ci) => (
                  <td key={ci} className="px-0 py-0">
                    <input
                      type="text"
                      value={cell}
                      onChange={(e) => updateCell(ri, ci, e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-transparent outline-none"
                      placeholder="—"
                    />
                  </td>
                ))}
                <td className="w-8 px-1">
                  {rows.length > 1 && (
                    <button
                      onClick={() => removeRow(ri)}
                      className="opacity-0 group-hover/row:opacity-100 text-muted-foreground hover:text-destructive transition-opacity p-1"
                      title="Remove row"
                    >
                      <Trash2 size={10} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        onClick={addRow}
        className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-md hover:bg-muted transition-colors"
      >
        <PlusIcon size={12} />
        Add row
      </button>
    </div>
  )
}
