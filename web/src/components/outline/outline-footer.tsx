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
    <footer className="outline-section pb-8 mt-4">
      <div className="view-content-box relative overflow-hidden bg-background-secondary">
        <div className="absolute inset-0 bg-gradient-to-t from-primary/[0.03] to-transparent" />

        <div className="relative py-16 text-center">
          <div className="flex items-center justify-center mb-5">
            <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 shadow-sm">
              <Logo size={24} />
            </div>
          </div>

          <p className="text-xl font-semibold text-foreground mb-2 tracking-tight">
            Planned with Plot
          </p>
          <p className="text-muted-foreground text-sm mb-10 max-w-sm mx-auto leading-relaxed">
            Describe any goal. Get a complete execution plan with tasks,
            timelines, and ready-to-use artifacts — in under 60&nbsp;seconds.
          </p>

          <div className="flex items-center justify-center gap-3 flex-wrap">
            {onUseTemplate && (
              <button
                onClick={onUseTemplate}
                disabled={isForking}
                className="inline-flex items-center gap-2 px-7 py-3 bg-primary text-primary-foreground rounded-xl text-sm font-semibold shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/30 hover:opacity-90 transition-all disabled:opacity-50"
              >
                <SparkIcon size={16} />
                {isForking ? 'Copying plan...' : 'Use as template'}
              </button>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-7 py-3 bg-foreground text-background rounded-xl text-sm font-semibold shadow-md hover:opacity-90 transition-all"
            >
              Create your own
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M5 12h14M12 5l7 7-7 7" />
              </svg>
            </Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
