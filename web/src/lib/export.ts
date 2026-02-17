// =============================================================================
// PLAN EXPORT UTILITIES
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

interface ExportPlan {
  name: string
  description?: string | null
}

interface ExportCard {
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

export function exportPlanAsCSV(
  plan: ExportPlan,
  cards: ExportCard[],
  phases: ExportPhase[],
): void {
  const phaseMap = Object.fromEntries(phases.map(p => [p.id, p.name]))
  const headers = ['Title', 'Phase', 'Status', 'Priority', 'Due Date', 'Budget', 'Description']

  const rows = cards.map(card => [
    card.title,
    card.phase_id ? phaseMap[card.phase_id] || '' : '',
    card.status,
    card.priority,
    card.due_date || '',
    card.budget != null ? card.budget.toString() : '',
    (card.description || '').replace(/\n/g, ' '),
  ])

  const csvContent = [headers, ...rows]
    .map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(','))
    .join('\n')

  downloadFile(csvContent, `${plan.name}.csv`, 'text/csv;charset=utf-8')
}

// ---------------------------------------------------------------------------
// Markdown Export
// ---------------------------------------------------------------------------

export function exportPlanAsMarkdown(
  plan: ExportPlan,
  cards: ExportCard[],
  phases: ExportPhase[],
): void {
  let md = `# ${plan.name}\n\n`
  if (plan.description) md += `${plan.description}\n\n`
  md += '---\n\n'

  for (const phase of phases) {
    const phaseCards = cards.filter(c => c.phase_id === phase.id)
    if (phaseCards.length === 0) continue

    md += `## ${phase.name}\n\n`
    for (const card of phaseCards) {
      const checkbox = card.status === 'done' ? '[x]' : '[ ]'
      md += `- ${checkbox} **${card.title}**`
      if (card.priority && card.priority !== 'medium') md += ` (${card.priority})`
      if (card.due_date) md += ` — due ${card.due_date}`
      md += '\n'
      if (card.description) {
        const firstLine = card.description.split('\n')[0].trim()
        if (firstLine) md += `  ${firstLine}\n`
      }
    }
    md += '\n'
  }

  // Handle uncategorized cards
  const uncategorized = cards.filter(c => !c.phase_id || !phases.find(p => p.id === c.phase_id))
  if (uncategorized.length > 0) {
    md += `## Other Tasks\n\n`
    for (const card of uncategorized) {
      const checkbox = card.status === 'done' ? '[x]' : '[ ]'
      md += `- ${checkbox} **${card.title}**\n`
    }
    md += '\n'
  }

  downloadFile(md, `${plan.name}.md`, 'text/markdown;charset=utf-8')
}

// ---------------------------------------------------------------------------
// PDF Export (lazy-loaded dependencies)
// ---------------------------------------------------------------------------

export async function exportPlanAsPDF(planName: string): Promise<void> {
  const element = document.getElementById('plan-export-target')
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

  pdf.save(`${planName}.pdf`)
}
