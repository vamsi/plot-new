// =============================================================================
// APP SIDEBAR - Logo + Navigation + Favourites + Recents + Utilities
// =============================================================================

import { useState, useCallback, useEffect, useRef, memo } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useShallow } from 'zustand/react/shallow'
import { useAuthStore } from '@/stores/auth-store'
import { useThemeStore } from '@/stores/theme-store'
import { usePlotLibraryStore } from '@/stores/plot-library-store'
import { useCommandMenu } from '@/components/command-menu'
import { useSettingsModal } from '@/components/settings-modal'
import { Logo } from '@/components/icons'
import {
  Search,
  Pencil,
  Library,
  Users,
  Star,
  FileText,
  PanelLeftClose,
  Settings,
  Sun,
  Moon,
  Monitor,
  Smartphone,
  Download,
  BookOpen,
  CheckSquare,
  Loader,
  Bell,
  Bot,
  Layers,
} from 'lucide-react'
import { usePWAInstall } from '@/hooks/use-pwa-install'
import { useGenerationStore } from '@/stores/generation-store'
import { useNotificationStore } from '@/stores/notification-store'

const COLLAPSED_WIDTH = 56
const MIN_WIDTH = 200
const MAX_WIDTH = 400
const DEFAULT_WIDTH = 240

interface AppSidebarProps {
  /** Called after a navigation link click (used by mobile Sheet to close). */
  onNavigate?: () => void
  /** When true, sidebar is rendered inside a Sheet — no resize handle, always expanded, h-full. */
  inSheet?: boolean
}

