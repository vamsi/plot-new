// =============================================================================
// PLAN BRIEF EXECUTIVE SUMMARY
// AI-generated strategic overview — polished consulting-firm aesthetic
// =============================================================================

import { useScrollReveal } from '@/components/outline'

export function BriefExecutiveSummary({ summary }: { summary: string }) {
  const { ref, isVisible } = useScrollReveal()

  if (!summary) return null

  return (
    <section
      ref={ref}
      className={`transition-all duration-700 ease-out ${isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-8'}`}
    >
      <div className="brief-container py-14">
        <h2 className="brief-section-heading mb-6">Executive Summary</h2>
        <div className="brief-card p-8 sm:p-10 relative overflow-hidden">
          {/* Accent bar */}
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary/40 rounded-l-2xl" />

          <div className="prose-brief pl-4 sm:pl-6">
            {summary.split('\n\n').map((paragraph, i) => (
              <p key={i} className={i === 0 ? 'text-foreground/90 font-medium' : ''}>
                {paragraph}
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
