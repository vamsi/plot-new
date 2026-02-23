// =============================================================================
// OUTLINE EXECUTIVE SUMMARY
// AI-generated strategic overview displayed in a polished card
// =============================================================================

import { cn } from '@/lib/utils'
import { useScrollReveal } from './use-outline-data'

interface OutlineExecutiveSummaryProps {
  summary: string
  animated?: boolean
}

export function OutlineExecutiveSummary({ summary, animated = true }: OutlineExecutiveSummaryProps) {
  const { ref, isVisible } = useScrollReveal(animated)

  if (!summary) return null

  return (
    <div
      ref={ref}
      className={cn(
        'transition-all duration-700 ease-out delay-75',
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8',
      )}
    >
      <div className="outline-section pb-8">
        <h2 className="outline-heading mb-4">Executive Summary</h2>
        <div className="outline-card p-6 sm:p-8">
          <div className="prose-brief">
            {summary.split('\n\n').map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