export function AppSidebar({ onNavigate, inSheet }: AppSidebarProps = {}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { sidebarCollapsed, toggleSidebar } = useAuthStore(
    useShallow((s) => ({ sidebarCollapsed: s.sidebarCollapsed, toggleSidebar: s.toggleSidebar }))
  )
  const { favorites, recentPlots } = usePlotLibraryStore(
    useShallow((s) => ({ favorites: s.favorites, recentPlots: s.recentPlots }))
  )
  const fetchFavorites = usePlotLibraryStore((s) => s.fetchFavorites)
  const fetchRecentPlots = usePlotLibraryStore((s) => s.fetchRecentPlots)
  const { setOpen: openCommandMenu } = useCommandMenu()
  const sidebarRef = useRef<HTMLElement>(null)

  const [width, setWidth] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WIDTH
    try {
      const saved = localStorage.getItem('sidebar_width:v1')
      return saved ? Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, parseInt(saved, 10))) : DEFAULT_WIDTH
    } catch {
      return DEFAULT_WIDTH
    }
  })
  const [isResizing, setIsResizing] = useState(false)

  const isHome = location.pathname === '/'
  const isPlots = location.pathname === '/plots'
  const isShared = location.pathname === '/shared'
  const isTasks = location.pathname === '/tasks' || location.pathname.startsWith('/tasks/')
  const isArtifacts = location.pathname === '/artifacts'
  const isGenerations = location.pathname === '/generations'
  const isSpaces = location.pathname.startsWith('/spaces')
  const isAgents = location.pathname.startsWith('/agents')
  const isNotifications = location.pathname === '/notifications'
  const notifUnreadCount = useNotificationStore((s) => s.unreadCount)
  const collapsed = sidebarCollapsed
  const { hasActiveJobs, startPolling, stopPolling } = useGenerationStore()

  useEffect(() => {
    fetchFavorites()
    fetchRecentPlots()
    startPolling()
    return () => stopPolling()
  }, [fetchFavorites, fetchRecentPlots, startPolling, stopPolling])

  useEffect(() => {
    if (!collapsed) {
      try {
        localStorage.setItem('sidebar_width:v1', String(width))
      } catch {
        // Silently fail in incognito/quota exceeded
      }
    }
  }, [width, collapsed])

  const startResize = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])

  useEffect(() => {
    if (!isResizing) return

    const doc = sidebarRef.current?.ownerDocument ?? document
    const onMouseMove = (e: MouseEvent) => {
      const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, e.clientX))
      setWidth(newWidth)
    }

    const onMouseUp = () => setIsResizing(false)

    doc.addEventListener('mousemove', onMouseMove)
    doc.addEventListener('mouseup', onMouseUp)
    doc.body.style.cursor = 'col-resize'
    doc.body.style.userSelect = 'none'

    return () => {
      doc.removeEventListener('mousemove', onMouseMove)
      doc.removeEventListener('mouseup', onMouseUp)
      doc.body.style.cursor = ''
      doc.body.style.userSelect = ''
    }
  }, [isResizing])

  const goTo = useCallback((path: string) => {
    navigate(path)
    onNavigate?.()
  }, [navigate, onNavigate])

  // In sheet mode: always expanded, fill sheet, no resize
  const effectiveCollapsed = inSheet ? false : collapsed

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        ref={sidebarRef}
        style={inSheet ? undefined : { width: effectiveCollapsed ? COLLAPSED_WIDTH : width }}
        className={cn(
          'bg-muted/40 flex flex-col flex-shrink-0 overflow-hidden relative',
          inSheet ? 'h-full' : 'h-dvh border-r border-border',
          !inSheet && !isResizing && 'transition-all duration-200'
        )}
        role="navigation"
        aria-label="Main navigation"
      >
        {/* Logo Header Row */}
        <div className={cn('h-12 mb-1 flex items-center flex-shrink-0', effectiveCollapsed ? 'justify-center px-1.5' : 'justify-between px-3')}>
          {effectiveCollapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleSidebar}
                  className="flex items-center justify-center w-8 h-8 rounded-md text-foreground hover:bg-accent transition-colors"
                  aria-label="Expand sidebar"
                >
                  <Logo size={18} />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar</TooltipContent>
            </Tooltip>
          ) : (
            <>
              <Link to="/" className="flex items-center gap-2 px-1 py-1 rounded-md hover:bg-accent transition-colors">
                <Logo size={18} />
                <span className="text-sm font-semibold text-foreground">Plot</span>
              </Link>
              {!inSheet && (
                <button
                  onClick={toggleSidebar}
                  className="flex items-center justify-center w-7 h-7 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  aria-label="Collapse sidebar"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )}
            </>
          )}
        </div>

        {/* Search bar */}
        <div className={cn('px-2 pb-3', effectiveCollapsed && 'px-1.5')}>
          {effectiveCollapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => openCommandMenu(true)}
                  className="flex items-center justify-center w-full py-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  aria-label="Search"
                >
                  <Search className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">
                Search <span className="text-muted-foreground">&#8984;K</span>
              </TooltipContent>
            </Tooltip>
          ) : (
            <button
              onClick={() => openCommandMenu(true)}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-background text-sm text-muted-foreground hover:border-border-hover hover:bg-accent transition-colors w-full"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="flex-1 text-left truncate">Search</span>
              <kbd className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded border border-border shrink-0">
                &#8984;K
              </kbd>
            </button>
          )}
        </div>

        {/* Navigation + Sections */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <nav className={cn('px-2 space-y-1', effectiveCollapsed && 'px-1.5')}>
            <NavItem
              icon={Pencil}
              label="New plot"
              collapsed={effectiveCollapsed}
              active={isHome}
              onClick={() => goTo('/')}
            />
            <NavItem
              icon={Library}
              label="Plots"
              collapsed={effectiveCollapsed}
              active={isPlots}
              onClick={() => goTo('/plots')}
            />
            <NavItem
              icon={CheckSquare}
              label="Tasks"
              collapsed={effectiveCollapsed}
              active={isTasks}
              onClick={() => goTo('/tasks')}
            />
            <NavItem
              icon={BookOpen}
              label="Artifacts"
              collapsed={effectiveCollapsed}
              active={isArtifacts}
              onClick={() => goTo('/artifacts')}
            />
            <NavItem
              icon={Layers}
              label="Spaces"
              collapsed={effectiveCollapsed}
              active={isSpaces}
              onClick={() => goTo('/spaces')}
            />
            <NavItem
              icon={Loader}
              label="Generations"
              collapsed={effectiveCollapsed}
              active={isGenerations}
              onClick={() => goTo('/generations')}
              badge={hasActiveJobs || undefined}
            />
            <NavItem
              icon={Bot}
              label="Agents"
              collapsed={effectiveCollapsed}
              active={isAgents}
              onClick={() => goTo('/agents')}
            />
            <NavItem
              icon={Bell}
              label="Notifications"
              collapsed={effectiveCollapsed}
              active={isNotifications}
              onClick={() => goTo('/notifications')}
              badge={notifUnreadCount > 0 || undefined}
            />
            <NavItem
              icon={Users}
              label="Shared with me"
              collapsed={effectiveCollapsed}
              active={isShared}
              onClick={() => goTo('/shared')}
            />

            {/* Favourites */}
            {favorites.length > 0 ? (
              <Section title="Favourites" collapsed={effectiveCollapsed}>
                {favorites.map((plot) => (
                  <NavItem
                    key={plot.id}
                    icon={Star}
                    emoji={plot.icon || undefined}
                    label={plot.name}
                    collapsed={effectiveCollapsed}
                    onClick={() => goTo(`/plots/${plot.key}`)}
                  />
                ))}
              </Section>
            ) : null}

            {/* Recents (exclude favourites) */}
            {(() => {
              const favIds = new Set(favorites.map(f => f.id))
              const filtered = recentPlots.filter(p => !favIds.has(p.id))
              if (filtered.length === 0) return null
              return (
                <Section title="Recents" collapsed={effectiveCollapsed}>
                  {filtered.map((plot) => (
                    <NavItem
                      key={plot.id}
                      icon={FileText}
                      emoji={plot.icon || undefined}
                      label={plot.name}
                      collapsed={effectiveCollapsed}
                      onClick={() => goTo(`/plots/${plot.key}`)}
                    />
                  ))}
                </Section>
              )
            })()}
          </nav>
        </div>

        {/* Bottom Utility Row */}
        <UtilityRow collapsed={effectiveCollapsed} />

        {/* Resize Handle (hidden in sheet mode) */}
        {!inSheet && !effectiveCollapsed && (
          <div
            onMouseDown={startResize}
            className={cn(
              'absolute right-0 top-0 bottom-0 w-1 cursor-col-resize hover:bg-primary/30 transition-colors',
              isResizing && 'bg-primary/50'
            )}
          />
        )}
      </aside>
    </TooltipProvider>
  )
}

