import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { ThemeToggle } from '@/components/theme-toggle'
import { ProfileDropdown } from '@/components/profile-dropdown'

// =============================================================================
// ICONS
// =============================================================================

const GiftIcon = memo(function GiftIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <rect x="2" y="6" width="12" height="8" rx="1" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 6v8M2 9h12" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 6c0-2 1.5-3 3-3s2 1 1 2-3 1-4 1M8 6c0-2-1.5-3-3-3s-2 1-1 2 3 1 4 1" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
})

const CreditIcon = memo(function CreditIcon({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" className={className} aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 4v8M10.5 6c-.5-1-1.5-1.5-2.5-1.5S5.5 5 5.5 6.5 7 8 8 8.5s2.5.5 2.5 2S9.5 12 8 12s-2-1-2.5-1.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
})

// =============================================================================
// LOGGED OUT HEADER
// =============================================================================

function LoggedOutHeader() {
  return (
    <header className="h-14 px-4 flex items-center justify-between border-b border-border bg-background">
      <div className="flex items-center gap-6">
        <Link to="/" className="flex items-center gap-2">
          <Logo size={20} />
          <span className="text-sm font-semibold text-foreground">Plane</span>
        </Link>

        <nav className="hidden md:flex items-center gap-1">
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to="/templates">Templates</Link>
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to="/blog">Blog</Link>
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to="/changelog">Changelog</Link>
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to="/pricing">Pricing</Link>
          </Button>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to="/faq">FAQ</Link>
          </Button>
        </nav>
      </div>

      <div className="flex items-center gap-2">
        <ThemeToggle />
        <Button variant="ghost" size="sm" asChild>
          <Link to="/login">Sign In</Link>
        </Button>
        <Button size="sm" asChild>
          <Link to="/login">Sign Up</Link>
        </Button>
      </div>
    </header>
  )
}

// =============================================================================
// LOGGED IN HEADER
// =============================================================================

function LoggedInHeader() {
  const { credits } = useAuthStore()

  return (
    <header className="h-14 px-4 flex items-center justify-between border-b border-border bg-background">
      <div className="flex items-center gap-3">
        <Link to="/" className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-accent transition-colors">
          <Logo size={18} />
          <span className="text-sm font-medium text-foreground">Plane</span>
        </Link>
      </div>

      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" className="h-8 text-xs">Upgrade</Button>
        <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground">Feedback</Button>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground">
          <GiftIcon size={14} />
          Refer
        </Button>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground">
          <CreditIcon size={14} />
          {credits.toFixed(2)}
        </Button>
        <ProfileDropdown />
      </div>
    </header>
  )
}

// =============================================================================
// MAIN HEADER COMPONENT
// =============================================================================

export function Header() {
  const { isAuthenticated } = useAuthStore()
  return isAuthenticated ? <LoggedInHeader /> : <LoggedOutHeader />
}
