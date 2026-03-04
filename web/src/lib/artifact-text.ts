// =============================================================================
// ARTIFACT TEXT HELPERS
// Shared content-to-text helpers used by editor + renderers.
// =============================================================================

import { prettifyMarkdown, formatAlignedTable } from '@/lib/mdfmt'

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
): string {
  if (!content) return ''

  if (typeof content.body === 'string') {
    const body = content.body
    if (body.trimStart().startsWith('<')) return prettifyMarkdown(stripHtml(body))
    return prettifyMarkdown(body)
  }
  if (typeof content.content === 'string') {
    const c = content.content
    if (c.trimStart().startsWith('<')) return prettifyMarkdown(stripHtml(c))
    return prettifyMarkdown(c)
  }

  if (Array.isArray(content.sections)) {
    const md = (content.sections as { heading?: string; content?: string }[])
      .map(s => (s.heading ? `## ${s.heading}\n\n${s.content || ''}` : s.content || ''))
      .join('\n\n')
    return prettifyMarkdown(md)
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
    return formatAlignedTable(
      content.headers as string[],
      content.rows as string[][],
    )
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

  // Smart recursive extraction: render key-value pairs as readable markdown
  return formatObjectAsMarkdown(content)
}

// =============================================================================
// SMART RECURSIVE OBJECT → MARKDOWN
// =============================================================================

const MAX_DEPTH = 5

function formatObjectAsMarkdown(
  obj: Record<string, unknown>,
  depth: number = 0,
): string {
  if (depth >= MAX_DEPTH) {
    try {
      return JSON.stringify(obj, null, 2)
    } catch {
      return '[object]'
    }
  }

  const parts: string[] = []
  const indent = '  '.repeat(depth)

  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue

    const label = formatKey(key)

    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      parts.push(`${indent}**${label}:** ${String(value)}`)
    } else if (Array.isArray(value)) {
      parts.push(`${indent}**${label}:**`)
      for (const item of value) {
        if (item === null || item === undefined) continue
        if (typeof item === 'object' && !Array.isArray(item)) {
          const summary = Object.entries(item as Record<string, unknown>)
            .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
            .map(([k, v]) => `${formatKey(k)}: ${String(v)}`)
            .join(' · ')
          parts.push(`${indent}- ${summary}`)
          for (const [subKey, subVal] of Object.entries(item as Record<string, unknown>)) {
            if (Array.isArray(subVal) && subVal.length > 0) {
              parts.push(`${indent}  **${formatKey(subKey)}:**`)
              for (const subItem of subVal) {
                parts.push(`${indent}    - ${typeof subItem === 'object' ? summarizeObject(subItem as Record<string, unknown>) : String(subItem)}`)
              }
            }
          }
        } else {
          parts.push(`${indent}- ${String(item)}`)
        }
      }
    } else if (typeof value === 'object') {
      parts.push(`${indent}**${label}:**`)
      parts.push(formatObjectAsMarkdown(value as Record<string, unknown>, depth + 1))
    }
  }

  return parts.join('\n')
}

function formatKey(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, c => c.toUpperCase())
}

function summarizeObject(obj: Record<string, unknown>): string {
  return Object.entries(obj)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== 'object')
    .map(([k, v]) => `${formatKey(k)}: ${String(v)}`)
    .join(' · ')
}