// =============================================================================
// UTILITY ROW — Bottom icons (Settings, Theme, Download, Docs)
// =============================================================================

const UtilityRow = memo(function UtilityRow({ collapsed }: { collapsed: boolean }) {
  const { theme, setTheme } = useThemeStore()
  const { setOpen: openSettings } = useSettingsModal()
  const { canInstall, install } = usePWAInstall()

  const handleInstall = useCallback(async () => {
    if (canInstall) {
      await install()
    } else {
      window.open('https://plane.so/download', '_blank')
    }
  }, [canInstall, install])

  return (
    <div className={cn(
      'flex-shrink-0 p-2 border-t border-border',
      collapsed ? 'flex flex-col items-center gap-1 px-1.5' : 'flex items-center gap-1 px-2'
    )}>
      <UtilityButton
        icon={Settings}
        label="Settings"
        collapsed={collapsed}
        onClick={() => openSettings(true)}
      />
      <ThemeUtilityButton collapsed={collapsed} theme={theme} setTheme={setTheme} />
      <UtilityButton
        icon={canInstall ? Download : Smartphone}
        label={canInstall ? 'Install App' : 'Download App'}
        collapsed={collapsed}
        onClick={handleInstall}
      />
      <UtilityButton
        icon={BookOpen}
        label="Documentation"
        collapsed={collapsed}
        onClick={() => window.open('https://docs.plane.so', '_blank')}
      />
    </div>
  )
})

