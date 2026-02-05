import { useNavigate } from 'react-router-dom'
import { Moon, Sun, Monitor, BookOpen } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  UserIcon,
  DollarIcon,
  UsersIcon,
  MessageIcon,
  ExternalIcon,
} from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { useThemeStore } from '@/stores/theme-store'
import { usePreferencesStore } from '@/stores/preferences-store'
import { cn } from '@/lib/utils'

// =============================================================================
// SEGMENTED CONTROL
// =============================================================================

interface SegmentedOption<T extends string> {
  value: T
  label: React.ReactNode
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="flex bg-secondary rounded-md p-0.5">
      {options.map((option) => (
        <button
          key={option.value}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            onChange(option.value)
          }}
          className={cn(
            'flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded text-xs transition-all',
            value === option.value
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

// =============================================================================
// THEME OPTIONS
// =============================================================================

const THEME_OPTIONS: SegmentedOption<'system' | 'light' | 'dark'>[] = [
  { value: 'system', label: <Monitor className="h-3.5 w-3.5" /> },
  { value: 'light', label: <Sun className="h-3.5 w-3.5" /> },
  { value: 'dark', label: <Moon className="h-3.5 w-3.5" /> },
]

const POSITION_OPTIONS: SegmentedOption<'left' | 'right'>[] = [
  { value: 'left', label: 'Left' },
  { value: 'right', label: 'Right' },
]

// =============================================================================
// PROFILE DROPDOWN
// =============================================================================

export function ProfileDropdown() {
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()
  const { theme, setTheme } = useThemeStore()
  const { agentPosition, setAgentPosition } = usePreferencesStore()

  const handleLogout = async () => {
    await logout()
    navigate('/')
  }

  return (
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
      <DropdownMenuContent align="end" className="w-72">
        {/* User info */}
        <div className="px-3 py-2">
          <div className="text-sm font-medium">{user?.name}</div>
          <div className="text-xs text-muted-foreground">{user?.email}</div>
        </div>
        <DropdownMenuSeparator />

        {/* Navigation */}
        <DropdownMenuItem onClick={() => navigate('/profile')}>
          <UserIcon size={16} className="mr-2 text-muted-foreground" />
          Profile
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="https://plane.so/pricing" target="_blank" rel="noopener noreferrer">
            <DollarIcon size={16} className="mr-2 text-muted-foreground" />
            Pricing
            <ExternalIcon size={10} className="ml-auto text-muted-foreground" />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="https://docs.plane.so" target="_blank" rel="noopener noreferrer">
            <BookOpen className="h-4 w-4 mr-2 text-muted-foreground" />
            Documentation
            <ExternalIcon size={10} className="ml-auto text-muted-foreground" />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href="https://community.plane.so" target="_blank" rel="noopener noreferrer">
            <UsersIcon size={16} className="mr-2 text-muted-foreground" />
            Community Forum
            <ExternalIcon size={10} className="ml-auto text-muted-foreground" />
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => navigate('/feedback')}>
          <MessageIcon size={16} className="mr-2 text-muted-foreground" />
          Feedback
        </DropdownMenuItem>
        <DropdownMenuSeparator />

        {/* Preferences */}
        <DropdownMenuLabel className="text-xs text-muted-foreground font-medium">
          Preferences
        </DropdownMenuLabel>

        {/* Theme */}
        <div className="px-2 py-1.5 flex items-center justify-between">
          <span className="text-sm">Theme</span>
          <div className="w-28">
            <SegmentedControl
              options={THEME_OPTIONS}
              value={theme}
              onChange={setTheme}
            />
          </div>
        </div>

        {/* Language */}
        <div className="px-2 py-1.5 flex items-center justify-between">
          <span className="text-sm">Language</span>
          <span className="text-sm text-muted-foreground">English</span>
        </div>

        {/* Agent Position */}
        <div className="px-2 py-1.5 flex items-center justify-between">
          <span className="text-sm">Agent Position</span>
          <div className="w-28">
            <SegmentedControl
              options={POSITION_OPTIONS}
              value={agentPosition}
              onChange={setAgentPosition}
            />
          </div>
        </div>
        <DropdownMenuSeparator />

        {/* Sign out */}
        <DropdownMenuItem onClick={handleLogout} className="text-destructive">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
