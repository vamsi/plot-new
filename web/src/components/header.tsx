import { memo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Logo, ChevronDownIcon } from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { ThemeToggle } from '@/components/theme-toggle'
import { Plus, Check } from 'lucide-react'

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
  const navigate = useNavigate()
  const {
    user,
    workspaces,
    currentWorkspace,
    credits,
    logout,
    setCurrentWorkspace,
  } = useAuthStore()

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  const handleSwitchWorkspace = (slug: string) => {
    setCurrentWorkspace(slug)
    navigate(`/${slug}`)
  }

  const handleCreateWorkspace = () => {
    navigate('/create-workspace')
  }

  return (
    <header className="h-14 px-4 flex items-center justify-between border-b border-border bg-background">
      <div className="flex items-center gap-3">
        {/* Workspace Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center gap-2 px-2 py-1 rounded-md hover:bg-accent transition-colors"
              aria-label={`Switch workspace. Current: ${currentWorkspace?.name || 'None selected'}`}
            >
              <Logo size={18} />
              <span className="text-sm font-medium text-foreground">
                {currentWorkspace?.name || 'Select workspace'}
              </span>
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                {currentWorkspace?.tier === 'free' ? 'Free' : currentWorkspace?.tier}
              </Badge>
              <ChevronDownIcon size={12} className="text-muted-foreground" aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            {workspaces.map((ws) => (
              <DropdownMenuItem
                key={ws.id}
                onClick={() => handleSwitchWorkspace(ws.slug)}
                className="flex items-center justify-between"
              >
                <div className="flex items-center gap-2">
                  <Logo size={16} />
                  <span>{ws.name}</span>
                </div>
                {currentWorkspace?.id === ws.id && <Check className="w-4 h-4" />}
              </DropdownMenuItem>
            ))}

            <DropdownMenuSeparator />

            <DropdownMenuItem onClick={handleCreateWorkspace}>
              <Plus className="w-4 h-4 mr-2" />
              Create workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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
        <ThemeToggle />

        {/* Profile Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="ml-1" aria-label={`User menu for ${user?.name || 'user'}`}>
              <Avatar className="h-8 w-8">
                <AvatarImage src={user?.avatar} alt="" />
                <AvatarFallback className="text-xs" aria-hidden="true">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="px-2 py-1.5">
              <div className="text-sm font-medium">{user?.name}</div>
              <div className="text-xs text-muted-foreground">{user?.email}</div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem>Profile</DropdownMenuItem>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuItem>Billing</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleLogout} className="text-destructive">
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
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
