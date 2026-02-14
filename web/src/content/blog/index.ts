// =============================================================================
// BLOG POST LOADER
// Imports .md files, parses frontmatter, and exports structured post objects.
// To add a new post: create a .md file with frontmatter and add it to MODULES.
// =============================================================================

import thePlanningGap from './the-planning-gap.md?raw'
import introducingPlot from './introducing-plot.md?raw'
import whoPlansWithPlot from './who-plans-with-plot.md?raw'

export interface BlogPost {
  slug: string
  title: string
  date: string
  category: string
  readTime: string
  excerpt: string
  content: string
}

function parseFrontmatter(raw: string): { meta: Record<string, string>; content: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) return { meta: {}, content: raw }

  const meta: Record<string, string> = {}
  for (const line of match[1].split('\n')) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '')
    meta[key] = value
  }

  return { meta, content: match[2].trim() }
}

function toPost(slug: string, raw: string): BlogPost {
  const { meta, content } = parseFrontmatter(raw)
  return {
    slug,
    title: meta.title ?? '',
    date: meta.date ?? '',
    category: meta.category ?? '',
    readTime: meta.readTime ?? '',
    excerpt: meta.excerpt ?? '',
    content,
  }
}

export const BLOG_POSTS: BlogPost[] = [
  toPost('the-planning-gap', thePlanningGap),
  toPost('introducing-plot', introducingPlot),
  toPost('who-plans-with-plot', whoPlansWithPlot),
]
