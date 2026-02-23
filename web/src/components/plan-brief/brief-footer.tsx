// =============================================================================
// PLAN BRIEF FOOTER
// "Planned with Plot" badge + CTA button
// =============================================================================

import { Link } from 'react-router-dom'
import { Logo, SparkIcon } from '@/components/icons'

interface BriefFooterProps {
  onUseTemplate?: () => void
  isForking?: boolean
}

export function BriefFooter({ onUseTemplate, isForking }: BriefFooterProps) {
  return (
    <footer className="border-t border-border bg-background-secondary">
      <div className="brief-container py-16 text-center">
        {/* "Planned with Plot" watermark */}
        <div className="flex items-center justify-center gap-2.5 mb-4">
          <Logo size={24} />
          <span className="text-base font-semibold text-foreground">Plot</span>
        </div>

        <p className="text-muted-foreground text-sm mb-2">
          Planned with Plot
        </p>
        <p className="text-muted-foreground/70 text-xs mb-8 max-w-md mx-auto">
          Create beautiful, AI-powered plans for your projects, campaigns, and goals — in 60 seconds.
        </p>

        <div className="flex items-center justify-center gap-3 flex-wrap">
          {onUseTemplate && (
            <button
              onClick={onUseTemplate}
              disabled={isForking}
              className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 shadow-sm"
            >
              <SparkIcon size={16} />
              {isForking ? 'Copying plan...' : 'Use this plan as a template'}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-6 py-3 bg-foreground text-background rounded-xl text-sm font-semibold hover:opacity-90 transition-opacity shadow-sm"
          >
            Create your own plan in 60 seconds
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </footer>
  )
}
