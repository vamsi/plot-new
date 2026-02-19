// =============================================================================
// SETTINGS MODAL — Notion-style settings with left nav + content pane
// =============================================================================

import { useState, useEffect, createContext, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { Monitor, Sun, Moon, LogOut, User, Plug } from 'lucide-react'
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
import { IntegrationGallery, IntegrationInstanceSettings } from '@/components/integrations'
import { cn } from '@/lib/utils'
import type { IntegrationProvider as IProvider, IntegrationInstance as IInstance } from '@/types'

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

type SettingsSection = 'account' | 'appearance' | 'integrations'

const NAV_ITEMS: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'account', label: 'Account', icon: User },
  { id: 'appearance', label: 'Appearance', icon: Monitor },
  { id: 'integrations', label: 'Integrations', icon: Plug },
]

export function SettingsModal({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [section, setSection] = useState<SettingsSection>('account')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl h-[70vh] p-0 gap-0 flex overflow-hidden"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Settings</DialogTitle>

        {/* Left Nav */}
        <nav className="w-48 bg-muted/30 border-r border-border flex flex-col py-4 px-3 shrink-0">
          <h2 className="text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-2">
            Settings
          </h2>
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                'flex items-center gap-2 px-2 py-1.5 rounded-md text-sm transition-colors w-full text-left',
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
          {section === 'integrations' && <IntegrationsSection />}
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
// INTEGRATIONS SECTION
// =============================================================================

function IntegrationsSection() {
  const [view, setView] = useState<'gallery' | 'settings'>('gallery')
  const [selectedProvider, setSelectedProvider] = useState<IProvider | null>(null)
  const [selectedInstance, setSelectedInstance] = useState<IInstance | null>(null)
  const { instances, fetchInstances, installIntegration, fetchProvider } = useIntegrationStore()

  useEffect(() => {
    fetchInstances({ scope: 'user' })
  }, [fetchInstances])

  const installedProviderIds = new Set(instances.map((i) => i.provider_id))

  const handleSelectProvider = async (provider: IProvider) => {
    // Check if already installed
    const existing = instances.find((i) => i.provider_id === provider.id && !i.plan_id)
    if (existing) {
      const fullProvider = await fetchProvider(provider.slug)
      setSelectedProvider(fullProvider)
      setSelectedInstance(existing)
      setView('settings')
    } else {
      try {
        const fullProvider = await fetchProvider(provider.slug)
        const instance = await installIntegration({ provider_slug: provider.slug })
        setSelectedProvider(fullProvider)
        setSelectedInstance(instance)
        setView('settings')
      } catch {
        // Error handled in store
      }
    }
  }

  if (view === 'settings' && selectedInstance && selectedProvider) {
    return (
      <IntegrationInstanceSettings
        instance={selectedInstance}
        provider={selectedProvider}
        onBack={() => {
          setView('gallery')
          setSelectedInstance(null)
          setSelectedProvider(null)
          fetchInstances({ scope: 'user' })
        }}
        onUninstall={() => {
          setView('gallery')
          setSelectedInstance(null)
          setSelectedProvider(null)
          fetchInstances({ scope: 'user' })
        }}
      />
    )
  }

  return (
    <IntegrationGallery
      onSelectProvider={handleSelectProvider}
      installedProviderIds={installedProviderIds}
    />
  )
}
