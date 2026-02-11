// =============================================================================
// APP SIDEBAR - Navigation + Favourites + Recents
// =============================================================================

import { useState, useCallback, useEffect, useRef, memo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useAuthStore } from '@/stores/auth-store'
import { usePlanStore } from '@/stores/plan-store'
import { useCommandMenu } from '@/components/command-menu'
import {
  Search,
  Pencil,
  Home,
  Library,
  Users,
  Star,
  FileText,
  PanelLeftClose,
  PanelLeft,
} from 'lucide-react'

const COLLAPSED_WIDTH = 56
const MIN_WIDTH = 200
const MAX_WIDTH = 400
const DEFAULT_WIDTH = 240

export function AppSidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const { sidebarCollapsed, toggleSidebar } = useAuthStore()
  const { favorites, fetchFavorites, recentPlans, fetchRecentPlans } = usePlanStore()
  const { setOpen: openCommandMenu } = useCommandMenu()
  const sidebarRef = useRef<HTMLElement>(null)

  const [width, setWidth] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WIDTH
    const saved = localStorage.getItem('sidebar_width')
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)

  const isHome = location.pathname === '/'
  const isPlans = location.pathname === '/plans'
  const isShared = location.pathname === '/shared'
  const collapsed = sidebarCollapsed

  useEffect(() => {
    fetchFavorites()
    fetchRecentPlans()
  }, [fetchFavorites, fetchRecentPlans])

  useEffect(() => {
    if (!collapsed) {
      localStorage.setItem('sidebar_width', String(width))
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

  const goTo = useCallback((path: string) => navigate(path), [navigate])

  return (
    <TooltipProvider delayDuration={0}>
      <aside
        ref={sidebarRef}
        style={{ width: collapsed ? COLLAPSED_WIDTH : width }}
        className={cn(
          'h-[calc(100vh-56px)] bg-background border-r border-border flex flex-col flex-shrink-0 overflow-hidden relative',
          !isResizing && 'transition-all duration-200'
        )}
        role="navigation"
        aria-label="Main navigation"
      >
        {/* Search bar + New plan pencil */}
        <div className={cn('p-2', collapsed && 'px-1.5')}>
          {collapsed ? (
            <div className="space-y-1">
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
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => goTo('/')}
                    className="flex items-center justify-center w-full py-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    aria-label="New Plan"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">New Plan</TooltipContent>
              </Tooltip>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => openCommandMenu(true)}
                className="flex-1 flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-card text-sm text-muted-foreground hover:border-border-hover hover:bg-accent transition-colors"
              >
                <Search className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1 text-left truncate">Search</span>
                <kbd className="text-[10px] font-mono bg-muted px-1.5 py-0.5 rounded border border-border shrink-0">
                  &#8984;K
                </kbd>
              </button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => goTo('/')}
                    className="flex items-center justify-center w-9 h-9 rounded-lg border border-border bg-card text-muted-foreground hover:border-border-hover hover:bg-accent hover:text-foreground transition-colors shrink-0"
                    aria-label="New Plan"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">New Plan</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>

        {/* Navigation + Sections */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <nav className={cn('px-2 space-y-1 mt-1', collapsed && 'px-1.5')}>
            <NavItem
              icon={Home}
              label="Home"
              collapsed={collapsed}
              active={isHome}
              onClick={() => goTo('/')}
            />
            <NavItem
              icon={Library}
              label="Plans"
              collapsed={collapsed}
              active={isPlans}
              onClick={() => goTo('/plans')}
            />
            <NavItem
              icon={Users}
              label="Shared with me"
              collapsed={collapsed}
              active={isShared}
              onClick={() => goTo('/shared')}
            />

            {/* Favourites */}
            {favorites.length > 0 && (
              <Section title="Favourites" collapsed={collapsed}>
                {favorites.map((plan) => (
                  <NavItem
                    key={plan.id}
                    icon={Star}
                    label={plan.name}
                    collapsed={collapsed}
                    onClick={() => goTo(`/plans/${plan.id}`)}
                  />
                ))}
              </Section>
            )}

            {/* Recents (exclude favourites) */}
            {(() => {
              const favIds = new Set(favorites.map(f => f.id))
              const filtered = recentPlans.filter(p => !favIds.has(p.id))
              if (filtered.length === 0) return null
              return (
                <Section title="Recents" collapsed={collapsed}>
                  {filtered.map((plan) => (
                    <NavItem
                      key={plan.id}
                      icon={FileText}
                      label={plan.name}
                      collapsed={collapsed}
                      onClick={() => goTo(`/plans/${plan.id}`)}
                    />
                  ))}
                </Section>
              )
            })()}
          </nav>
        </div>

        {/* Collapse Toggle */}
        <div className={cn('p-2 border-t border-border', collapsed && 'px-1.5')}>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={toggleSidebar}
                  className="flex items-center justify-center w-full py-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                  aria-label="Expand sidebar"
                  aria-expanded={false}
                >
                  <PanelLeft className="w-4 h-4" aria-hidden="true" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand</TooltipContent>
            </Tooltip>
          ) : (
            <button
              onClick={toggleSidebar}
              className="flex items-center gap-3 w-full px-3 py-2 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors text-sm"
              aria-label="Collapse sidebar"
              aria-expanded={true}
            >
              <PanelLeftClose className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
              <span>Collapse</span>
            </button>
          )}
        </div>

        {/* Resize Handle */}
        {!collapsed && (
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
// NAV ITEM
// =============================================================================

interface NavItemProps {
  icon: React.ComponentType<{ className?: string }>
  label: string
  collapsed: boolean
  active?: boolean
  onClick: () => void
}

const NavItem = memo(function NavItem({ icon: Icon, label, collapsed, active, onClick }: NavItemProps) {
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
            <Icon className="w-4 h-4" aria-hidden="true" />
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
      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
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
    <div className="pt-4">
      {!collapsed && (
        <h3 className="px-3 mb-1 text-xs font-medium text-muted-foreground uppercase tracking-wider">
          {title}
        </h3>
      )}
      <div className="space-y-0.5">{children}</div>
    </div>
  )
})
