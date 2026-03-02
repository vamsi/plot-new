// =============================================================================
// OUTLINE SHARED — Common utilities for outline-view and outline-read-only
// =============================================================================

import { cn } from '@/lib/utils'

// =============================================================================
// STATUS
// =============================================================================

export const STATUS_LABELS: Record<string, string> = {
  todo: 'To Do',
  in_progress: 'Doing',
  review: 'Review',
  done: 'Done',
  cancelled: 'Cancelled',
}

export const STATUS_ORDER = ['todo', 'in_progress', 'review', 'done', 'cancelled'] as const

export function StatusIcon({ status }: { status: string }) {
  const size = 18
  const label = STATUS_LABELS[status] || 'To Do'
  let icon: React.ReactNode
  switch (status) {
    case 'done':
      icon = (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="8" fill="var(--status-done)" />
          <path d="M5.5 9.5l2.5 2.5 4.5-5" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
      break
    case 'in_progress':
      icon = (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="7.25" stroke="var(--status-doing)" strokeWidth="1.5" />
          <path d="M9 5v4l2.5 2.5" stroke="var(--status-doing)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
      break
    case 'review':
      icon = (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="7.25" stroke="var(--status-review)" strokeWidth="1.5" />
          <circle cx="9" cy="9" r="3" stroke="var(--status-review)" strokeWidth="1.5" />
          <circle cx="9" cy="9" r="1" fill="var(--status-review)" />
        </svg>
      )
      break
    case 'cancelled':
      icon = (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="7.25" stroke="var(--muted-foreground)" strokeWidth="1.5" opacity="0.5" />
          <path d="M6.5 6.5l5 5M11.5 6.5l-5 5" stroke="var(--muted-foreground)" strokeWidth="1.5" strokeLinecap="round" opacity="0.5" />
        </svg>
      )
      break
    default: // todo
      icon = (
        <svg width={size} height={size} viewBox="0 0 18 18" fill="none">
          <circle cx="9" cy="9" r="7.25" stroke="var(--status-todo)" strokeWidth="1.5" />
        </svg>
      )
  }
  return <span title={label}>{icon}</span>
}

// =============================================================================
// ARTIFACT TYPE CONFIG
// =============================================================================

export const ARTIFACT_TYPE_CONFIG: Record<string, { icon: string; bg: string }> = {
  spreadsheet: { icon: '📊', bg: 'bg-emerald-500/10' },
  document: { icon: '📄', bg: 'bg-blue-500/10' },
  checklist: { icon: '✅', bg: 'bg-amber-500/10' },
  email: { icon: '✉️', bg: 'bg-purple-500/10' },
  visual: { icon: '🎨', bg: 'bg-pink-500/10' },
  code: { icon: '💻', bg: 'bg-indigo-500/10' },
  custom: { icon: '📎', bg: 'bg-gray-500/10' },
}

export function getArtifactTypeConfig(artifact: { artifact_type_key?: string; artifact_type: string }) {
  const typeKey = artifact.artifact_type_key ?? artifact.artifact_type
  return ARTIFACT_TYPE_CONFIG[typeKey] || ARTIFACT_TYPE_CONFIG.custom
}

// =============================================================================
// HELPERS
// =============================================================================

export function relativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  if (isNaN(then)) return ''
  const diffMs = now - then
  if (diffMs < 0) return ''
  const diffMin = Math.floor(diffMs / 60_000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay === 1) return 'yesterday'
  if (diffDay < 30) return `${diffDay}d ago`
  const diffMo = Math.floor(diffDay / 30)
  return `${diffMo}mo ago`
}

// =============================================================================
// ARTIFACT PREVIEW (for modal grid cards)
// =============================================================================

export function ArtifactPreview({ type, content }: { type: string; content: Record<string, unknown> }) {
  switch (type) {
    case 'spreadsheet': {
      const headers = (content.headers as string[]) || []
      const rows = (content.rows as string[][]) || []
      if (headers.length === 0 && rows.length === 0) return null
      return (
        <div className="mt-2 overflow-hidden rounded border border-border text-[11px]">
          {headers.length > 0 && (
            <div className="flex bg-muted/50 border-b border-border">
              {headers.slice(0, 3).map((h, i) => (
                <div key={i} className="px-2 py-1 font-medium text-muted-foreground truncate flex-1">{String(h)}</div>
              ))}
            </div>
          )}
          {rows.slice(0, 2).map((row, ri) => (
            <div key={ri} className="flex border-b border-border last:border-0">
              {(Array.isArray(row) ? row : []).slice(0, 3).map((cell, ci) => (
                <div key={ci} className="px-2 py-1 text-muted-foreground truncate flex-1">{String(cell)}</div>
              ))}
            </div>
          ))}
        </div>
      )
    }
    case 'checklist': {
      const items = (content.items as Array<{ text?: string; title?: string; checked?: boolean }>) || []
      return (
        <div className="mt-2 space-y-1">
          {items.slice(0, 3).map((item, i) => (
            <div key={i} className="flex items-center gap-2 text-[11px]">
              <div className={cn(
                'w-3 h-3 rounded-sm border flex-shrink-0',
                item.checked ? 'bg-green-500 border-green-500' : 'border-border',
              )} />
              <span className={cn('text-muted-foreground truncate', item.checked && 'line-through')}>
                {item.title || item.text || ''}
              </span>
            </div>
          ))}
          {items.length > 3 && <span className="text-[10px] text-muted-foreground/60">+{items.length - 3} more</span>}
        </div>
      )
    }
    case 'document': {
      const sections = (content.sections as Array<{ content?: string }>) || []
      const text = sections[0]?.content || ''
      if (!text) return null
      return <p className="mt-2 text-[11px] text-muted-foreground line-clamp-3 leading-relaxed">{text.slice(0, 150)}</p>
    }
    case 'code': {
      const code = String(content.content || '')
      const filename = String(content.filename || '')
      if (!code) return null
      return (
        <div className="mt-2">
          {filename && <span className="text-[10px] text-muted-foreground font-mono">{filename}</span>}
          <pre className="text-[10px] text-muted-foreground font-mono bg-muted/50 rounded p-1.5 mt-0.5 overflow-hidden line-clamp-3">
            {code.slice(0, 150)}
          </pre>
        </div>
      )
    }
    case 'email': {
      const subject = String(content.subject || '')
      const body = String(content.body || '')
      return (
        <div className="mt-2 text-[11px]">
          {subject && <p className="font-medium text-foreground truncate">{subject}</p>}
          <p className="text-muted-foreground line-clamp-2 mt-0.5">{body.slice(0, 100)}</p>
        </div>
      )
    }
    default:
      return null
  }
}
