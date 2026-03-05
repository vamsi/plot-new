// =============================================================================
// SETTINGS MODAL — Notion-style settings with left nav + content pane
// =============================================================================

import { useState, useEffect, createContext, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { Monitor, Sun, Moon, LogOut, User, Webhook, Plus, Plug } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { useAuthStore } from '@/stores/auth-store'
import { useThemeStore } from '@/stores/theme-store'
import { useIntegrationStore } from '@/stores/integration-store'
import { useMcpStore } from '@/stores/mcp-store'
import { WebhookSettings, McpServerDetail, AddMcpServerForm } from '@/components/integrations'
import { cn } from '@/lib/utils'
import type { IntegrationInstance, McpServer } from '@/types'

// =============================================================================
// CONTEXT + PROVIDER + HOOK
// =============================================================================

interface SettingsModalContextValue {
  open: boolean
  setOpen: (open: boolean) => void
}

const SettingsModalContext = createContext<SettingsModalContextValue | null>(null)

export function SettingsModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)

  return (
    <SettingsModalContext.Provider value={{ open, setOpen }}>
      {children}
    </SettingsModalContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- hook must be co-located with provider
export function useSettingsModal() {
  const context = useContext(SettingsModalContext)
  if (!context) {
    throw new Error('useSettingsModal must be used within SettingsModalProvider')
  }
  return context
}

// =============================================================================
// SETTINGS MODAL
// =============================================================================

type SettingsSection = 'account' | 'appearance' | 'connections' | 'webhooks'

const NAV_ITEMS: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Monitor },
  { id: 'connections', label: 'Connections', icon: Plug },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
]

export function SettingsModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [section, setSection] = useState<SettingsSection>('account')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl h-[70vh] p-0 gap-0 flex flex-col md:flex-row overflow-hidden"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Settings</DialogTitle>

        {/* Nav — horizontal tabs on mobile, vertical sidebar on desktop */}
        <nav className="w-full md:w-48 bg-muted/30 border-b md:border-b-0 md:border-r border-border flex md:flex-col py-2 md:py-4 px-3 shrink-0 overflow-x-auto md:overflow-x-visible gap-1 md:gap-0">
          <h2 className="hidden md:block text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-2">
            Settings
          </h2>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors whitespace-nowrap md:w-full text-left',
                section === item.id
                  ? 'bg-accent text-foreground font-medium'
                  : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
              )}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </nav>

        {/* Right Content Pane */}
        <div className="flex-1 overflow-y-auto p-6">
          {section === 'account' && <AccountSection onClose={() => onOpenChange(false)} />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'connections' && <ConnectionsSection />}
          {section === 'webhooks' && <WebhooksSection />}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// =============================================================================
// ACCOUNT SECTION
// =============================================================================

