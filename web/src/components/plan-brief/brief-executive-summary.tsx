// =============================================================================
// PLAN BRIEF EXECUTIVE SUMMARY
// AI-generated strategic overview section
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
      <div className="brief-container py-12">
        <h2 className="brief-section-heading mb-6">Executive Summary</h2>
        <div className="brief-card p-8 sm:p-10">
          <div className="prose-brief">
            {summary.split('\n\n').map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
