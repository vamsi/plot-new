// =============================================================================
// RESEARCH PANEL
// Displays AI research results for a task with "Apply" action
// =============================================================================

import { Button } from '@/components/ui/button'
import { MarkdownMessage } from '@/components/markdown-message'
import type { ResearchResult } from '@/types'
import { ChevronDownIcon, XIcon } from '@/components/icons'
import { useState } from 'react'

interface ResearchPanelProps {
  result: ResearchResult
  onApply?: (result: ResearchResult) => void
  onDismiss?: () => void
}

export function ResearchPanel({ result, onApply, onDismiss }: ResearchPanelProps) {
  const [expanded, setExpanded] = useState(true)

  return (
    <div className="border border-primary/20 rounded-xl bg-primary/5 overflow-hidden">
      {/* Header */}
      <button
        onClick={() => setExpanded(v => !v)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-primary/10 transition-colors"
      >
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">AI Research</span>
          {result.estimated_total_hours > 0 && (
            <span className="text-[10px] text-muted-foreground">~{result.estimated_total_hours}h total</span>
          )}
        </div>
        <ChevronDownIcon size={14} className={`text-muted-foreground transition-transform ${!expanded ? '-rotate-90' : ''}`} />
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-4">
          {/* Enhanced Description */}
          {result.enhanced_description && (
            <div>
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Enhanced Description</span>
              <div className="mt-1 text-sm text-muted-foreground leading-relaxed">
                <MarkdownMessage content={result.enhanced_description} />
              </div>
            </div>
          )}

          {/* Subtasks */}
          {result.subtasks.length > 0 && (
            <div>
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Subtasks ({result.subtasks.length})
              </span>
              <div className="mt-1.5 space-y-1.5">
                {result.subtasks.map((sub, i) => (
                  <div key={i} className="flex items-start gap-2 py-1">
                    <div className="w-4 h-4 rounded-sm border border-muted-foreground/30 flex-shrink-0 mt-0.5" />
                    <div className="flex-1 min-w-0">
                      <span className="text-sm text-foreground">{sub.title}</span>
                      {sub.estimate_hours > 0 && (
                        <span className="text-xs text-muted-foreground ml-2">~{sub.estimate_hours}h</span>
                      )}
                      {sub.description && (
                        <p className="text-xs text-muted-foreground/70 mt-0.5">{sub.description}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recommendations */}
          {result.recommendations.length > 0 && (
            <div>
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Recommendations</span>
              <ul className="mt-1.5 space-y-1">
                {result.recommendations.map((rec, i) => (
                  <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                    <span className="text-primary flex-shrink-0 mt-0.5">&#8226;</span>
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Risks */}
          {result.risks.length > 0 && (
            <div>
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Risks</span>
              <ul className="mt-1.5 space-y-1">
                {result.risks.map((risk, i) => (
                  <li key={i} className="text-sm text-yellow-600 dark:text-yellow-400 flex items-start gap-2">
                    <span className="flex-shrink-0 mt-0.5">&#9888;</span>
                    {risk}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Questions */}
          {result.questions.length > 0 && (
            <div>
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Open Questions</span>
              <ul className="mt-1.5 space-y-1">
                {result.questions.map((q, i) => (
                  <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                    <span className="text-primary flex-shrink-0">?</span>
                    {q}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-2 border-t border-border/50">
            <Button size="sm" onClick={() => onApply?.(result)}>
              Apply to Task
            </Button>
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              <XIcon size={14} className="mr-1" />
              Dismiss
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
