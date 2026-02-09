// =============================================================================
// APP SIDEBAR - Collapsible navigation
// =============================================================================

import { useEffect, useState, useCallback, useRef, memo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useAuthStore } from '@/stores/auth-store'
import { usePlanStore } from '@/stores/plan-store'
import { useWorkspace } from '@/providers/workspace-provider'
import { useCommandMenu } from '@/components/command-menu'
import {
  Plus,
  Search,
  Library,
  LayoutTemplate,
  FileText,
  Star,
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
  const { workspaceSlug: slug } = useWorkspace()
  const { sidebarCollapsed, toggleSidebar } = useAuthStore()
  const { plans, fetchPlans, favorites, fetchFavorites } = usePlanStore()
  const { setOpen: openCommandMenu } = useCommandMenu()
  const sidebarRef = useRef<HTMLElement>(null)

  const [width, setWidth] = useState(() => {
    if (typeof window === 'undefined') return DEFAULT_WIDTH
    const saved = localStorage.getItem('sidebar_width')
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH
  })
  const [isResizing, setIsResizing] = useState(false)
  const isLibrary = location.pathname.includes('/library')
  const isTemplates = location.pathname.includes('/templates')
  const recentPlans = plans
  const collapsed = sidebarCollapsed

  useEffect(() => {
    if (slug) {
      fetchPlans(slug, { limit: 25 })
      fetchFavorites(slug)
    }
  }, [slug, fetchPlans, fetchFavorites])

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

  const goTo = useCallback((path: string) => slug && navigate(`/${slug}${path}`), [slug, navigate])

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
        {/* New Plan */}
        <div className={cn('p-2', collapsed && 'px-1.5')}>
          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button onClick={() => goTo('/new')} size="icon" className="w-full h-9">
                  <Plus className="w-4 h-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">New Plan</TooltipContent>
            </Tooltip>
          ) : (
            <Button onClick={() => goTo('/new')} className="w-full justify-start gap-2 h-9">
              <Plus className="w-4 h-4 flex-shrink-0" />
              <span>New Plan</span>
            </Button>
          )}
        </div>

        {/* Navigation */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <nav className={cn('px-2 space-y-1', collapsed && 'px-1.5')}>
            <NavItem
              icon={Search}
              label="Search"
              collapsed={collapsed}
              onClick={() => openCommandMenu(true)}
              shortcut="⌘K"
            />
            <NavItem
              icon={Library}
              label="All Plans"
              collapsed={collapsed}
              active={isLibrary}
              onClick={() => goTo('/library')}
            />
            <NavItem
              icon={LayoutTemplate}
              label="Templates"
              collapsed={collapsed}
              active={isTemplates}
              onClick={() => goTo('/templates')}
            />

            {/* Favorites */}
            <Section title="Favorites" collapsed={collapsed}>
              {favorites.length === 0 ? (
                collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="flex justify-center py-2">
                        <Star className="w-4 h-4 text-muted-foreground/40" />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="right">No favorites</TooltipContent>
                  </Tooltip>
                ) : (
                  <div className="py-2 px-3 text-xs text-muted-foreground">
                    Star plans for quick access
                  </div>
                )
              ) : (
                favorites.map((plan) => (
                  <NavItem
                    key={plan.id}
                    icon={Star}
                    label={plan.name}
                    collapsed={collapsed}
                    onClick={() => goTo(`/plans/${plan.id}`)}
                  />
                ))
              )}
            </Section>

            {/* Recent */}
            <Section title="Recent" collapsed={collapsed}>
              {recentPlans.length === 0 ? (
                collapsed ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="flex justify-center py-2">
                        <FileText className="w-4 h-4 text-muted-foreground/40" />
                      </div>
                    </TooltipTrigger>
                    <TooltipContent side="right">No recent plans</TooltipContent>
                  </Tooltip>
                ) : (
                  <div className="py-2 px-3 text-xs text-muted-foreground">No plans yet</div>
                )
              ) : (
                <>
                {recentPlans.map((plan) => (
                  <NavItem
                    key={plan.id}
                    icon={FileText}
                    label={plan.name}
                    collapsed={collapsed}
                    onClick={() => goTo(`/plans/${plan.id}`)}
                  />
                ))}
                {!collapsed && (
                  <div className="pt-1">
                    <NavItem
                      icon={Library}
                      label="All Plans"
                      collapsed={collapsed}
                      onClick={() => goTo('/library')}
                    />
                  </div>
                )}
              </>
              )}
            </Section>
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
  shortcut?: string
}

const NavItem = memo(function NavItem({ icon: Icon, label, collapsed, active, onClick, shortcut }: NavItemProps) {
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
        <TooltipContent side="right">
          {label}
          {shortcut && <span className="ml-2 text-muted-foreground">{shortcut}</span>}
        </TooltipContent>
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
      {shortcut && (
        <kbd className="ml-auto text-[10px] font-mono text-muted-foreground bg-muted px-1.5 py-0.5 rounded flex-shrink-0" aria-hidden="true">
          {shortcut}
        </kbd>
      )}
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
