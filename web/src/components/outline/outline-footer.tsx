// =============================================================================
// OUTLINE FOOTER
// "Planned with Plot" branding + conversion CTAs
// =============================================================================

import { Link } from 'react-router-dom'
import { Logo, SparkIcon } from '@/components/icons'

interface OutlineFooterProps {
  onUseTemplate?: () => void
  isForking?: boolean
}

export function OutlineFooter({ onUseTemplate, isForking }: OutlineFooterProps) {
  return (
    <div className="border-t border-border mt-4">
      <div className="page-container py-16 text-center">
        <Logo size={20} className="mx-auto mb-4" />

        <p className="text-lg font-semibold text-foreground mb-1">
          Planned with Plot
        </p>
        <p className="text-muted-foreground text-sm mb-10 max-w-md mx-auto leading-relaxed">
          Describe any goal. Get a complete execution plan with tasks,
          timelines, and ready-to-use artifacts — in under 60 seconds.
        </p>

        <div className="flex items-center justify-center gap-4 flex-wrap">
          {onUseTemplate && (
            <button
              onClick={onUseTemplate}
              disabled={isForking}
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:opacity-90 transition-all disabled:opacity-50"
            >
              <SparkIcon size={16} />
              {isForking ? 'Copying plan...' : 'Use as template'}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-7 py-3.5 bg-foreground text-background rounded-xl text-sm font-semibold hover:opacity-90 transition-all"
          >
            Create your own
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </div>
  )
}
