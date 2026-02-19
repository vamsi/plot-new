// =============================================================================
// COMMAND MENU (⌘K)
// Global search and quick actions using cmdk
// =============================================================================

import { useEffect, useState, useRef, useCallback, createContext, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { Command } from 'cmdk'
import { useAuthStore } from '@/stores/auth-store'
import { api } from '@/lib/api'
import type { Plot } from '@/types'
import { useSettingsModal } from '@/components/settings-modal'
import {
  Plus,
  Home,
  Users,
  Library,
  Settings,
  LogOut,
  Search,
  FileText,
} from 'lucide-react'

// =============================================================================
// TYPES
// =============================================================================

interface CommandMenuProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

// =============================================================================
// COMPONENT
// =============================================================================

export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  const navigate = useNavigate()
  const { logout } = useAuthStore()
  const { setOpen: openSettings } = useSettingsModal()
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState<Plot[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Reset search when closing
  useEffect(() => {
    if (!open) {
      setSearch('')
      setSearchResults([])
      setIsSearching(false)
    }
  }, [open])

  // Debounced plot search
  const searchPlots = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSearchResults([])
      setIsSearching(false)
      return
    }

    setIsSearching(true)
    try {
      const result = await api.getPlots({ search: query, limit: 8 })
      setSearchResults(result.items)
    } catch {
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }, [])

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)

    if (search.length >= 2) {
      debounceRef.current = setTimeout(() => {
        searchPlots(search)
      }, 300)
    } else {
      setSearchResults([])
    }

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [search, searchPlots])

  const runCommand = (command: () => void) => {
    onOpenChange(false)
    command()
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Command Menu"
      className="fixed inset-0 z-50"
      shouldFilter={searchResults.length === 0}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-background/80 backdrop-blur-xs"
        onClick={() => onOpenChange(false)}
      />

      {/* Dialog */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-lg">
        <div className="bg-popover border border-border rounded-xl shadow-2xl overflow-hidden">
          {/* Search Input */}
          <div className="flex items-center gap-3 px-4 border-b border-border">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Search plots, actions..."
              className="flex-1 h-12 bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
            />
            <kbd className="hidden sm:inline-flex h-5 items-center gap-1 rounded border border-border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
              ESC
            </kbd>
          </div>

          {/* Results */}
          <Command.List className="max-h-80 overflow-y-auto p-2">
            <Command.Empty className="py-6 text-center text-sm text-muted-foreground">
              {isSearching ? 'Searching...' : 'No results found.'}
            </Command.Empty>

            {/* Plan Search Results */}
            {searchResults.length > 0 && (
              <Command.Group heading="Plots" className="mb-2">
                {searchResults.map((plot) => (
                  <CommandItem
                    key={plot.id}
                    onSelect={() => runCommand(() => navigate(`/plots/${plot.id}`))}
                  >
                    <FileText className="w-4 h-4" />
                    <span className="truncate">{plot.name}</span>
                  </CommandItem>
                ))}
              </Command.Group>
            )}

            {/* Quick Actions */}
            <Command.Group heading="Quick Actions" className="mb-2">
              <CommandItem
                onSelect={() => runCommand(() => navigate('/'))}
              >
                <Plus className="w-4 h-4" />
                <span>New Plot</span>
              </CommandItem>
            </Command.Group>

            {/* Navigation */}
            <Command.Group heading="Navigation" className="mb-2">
              <CommandItem
                onSelect={() => runCommand(() => navigate('/'))}
              >
                <Home className="w-4 h-4" />
                <span>Home</span>
              </CommandItem>
              <CommandItem
                onSelect={() => runCommand(() => navigate('/shared'))}
              >
                <Users className="w-4 h-4" />
                <span>Shared with me</span>
              </CommandItem>
              <CommandItem
                onSelect={() => runCommand(() => navigate('/plots'))}
              >
                <Library className="w-4 h-4" />
                <span>All Plots</span>
              </CommandItem>
            </Command.Group>

            {/* Account */}
            <Command.Group heading="Account">
              <CommandItem onSelect={() => runCommand(() => openSettings(true))}>
                <Settings className="w-4 h-4" />
                <span>Settings</span>
              </CommandItem>
              <CommandItem
                onSelect={() => runCommand(async () => {
                  await logout()
                  navigate('/')
                })}
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </CommandItem>
            </Command.Group>
          </Command.List>
        </div>
      </div>
    </Command.Dialog>
  )
}

// =============================================================================
// COMMAND ITEM
// =============================================================================

function CommandItem({
  children,
  onSelect,
}: {
  children: React.ReactNode
  onSelect: () => void
}) {
  return (
    <Command.Item
      onSelect={onSelect}
      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm cursor-pointer transition-colors data-[selected=true]:bg-accent"
    >
      {children}
    </Command.Item>
  )
}

// =============================================================================
// CONTEXT FOR GLOBAL ⌘K
// =============================================================================

interface CommandMenuContextValue {
  open: boolean
  setOpen: (open: boolean) => void
}

const CommandMenuContext = createContext<CommandMenuContextValue | null>(null)

export function CommandMenuProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        setOpen((prev) => !prev)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  return (
    <CommandMenuContext.Provider value={{ open, setOpen }}>
      {children}
    </CommandMenuContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- hook must be co-located with provider
export function useCommandMenu() {
  const context = useContext(CommandMenuContext)
  if (!context) {
    throw new Error('useCommandMenu must be used within CommandMenuProvider')
  }
  return context
}
