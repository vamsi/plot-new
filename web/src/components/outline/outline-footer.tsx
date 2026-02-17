// =============================================================================
// OUTLINE FOOTER
// CTA footer with "Use this plan" fork button + "Create your own" signup link
// =============================================================================

import { Link } from 'react-router-dom'
import { Logo, SparkIcon } from '@/components/icons'

interface OutlineFooterProps {
  onUseTemplate?: () => void
  isForking?: boolean
}

export function OutlineFooter({ onUseTemplate, isForking }: OutlineFooterProps) {
  return (
    <div className="border-t border-border bg-muted/30 mt-8">
      <div className="max-w-4xl mx-auto px-5 py-12 text-center">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Logo size={20} />
          <span className="text-sm font-semibold text-foreground">Plot</span>
        </div>

        <p className="text-muted-foreground text-sm mb-5">
          AI-powered plans for life and work
        </p>

        <div className="flex items-center justify-center gap-3 flex-wrap">
          {onUseTemplate && (
            <button
              onClick={onUseTemplate}
              disabled={isForking}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              <SparkIcon size={14} />
              {isForking ? 'Copying plan...' : 'Use this plan as a template'}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-foreground text-background rounded-lg text-sm font-medium hover:opacity-90 transition-opacity"
          >
            Create your own plan
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </div>
  )
}
