// =============================================================================
// PLOT BRIEF FOOTER
// Premium "Planned with Plot" branding + conversion CTAs
// =============================================================================

import { Link } from 'react-router-dom'
import { Logo, SparkIcon } from '@/components/icons'

interface BriefFooterProps {
  onUseTemplate?: () => void
  isForking?: boolean
}

export function BriefFooter({ onUseTemplate, isForking }: BriefFooterProps) {
  return (
    <footer className="border-t border-border bg-background-secondary relative overflow-hidden">
      {/* Subtle gradient background */}
      <div className="absolute inset-0 bg-gradient-to-t from-primary/[0.02] to-transparent" />

      <div className="relative brief-container py-20 text-center">
        {/* Logo mark */}
        <div className="flex items-center justify-center gap-3 mb-5">
          <div className="flex items-center justify-center w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 shadow-sm">
            <Logo size={24} />
          </div>
        </div>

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
              className="inline-flex items-center gap-2 px-7 py-3.5 bg-primary text-primary-foreground rounded-xl text-sm font-semibold hover:opacity-90 transition-all disabled:opacity-50 shadow-md shadow-primary/20 hover:shadow-lg hover:shadow-primary/30"
            >
              <SparkIcon size={16} />
              {isForking ? 'Copying plan...' : 'Use as template'}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-7 py-3.5 bg-foreground text-background rounded-xl text-sm font-semibold hover:opacity-90 transition-all shadow-md"
          >
            Create your own
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>
    </footer>
  )
}
