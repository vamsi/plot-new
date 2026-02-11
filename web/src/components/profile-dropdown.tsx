import { useNavigate } from 'react-router-dom'
import { BookOpen, Settings } from 'lucide-react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  DollarIcon,
  UsersIcon,
  MessageIcon,
  ExternalIcon,
} from '@/components/icons'
import { useAuthStore } from '@/stores/auth-store'
import { useSettingsModal } from '@/components/settings-modal'

// =============================================================================
// PROFILE DROPDOWN
// =============================================================================

export function ProfileDropdown() {
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()
  const { setOpen: openSettings } = useSettingsModal()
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
        <DropdownMenuItem onClick={() => openSettings(true)}>
          <Settings className="h-4 w-4 mr-2 text-muted-foreground" />
          Settings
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

        {/* Sign out */}
        <DropdownMenuItem onClick={handleLogout} className="text-destructive">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
