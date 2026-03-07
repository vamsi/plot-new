// =============================================================================
// AGENT COMMENT CARD — Structured renderer for agent comments
// =============================================================================

import { cn } from '@/lib/utils'
import { AlertTriangle, Lightbulb, FileText, Zap, CheckCircle2 } from 'lucide-react'
import { MarkdownMessage } from '@/components/markdown-message'
import type { CommentContentType } from '@/types'

interface AgentCommentCardProps {
  contentType: CommentContentType
  body: string
  structuredData?: Record<string, unknown>
}

const CONTENT_TYPE_CONFIG: Record<string, {
  icon: React.ElementType
  label: string
  accentClass: string
  bgClass: string
  borderClass: string
}> = {
  agent_update: {
    icon: Zap,
    label: 'Update',
    accentClass: 'text-blue-500',
    bgClass: 'bg-blue-500/5',
    borderClass: 'border-blue-500/15',
  },
  agent_suggestion: {
    icon: Lightbulb,
    label: 'Suggestion',
    accentClass: 'text-amber-500',
    bgClass: 'bg-amber-500/5',
    borderClass: 'border-amber-500/15',
  },
  agent_summary: {
    icon: FileText,
    label: 'Summary',
    accentClass: 'text-purple-500',
    bgClass: 'bg-purple-500/5',
    borderClass: 'border-purple-500/15',
  },
  agent_blocker: {
    icon: AlertTriangle,
    label: 'Blocker',
    accentClass: 'text-red-500',
    bgClass: 'bg-red-500/5',
    borderClass: 'border-red-500/15',
  },
  agent_action_result: {
    icon: CheckCircle2,
    label: 'Action Result',
    accentClass: 'text-green-500',
    bgClass: 'bg-green-500/5',
    borderClass: 'border-green-500/15',
  },
}

export function AgentCommentCard({ contentType, body, structuredData }: AgentCommentCardProps) {
  const config = CONTENT_TYPE_CONFIG[contentType]

  // For plain text agent comments, just render markdown
  if (!config) {
    return (
      <div className="text-[13px] text-foreground/90 leading-relaxed">
        <MarkdownMessage content={body} />
      </div>
    )
  }

  const Icon = config.icon

  return (
    <div className={cn('rounded-lg border p-3 space-y-2', config.bgClass, config.borderClass)}>
      {/* Header badge */}
      <div className="flex items-center gap-1.5">
        <Icon size={13} className={config.accentClass} />
        <span className={cn('text-[11px] font-semibold uppercase tracking-wider', config.accentClass)}>
          {config.label}
        </span>
      </div>

      {/* Body */}
      <div className="text-[13px] text-foreground/90 leading-relaxed">
        <MarkdownMessage content={body} />
      </div>

      {/* Structured actions for suggestions */}
      {contentType === 'agent_suggestion' && !!structuredData?.suggestion && (
        <div className="flex items-center gap-2 pt-1">
          <button className="px-2.5 py-1 rounded-md border border-border text-xs font-medium hover:bg-muted transition-colors">
            Accept
          </button>
          <button className="px-2.5 py-1 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors">
            Dismiss
          </button>
        </div>
      )}
    </div>
  )
}
