// =============================================================================
// ARTIFACT TEXT HELPERS
// Shared content-to-text helpers used by editor + renderers.
// =============================================================================

export interface ExtractTextOptions {
  /**
   * Wrap unknown JSON fallback in a fenced code block for markdown renderers.
   */
  jsonFence?: boolean
}

/** Strip HTML tags back to plain text so markdown can re-parse it */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<(\/?)h([1-6])[^>]*>/gi, (_, closing, level) => {
      return closing ? '\n\n' : '\n\n' + '#'.repeat(Number(level)) + ' '
    })
    .replace(/<\/li>\s*/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<\/?(ul|ol|tbody|thead|table|tr|td|th|div|span|strong|em|code|pre|blockquote)[^>]*>/gi, '')
    .replace(/<hr\s*\/?>/gi, '---\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Convert structured artifact content to a markdown-friendly string. */
export function extractText(
  content: Record<string, unknown> | undefined | null,
  options: ExtractTextOptions = {}
): string {
  if (!content) return ''

  if (typeof content.body === 'string') {
    const body = content.body
    if (body.trimStart().startsWith('<')) return stripHtml(body)
    return body
  }
  if (typeof content.content === 'string') {
    const c = content.content
    if (c.trimStart().startsWith('<')) return stripHtml(c)
    return c
  }

  if (Array.isArray(content.sections)) {
    return (content.sections as { heading?: string; content?: string }[])
      .map(s => (s.heading ? `## ${s.heading}\n\n${s.content || ''}` : s.content || ''))
      .join('\n\n')
  }

  if (Array.isArray(content.items)) {
    const items = content.items as { title?: string; text?: string; checked?: boolean; category?: string; description?: string }[]
    const grouped: Record<string, typeof items> = {}
    for (const item of items) {
      const cat = item.category || 'General'
      if (!grouped[cat]) grouped[cat] = []
      grouped[cat].push(item)
    }
    const parts: string[] = []
    for (const [category, catItems] of Object.entries(grouped)) {
      if (Object.keys(grouped).length > 1) parts.push(`### ${category}`)
      for (const i of catItems) {
        const check = i.checked ? '[x]' : '[ ]'
        const rawTitle = i.text ?? i.title
        const title = typeof rawTitle === 'string' ? rawTitle : String(rawTitle ?? '')
        parts.push(`- ${check} ${title}`)
        if (i.description) parts.push(`  ${i.description}`)
      }
      parts.push('')
    }
    return parts.join('\n').trim()
  }

  if (Array.isArray(content.headers) && Array.isArray(content.rows)) {
    const headers = content.headers as string[]
    const rows = content.rows as string[][]
    const headerLine = `| ${headers.join(' | ')} |`
    const separatorLine = `| ${headers.map(() => '---').join(' | ')} |`
    const dataLines = rows.map(r => `| ${r.join(' | ')} |`)
    return [headerLine, separatorLine, ...dataLines].join('\n')
  }

  if (typeof content.subject === 'string') {
    const parts = [
      `**Subject:** ${content.subject}`,
      content.to ? `**To:** ${content.to}` : '',
      '',
      '---',
      '',
      content.body || '',
    ]
    return parts.filter(p => p !== undefined).join('\n')
  }

  if (typeof content.filename === 'string' && typeof content.language === 'string') {
    const parts = [
      `**File:** \`${content.filename}\``,
      '',
      `\`\`\`${content.language}`,
      content.content || '',
      '```',
    ]
    return parts.join('\n')
  }

  try {
    const pretty = JSON.stringify(content, null, 2)
    if (!pretty) return ''
    if (options.jsonFence) {
      return `\`\`\`json\n${pretty}\n\`\`\``
    }
    return pretty
  } catch {
    return ''
  }
}
