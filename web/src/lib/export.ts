// =============================================================================
// PLOT EXPORT UTILITIES
// Client-side export to CSV, Markdown, and PDF
// =============================================================================

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

interface ExportPlot {
  name: string
  description?: string | null
}

interface ExportTask {
  title: string
  phase_id?: string | null
  status: string
  priority: string
  due_date?: string | null
  budget?: number | null
  description?: string | null
}

interface ExportPhase {
  id: string
  name: string
}

// ---------------------------------------------------------------------------
// CSV Export
// ---------------------------------------------------------------------------

export function exportPlotAsCSV(
  plot: ExportPlot,
  tasks: ExportTask[],
  phases: ExportPhase[],
): void {
  const phaseMap = Object.fromEntries(phases.map(p => [p.id, p.name]))
  const headers = ['Title', 'Phase', 'Status', 'Priority', 'Due Date', 'Budget', 'Description']

  const rows = tasks.map(task => [
    task.title,
    task.phase_id ? phaseMap[task.phase_id] || '' : '',
    task.status,
    task.priority,
    task.due_date || '',
    task.budget != null ? task.budget.toString() : '',
    (task.description || '').replace(/\n/g, ' '),
  ])

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n')

  downloadFile(csvContent, `${plot.name}.csv`, 'text/csv;charset=utf-8')
}

// ---------------------------------------------------------------------------
// Markdown Export
// ---------------------------------------------------------------------------

export function exportPlotAsMarkdown(
  plot: ExportPlot,
  tasks: ExportTask[],
  phases: ExportPhase[],
): void {
  let md = `# ${plot.name}\n\n`
  if (plot.description) md += `${plot.description}\n\n`
  md += '---\n\n'

  for (const phase of phases) {
    const phaseTasks = tasks.filter(c => c.phase_id === phase.id)
    if (phaseTasks.length === 0) continue

    md += `## ${phase.name}\n\n`
    for (const task of phaseTasks) {
      const checkbox = task.status === 'done' ? '[x]' : '[ ]'
      md += `- ${checkbox} **${task.title}**`
      if (task.priority && task.priority !== 'medium') md += ` (${task.priority})`
      if (task.due_date) md += ` — due ${task.due_date}`
      md += '\n'
      if (task.description) {
        const firstLine = task.description.split('\n')[0].trim()
        if (firstLine) md += `  ${firstLine}\n`
      }
    }
    md += '\n'
  }

  // Handle uncategorized tasks
  const uncategorized = tasks.filter(c => !c.phase_id || !phases.find(p => p.id === c.phase_id))
  if (uncategorized.length > 0) {
    md += `## Other Tasks\n\n`
    for (const task of uncategorized) {
      const checkbox = task.status === 'done' ? '[x]' : '[ ]'
      md += `- ${checkbox} **${task.title}**\n`
    }
    md += '\n'
  }

  downloadFile(md, `${plot.name}.md`, 'text/markdown;charset=utf-8')
}

// ---------------------------------------------------------------------------
// PDF Export (lazy-loaded dependencies)
// ---------------------------------------------------------------------------

export async function exportPlotAsPDF(plotName: string): Promise<void> {
  const element = document.getElementById('plot-export-target')
  if (!element) {
    console.error('Export target element not found')
    return
  }

  const html2canvas = (await import('html2canvas-pro')).default
  const { jsPDF } = await import('jspdf')

  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    backgroundColor: '#ffffff',
    logging: false,
  })

  const pdf = new jsPDF('p', 'mm', 'a4')
  const imgData = canvas.toDataURL('image/png')
  const pdfWidth = pdf.internal.pageSize.getWidth()
  const pdfHeight = (canvas.height * pdfWidth) / canvas.width
  const pageHeight = pdf.internal.pageSize.getHeight()

  let heightLeft = pdfHeight
  let position = 0

  pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight)
  heightLeft -= pageHeight

  while (heightLeft > 0) {
    position -= pageHeight
    pdf.addPage()
    pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight)
    heightLeft -= pageHeight
  }

  pdf.save(`${plotName}.pdf`)
}