// =============================================================================
// UTILITY BUTTON — Icon button with tooltip
// =============================================================================

interface UtilityButtonProps {
  icon: React.ComponentType<{ className?: string }>
  label: string
  collapsed: boolean
  onClick: () => void
}

const UtilityButton = memo(function UtilityButton({ icon: Icon, label, collapsed, onClick }: UtilityButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onClick}
          className="flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          aria-label={label}
        >
          <Icon className="w-4 h-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={collapsed ? 'right' : 'top'}>{label}</TooltipContent>
    </Tooltip>
  )
})

// =============================================================================
// THEME UTILITY BUTTON — With popover for theme selection
// =============================================================================

const ThemeUtilityButton = memo(function ThemeUtilityButton({
  collapsed,
  theme,
  setTheme,
}: {
  collapsed: boolean
  theme: 'system' | 'light' | 'dark'
  setTheme: (t: 'system' | 'light' | 'dark') => void
}) {
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              className="flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
              aria-label="Theme"
            >
              <ThemeIcon className="w-4 h-4" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent side={collapsed ? 'right' : 'top'}>Theme</TooltipContent>
      </Tooltip>
      <PopoverContent side={collapsed ? 'right' : 'top'} align="center" className="w-auto p-1.5">
        <div className="flex bg-secondary rounded-md p-0.5">
          {([
            { value: 'system' as const, icon: Monitor },
            { value: 'light' as const, icon: Sun },
            { value: 'dark' as const, icon: Moon },
          ]).map((opt) => (
            <button
              key={opt.value}
              onClick={() => setTheme(opt.value)}
              className={cn(
                'flex items-center justify-center px-2.5 py-1.5 rounded text-xs transition-all',
                theme === opt.value
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <opt.icon className="h-3.5 w-3.5" />
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
})

// =============================================================================
// NAV ITEM
// =============================================================================

interface NavItemProps {
  icon: React.ComponentType<{ className?: string }>
  emoji?: string
  label: string
  collapsed: boolean
  active?: boolean
  badge?: boolean
  onClick: () => void
}

const NavItem = memo(function NavItem({ icon: Icon, emoji, label, collapsed, active, badge, onClick }: NavItemProps) {
  const iconElement = emoji ? (
    <span className="w-4 h-4 flex items-center justify-center text-sm flex-shrink-0">{emoji}</span>
  ) : (
    <span className="relative flex-shrink-0">
      <Icon className="w-4 h-4" aria-hidden="true" />
      {badge && (
        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-primary rounded-full animate-pulse" />
      )}
    </span>
  )

  if (collapsed) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            onClick={onClick}
            className={cn(
              'flex items-center justify-center w-full py-2 rounded-md transition-colors',
              active
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            )}
            aria-label={label}
            aria-current={active ? 'page' : undefined}
          >
            {iconElement}
          </button>
        </TooltipTrigger>
        <TooltipContent side="right">{label}</TooltipContent>
      </Tooltip>
    )
  }

  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-3 w-full min-w-0 px-3 py-2 rounded-md transition-colors text-sm overflow-hidden',
        active
          ? 'bg-accent text-foreground font-medium'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
      )}
      aria-current={active ? 'page' : undefined}
    >
      {iconElement}
      <span className="truncate flex-1 text-left">{label}</span>
    </button>
  )
})

// =============================================================================
// SECTION
// =============================================================================

interface SectionProps {
  title: string
  collapsed: boolean
  children: React.ReactNode
}

const Section = memo(function Section({ title, collapsed, children }: SectionProps) {
  return (
    <div className="pt-5">
      {!collapsed && (
        <h3 className="px-3 mb-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {title}
        </h3>
      )}
      <div className="space-y-0.5">{children}</div>
    </div>
  )
})
