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
  status: string
  priority: string | null
  due_date?: string | null
  description?: string | null
}

// ---------------------------------------------------------------------------
// CSV Export
// ---------------------------------------------------------------------------

export function exportPlotAsCSV(
  plot: ExportPlot,
  tasks: ExportTask[],
): void {
  const headers = ['Title', 'Status', 'Priority', 'Due Date', 'Description']

  const rows = tasks.map(task => [
    task.title,
    task.status,
    task.priority || '',
    task.due_date || '',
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

const STATUS_SECTIONS = [
  { value: 'todo', label: 'To Do' },
  { value: 'in_progress', label: 'Doing' },
  { value: 'review', label: 'Review' },
  { value: 'done', label: 'Done' },
] as const

export function exportPlotAsMarkdown(
  plot: ExportPlot,
  tasks: ExportTask[],
): void {
  let md = `# ${plot.name}\n\n`
  if (plot.description) md += `${plot.description}\n\n`
  md += '---\n\n'

  for (const section of STATUS_SECTIONS) {
    const sectionTasks = tasks.filter(t => t.status === section.value)
    if (sectionTasks.length === 0) continue

    md += `## ${section.label}\n\n`
    for (const task of sectionTasks) {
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

  // Handle tasks with unrecognized status values
  const knownStatuses: string[] = STATUS_SECTIONS.map(s => s.value)
  const other = tasks.filter(t => !knownStatuses.includes(t.status))
  if (other.length > 0) {
    md += `## Other Tasks\n\n`
    for (const task of other) {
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
