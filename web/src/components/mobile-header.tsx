// =============================================================================
// MOBILE HEADER — Compact top bar for mobile screens
// =============================================================================

import { memo } from 'react'
import { Menu } from 'lucide-react'
import { Logo } from '@/components/icons'
import { ProfileDropdown } from '@/components/profile-dropdown'

interface MobileHeaderProps {
  onMenuOpen: () => void
  title?: string
}

export const MobileHeader = memo(function MobileHeader({ onMenuOpen, title }: MobileHeaderProps) {
  return (
    <header className="min-h-12 pt-[env(safe-area-inset-top)] flex items-center px-3 gap-3 border-b border-border bg-background flex-shrink-0">
      <button
        onClick={onMenuOpen}
        className="flex items-center justify-center w-10 h-10 -ml-1 rounded-md text-foreground hover:bg-accent transition-colors"
        aria-label="Open navigation"
      >
        <Menu className="w-5 h-5" />
      </button>
      <div className="flex-1 flex items-center gap-2 min-w-0">
        <Logo size={18} />
        {title ? (
          <span className="text-sm font-medium text-foreground truncate">{title}</span>
        ) : (
          <span className="text-sm font-semibold text-foreground">Plot</span>
        )}
      </div>
      <ProfileDropdown />
    </header>
  )
})
