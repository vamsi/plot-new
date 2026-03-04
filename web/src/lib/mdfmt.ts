// =============================================================================
// MDFMT — Markdown Formatter
// Like gofmt for markdown. Auto-formats tables with aligned columns,
// normalizes spacing, and produces clean, readable markdown output.
// =============================================================================

/**
 * Prettify markdown: find inline tables and re-align their columns.
 * Leaves all non-table content untouched.
 */
export function prettifyMarkdown(md: string): string {
  if (!md) return md
  const lines = md.split('\n')
  const result: string[] = []
  let i = 0

  while (i < lines.length) {
    // Detect start of a markdown table: a line starting with |
    if (isTableRow(lines[i]) && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      // Collect all consecutive table rows
      const tableLines: string[] = []
      while (i < lines.length && isTableRow(lines[i])) {
        tableLines.push(lines[i])
        i++
      }
      // Re-format the table
      result.push(alignTable(tableLines))
    } else {
      result.push(lines[i])
      i++
    }
  }

  return result.join('\n')
}

/**
 * Build an aligned markdown table from headers and row data.
 */
export function formatAlignedTable(headers: string[], rows: string[][]): string {
  const colCount = headers.length
  // Compute max width per column
  const widths = headers.map(h => h.length)
  for (const row of rows) {
    for (let c = 0; c < colCount; c++) {
      widths[c] = Math.max(widths[c], (row[c] || '').length)
    }
  }
  const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - s.length))
  const headerLine = '| ' + headers.map((h, i) => pad(h, widths[i])).join(' | ') + ' |'
  const sepLine = '| ' + widths.map(w => '-'.repeat(w)).join(' | ') + ' |'
  const dataLines = rows.map(
    r => '| ' + headers.map((_, i) => pad(r[i] || '', widths[i])).join(' | ') + ' |',
  )
  return [headerLine, sepLine, ...dataLines].join('\n')
}

// =============================================================================
// INTERNALS
// =============================================================================

function isTableRow(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.startsWith('|') && trimmed.endsWith('|')
}

function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim()
  return trimmed.startsWith('|') && /^\|[\s:-]+(\|[\s:-]+)+\|$/.test(trimmed)
}

function parseCells(line: string): string[] {
  return line
    .split('|')
    .slice(1, -1)
    .map(c => c.trim())
}

function alignTable(tableLines: string[]): string {
  const allCells = tableLines.map(parseCells)
  const colCount = Math.max(...allCells.map(r => r.length))

  // Find separator row (usually index 1)
  const sepIdx = tableLines.findIndex(isSeparatorRow)

  // Compute max width per column (skip separator row)
  const widths = new Array(colCount).fill(3) // min width 3 for ---
  for (let r = 0; r < allCells.length; r++) {
    if (r === sepIdx) continue
    for (let c = 0; c < colCount; c++) {
      widths[c] = Math.max(widths[c], (allCells[r][c] || '').length)
    }
  }

  const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - s.length))

  // Rebuild each row
  const formatted: string[] = []
  for (let r = 0; r < allCells.length; r++) {
    if (r === sepIdx) {
      formatted.push('| ' + widths.map(w => '-'.repeat(w)).join(' | ') + ' |')
    } else {
      const cells = allCells[r]
      formatted.push(
        '| ' + widths.map((w, c) => pad(cells[c] || '', w)).join(' | ') + ' |',
      )
    }
  }

  return formatted.join('\n')
}
