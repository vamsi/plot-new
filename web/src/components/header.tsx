import { memo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Coins, Menu } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { ThemeToggle } from '@/components/theme-toggle'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { NotificationCenter } from '@/components/notification-center'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { formatCredits } from '@/lib/utils'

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

// =============================================================================
// LOGGED OUT HEADER
// =============================================================================

function LoggedOutHeader() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)

  const navLinks = [
    { label: 'Templates', href: '/templates' },
    { label: 'Blog', href: '/blog' },
    { label: 'Pricing', href: '/pricing' },
    { label: 'FAQ', href: '/faq' },
  ]

  return (
    <header className="min-h-14 pt-[env(safe-area-inset-top)] px-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-background">
      <div className="flex items-center gap-2">
        {/* Mobile hamburger */}
        <button
          onClick={() => setMobileNavOpen(true)}
          className="md:hidden flex items-center justify-center w-9 h-9 rounded-md text-foreground hover:bg-accent transition-colors -ml-1"
          aria-label="Open navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <Link to="/" className="flex items-center gap-2">
          <Logo size={20} />
          <span className="text-sm font-semibold text-foreground">Plot</span>
        </Link>
      </div>

      <nav className="hidden md:flex items-center gap-1">
        {navLinks.map(link => (
          <Button key={link.href} variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link to={link.href}>{link.label}</Link>
          </Button>
        ))}
      </nav>

      <div className="flex items-center gap-2 justify-end">
        <ThemeToggle />
        <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
          <Link to="/login">Sign In</Link>
        </Button>
        <Button size="sm" asChild>
          <Link to="/login">Sign Up</Link>
        </Button>
      </div>

      {/* Mobile nav Sheet */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" showCloseButton className="w-64 p-0 pt-12">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <nav className="flex flex-col px-4 gap-1">
            {navLinks.map(link => (
              <Link
                key={link.href}
                to={link.href}
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center px-3 py-3 rounded-md text-sm text-foreground hover:bg-accent transition-colors"
              >
                {link.label}
              </Link>
            ))}
            <div className="border-t border-border mt-2 pt-2">
              <Link
                to="/login"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center px-3 py-3 rounded-md text-sm text-foreground hover:bg-accent transition-colors"
              >
                Sign In
              </Link>
            </div>
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  )
}

// =============================================================================
// LOGGED IN HEADER
// =============================================================================

function LoggedInHeader() {
  const credits = useAuthStore((s) => s.credits)

  const handleFeedback = () => {
    window.open('mailto:feedback@plane.so?subject=Plot Feedback', '_blank')
  }

  const handleRefer = () => {
    navigator.clipboard.writeText(window.location.origin).then(() => {
      toast.success('Link copied to clipboard!')
    }).catch(() => {
      toast.error('Failed to copy link')
    })
  }

  return (
    <header className="h-12 px-4 flex items-center justify-end bg-background">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground" onClick={handleFeedback}>
          Feedback
        </Button>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground" onClick={handleRefer}>
          <GiftIcon size={14} />
          Refer
        </Button>
        <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs text-muted-foreground" asChild>
          <Link to="/usage">
            <Coins size={14} />
            {formatCredits(credits)} credits
          </Link>
        </Button>
        <NotificationCenter />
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