function AccountSection({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { user, logout, updateProfile } = useAuthStore()
  const [name, setName] = useState(user?.name || '')
  const [isSaving, setIsSaving] = useState(false)

  const isDirty = name !== (user?.name || '')

  const handleSave = async () => {
    if (!isDirty) return
    setIsSaving(true)
    await updateProfile({ full_name: name })
    setIsSaving(false)
  }

  const handleSignOut = async () => {
    onClose()
    await logout()
    navigate('/')
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">Account</h3>
        <p className="text-sm text-muted-foreground">Manage your account settings</p>
      </div>

      {/* Profile */}
      <div className="flex items-start gap-4">
        <Avatar className="h-16 w-16">
          <AvatarImage src={user?.avatar} alt="" />
          <AvatarFallback className="text-lg">
            {user?.name?.charAt(0).toUpperCase() || 'U'}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 space-y-1">
          <div className="text-sm font-medium">{user?.name}</div>
          <div className="text-sm text-muted-foreground">{user?.email}</div>
        </div>
      </div>

      {/* Editable name */}
      <div className="space-y-2">
        <label htmlFor="settings-name" className="text-sm font-medium">
          Display name
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="settings-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="max-w-xs"
          />
          {isDirty && (
            <Button size="sm" onClick={handleSave} disabled={isSaving}>
              {isSaving ? 'Saving...' : 'Save'}
            </Button>
          )}
        </div>
      </div>

      <Separator />

      {/* Sign out */}
      <Button variant="destructive" size="sm" onClick={handleSignOut}>
        <LogOut className="w-4 h-4 mr-2" />
        Sign out
      </Button>
    </div>
  )
}

// =============================================================================
// APPEARANCE SECTION
// =============================================================================

function AppearanceSection() {
  const { theme, setTheme } = useThemeStore()

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold">Appearance</h3>
        <p className="text-sm text-muted-foreground">Customize the look and feel</p>
      </div>

      {/* Theme */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">Theme</div>
          <div className="text-xs text-muted-foreground">Select your preferred theme</div>
        </div>
        <div className="flex bg-secondary rounded-md p-0.5">
          {([
            { value: 'system' as const, label: 'System', icon: Monitor },
            { value: 'light' as const, label: 'Light', icon: Sun },
            { value: 'dark' as const, label: 'Dark', icon: Moon },
          ]).map((opt) => (
            <button
              key={opt.value}
              onClick={() => setTheme(opt.value)}
              className={cn(
                'flex items-center gap-1.5 px-3 py-1.5 rounded text-xs transition-all',
                theme === opt.value
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              <opt.icon className="h-3.5 w-3.5" />
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Language */}
      <div className="flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">Language</div>
          <div className="text-xs text-muted-foreground">Choose your display language</div>
        </div>
        <span className="text-sm text-muted-foreground">English</span>
      </div>
    </div>
  )
}

// =============================================================================
// CONNECTIONS SECTION (MCP Servers)
// =============================================================================

function ConnectionsSection() {
  const [view, setView] = useState<'list' | 'add' | 'detail'>('list')
  const [selectedServer, setSelectedServer] = useState<McpServer | null>(null)
  const { servers, serversLoading, fetchServers } = useMcpStore()

  useEffect(() => {
    fetchServers()
  }, [fetchServers])

  const goBack = () => {
    setView('list')
    setSelectedServer(null)
    fetchServers()
  }

  if (view === 'add') {
    return (
      <AddMcpServerForm
        onBack={goBack}
        onAdded={(server) => {
          setSelectedServer(server)
          setView('detail')
        }}
      />
    )
  }

  if (view === 'detail' && selectedServer) {
    return (
      <McpServerDetail
        server={selectedServer}
        onBack={goBack}
        onDelete={goBack}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Connections</h3>
          <p className="text-sm text-muted-foreground">
            Connect MCP servers to give AI agents access to external tools
          </p>
        </div>
        <Button size="sm" onClick={() => setView('add')}>
          <Plus className="w-4 h-4 mr-1.5" />
          Add server
        </Button>
      </div>

      {serversLoading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading...</div>
      ) : servers.length === 0 ? (
        <div className="py-8 text-center">
          <div className="text-sm text-muted-foreground">No MCP servers connected</div>
          <p className="text-xs text-muted-foreground mt-1">
            Add an MCP server to let AI agents pull data from external services
          </p>
        </div>
      ) : (
        <div className="space-y-1">
          {servers.map((server) => (
            <button
              key={server.id}
              onClick={() => {
                setSelectedServer(server)
                setView('detail')
              }}
              className="flex items-center gap-3 w-full px-3 py-2.5 rounded-md border border-border hover:bg-accent/50 transition-colors text-left"
            >
              <span
                className={cn(
                  'w-2 h-2 rounded-full shrink-0',
                  server.is_active && !server.last_error
                    ? 'bg-green-500'
                    : server.last_error
                      ? 'bg-destructive'
                      : 'bg-muted-foreground/40'
                )}
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">
                  {server.name || server.server_url}
                </div>
                <div className="text-xs text-muted-foreground truncate">
                  {server.server_url}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {server.tools.length > 0 && (
                  <span className="text-xs bg-muted px-1.5 py-0.5 rounded">
                    {server.tools.length} tools
                  </span>
                )}
                <span className="text-xs text-muted-foreground">
                  {server.is_active ? 'Active' : 'Paused'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// =============================================================================
// WEBHOOKS SECTION
// =============================================================================

function WebhooksSection() {
  const [selectedInstance, setSelectedInstance] = useState<IntegrationInstance | null>(null)
  const { instances, instancesLoading, fetchInstances, installIntegration } = useIntegrationStore()

  useEffect(() => {
    fetchInstances({ scope: 'user' })
  }, [fetchInstances])

  const handleAdd = async () => {
    try {
      const instance = await installIntegration({ provider_slug: 'webhook', name: 'New Webhook' })
      setSelectedInstance(instance)
    } catch {
      // Error handled in store
    }
  }

  const goBack = () => {
    setSelectedInstance(null)
    fetchInstances({ scope: 'user' })
  }

  if (selectedInstance) {
    return (
      <WebhookSettings
        instance={selectedInstance}
        onBack={goBack}
        onDelete={goBack}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Webhooks</h3>
          <p className="text-sm text-muted-foreground">Send events to external services</p>
        </div>
        <Button size="sm" onClick={handleAdd}>
          <Plus className="w-4 h-4 mr-1.5" />
          Add webhook
        </Button>
      </div>

      {instancesLoading ? (
        <div className="py-8 text-center text-sm text-muted-foreground">Loading...</div>
      ) : instances.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">No webhooks yet</div>
      ) : (
        <div className="space-y-1">
          {instances.map((inst) => (
            <button
              key={inst.id}
              onClick={() => setSelectedInstance(inst)}
              className="flex items-center gap-3 w-full px-3 py-2.5 rounded-md border border-border hover:bg-accent/50 transition-colors text-left"
            >
              <span
                className={cn(
                  'w-2 h-2 rounded-full shrink-0',
                  inst.is_active ? 'bg-green-500' : 'bg-muted-foreground/40'
                )}
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">
                  {inst.name || (inst.config?.webhook_url as string) || 'Untitled webhook'}
                </div>
                {inst.name && !!inst.config?.webhook_url && (
                  <div className="text-xs text-muted-foreground truncate">
                    {String(inst.config.webhook_url)}
                  </div>
                )}
              </div>
              <span className="text-xs text-muted-foreground shrink-0">
                {inst.is_active ? 'Active' : 'Paused'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
