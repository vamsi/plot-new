import { memo, useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Zap } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { ThemeToggle } from '@/components/theme-toggle'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { NotificationCenter } from '@/components/notification-center'
import { api } from '@/lib/api'
import { formatTokens } from '@/lib/utils'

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
  return (
    <header className="h-14 px-4 grid grid-cols-[1fr_auto_1fr] items-center border-b border-border bg-background">
      <div className="flex items-center">
        <Link to="/" className="flex items-center gap-2">
          <Logo size={20} />
          <span className="text-sm font-semibold text-foreground">Plot</span>
        </Link>
      </div>

      <nav className="hidden md:flex items-center gap-1">
        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
          <Link to="/templates">Templates</Link>
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
          <Link to="/blog">Blog</Link>
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
          <Link to="/pricing">Pricing</Link>
        </Button>
        <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
          <Link to="/faq">FAQ</Link>
        </Button>
      </nav>

      <div className="flex items-center gap-2 justify-end">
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
  const [totalTokens, setTotalTokens] = useState<number>(0)

  useEffect(() => {
    api.getUsage().then(data => setTotalTokens(data.total_tokens)).catch(err => console.error('Failed to fetch usage:', err))
  }, [])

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
            <Zap size={14} />
            {formatTokens(totalTokens)} tokens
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
