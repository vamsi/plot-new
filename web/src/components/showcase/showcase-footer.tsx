// =============================================================================
// SHOWCASE FOOTER
// CTA footer encouraging plan creation
// =============================================================================

import { Link } from 'react-router-dom'
import { Logo } from '@/components/icons'

export function ShowcaseFooter() {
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
  )
}
