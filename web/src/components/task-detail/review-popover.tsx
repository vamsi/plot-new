// =============================================================================
// REVIEW POPOVER
// Displays AI review results for an artifact
// =============================================================================

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Badge } from '@/components/ui/badge'
import { AlertIcon } from '@/components/icons'
import { cn } from '@/lib/utils'
import type { ReviewResult } from '@/types'
import { Loader2 } from 'lucide-react'

interface ReviewPopoverProps {
  result: ReviewResult | null
  loading: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: React.ReactNode
}

export function ReviewPopover({ result, loading, open, onOpenChange, trigger }: ReviewPopoverProps) {
  const verdictStyles = {
    approved: { label: 'Approved', variant: 'default' as const },
    needs_revision: { label: 'Needs Revision', variant: 'warning' as const },
    major_issues: { label: 'Major Issues', variant: 'destructive' as const },
  }

  const severityIcon = {
    critical: 'text-red-500',
    warning: 'text-yellow-500',
    suggestion: 'text-blue-500',
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        {trigger}
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end" side="bottom">
        {loading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
            <span className="text-sm text-muted-foreground ml-2">Reviewing...</span>
          </div>
        )}

        {result && !loading && (
          <div className="p-4 space-y-3">
            {/* Score + Verdict */}
            <div className="flex items-center justify-between">
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold text-foreground">{result.score}</span>
                <span className="text-sm text-muted-foreground">/100</span>
              </div>
              <Badge variant={verdictStyles[result.verdict]?.variant || 'default'}>
                {verdictStyles[result.verdict]?.label || result.verdict}
              </Badge>
            </div>

            {/* Summary */}
            <p className="text-sm text-muted-foreground leading-relaxed">{result.summary}</p>

            {/* Issues */}
            {result.issues.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                  Issues ({result.issues.length})
                </span>
                <div className="mt-1.5 space-y-2">
                  {result.issues.map((issue, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <AlertIcon
                        size={12}
                        className={cn('mt-0.5 flex-shrink-0', severityIcon[issue.severity])}
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-foreground">{issue.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{issue.detail}</p>
                        {issue.fix_suggestion && (
                          <p className="text-xs text-primary/80 mt-0.5 italic">{issue.fix_suggestion}</p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Strengths */}
            {result.strengths.length > 0 && (
              <div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Strengths</span>
                <ul className="mt-1.5 space-y-1">
                  {result.strengths.map((s, i) => (
                    <li key={i} className="text-sm text-muted-foreground flex items-start gap-1.5">
                      <span className="text-green-500 flex-shrink-0">&#10003;</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
