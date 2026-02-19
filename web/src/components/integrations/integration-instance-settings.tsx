import { useState } from 'react'
import { ArrowLeft, Trash2, TestTube, Key, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { ConfigFormRenderer } from './config-form-renderer'
import { IntegrationActivityLog } from './integration-activity-log'
import { useIntegrationStore } from '@/stores/integration-store'
import type { IntegrationProvider, IntegrationInstance, ConfigField } from '@/types'
import { toast } from 'sonner'

interface IntegrationInstanceSettingsProps {
  instance: IntegrationInstance
  provider: IntegrationProvider
  onBack: () => void
  onUninstall: () => void
}

export function IntegrationInstanceSettings({
  instance,
  provider,
  onBack,
  onUninstall,
}: IntegrationInstanceSettingsProps) {
  const { updateInstance, uninstallIntegration, storeApiKey, initiateOAuth, testIntegration } =
    useIntegrationStore()

  const [config, setConfig] = useState<Record<string, unknown>>(instance.config || {})
  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [apiKeyInput, setApiKeyInput] = useState('')
  const [showActivity, setShowActivity] = useState(false)

  const manifest = provider.manifest
  const configSchema: ConfigField[] = manifest?.config_schema || []
  const authType = manifest?.auth?.type || 'none'

  const handleSaveConfig = async () => {
    setIsSaving(true)
    try {
      await updateInstance(instance.id, { config })
      toast.success('Configuration saved')
    } catch {
      toast.error('Failed to save configuration')
    }
    setIsSaving(false)
  }

  const handleToggleActive = async () => {
    try {
      await updateInstance(instance.id, { is_active: !instance.is_active })
      toast.success(instance.is_active ? 'Integration paused' : 'Integration activated')
    } catch {
      toast.error('Failed to update integration')
    }
  }

  const handleTest = async () => {
    setIsTesting(true)
    try {
      await testIntegration(instance.id)
      toast.success('Test event sent')
      setShowActivity(true)
    } catch {
      toast.error('Test failed')
    }
    setIsTesting(false)
  }

  const handleOAuth = async () => {
    try {
      const url = await initiateOAuth(instance.id)
      window.open(url, 'oauth-popup', 'width=600,height=700')
    } catch {
      toast.error('Failed to start OAuth flow')
    }
  }

  const handleStoreApiKey = async () => {
    if (!apiKeyInput.trim()) return
    try {
      await storeApiKey(instance.id, apiKeyInput.trim())
      setApiKeyInput('')
      toast.success('API key stored')
    } catch {
      toast.error('Failed to store API key')
    }
  }

  const handleUninstall = async () => {
    try {
      await uninstallIntegration(instance.id)
      toast.success('Integration removed')
      onUninstall()
    } catch {
      toast.error('Failed to remove integration')
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="flex-1">
          <h3 className="text-lg font-semibold">{provider.name}</h3>
          <p className="text-sm text-muted-foreground">{provider.description}</p>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={instance.is_active} onCheckedChange={handleToggleActive} />
          <span className="text-sm text-muted-foreground">
            {instance.is_active ? 'Active' : 'Paused'}
          </span>
        </div>
      </div>

      {/* Status */}
      {instance.last_error && (
        <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3">
          <div className="text-sm font-medium text-destructive">Last Error</div>
          <div className="text-xs text-destructive/80 mt-1">{instance.last_error}</div>
        </div>
      )}

      <Separator />

      {/* Auth Section */}
      {authType === 'oauth2' && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Authentication</h4>
          <div className="flex items-center gap-3">
            {instance.has_credential ? (
              <Badge variant="secondary" className="text-xs">Connected</Badge>
            ) : (
              <Badge variant="outline" className="text-xs">Not connected</Badge>
            )}
            <Button size="sm" variant="outline" onClick={handleOAuth}>
              <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
              {instance.has_credential ? 'Reconnect' : 'Connect'}
            </Button>
          </div>
        </div>
      )}

      {authType === 'api_key' && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">API Key</h4>
          <div className="flex items-center gap-2">
            <Input
              type="password"
              placeholder="Enter API key..."
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              className="flex-1"
            />
            <Button size="sm" onClick={handleStoreApiKey} disabled={!apiKeyInput.trim()}>
              <Key className="w-3.5 h-3.5 mr-1.5" />
              Store
            </Button>
          </div>
          {instance.has_credential && (
            <Badge variant="secondary" className="text-xs">Key stored</Badge>
          )}
        </div>
      )}

      {authType !== 'none' && <Separator />}

      {/* Config Form */}
      {configSchema.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium">Configuration</h4>
          <ConfigFormRenderer
            schema={configSchema}
            values={config}
            onChange={(key, value) => setConfig((prev) => ({ ...prev, [key]: value }))}
          />
          <Button size="sm" onClick={handleSaveConfig} disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Save Configuration'}
          </Button>
        </div>
      )}

      <Separator />

      {/* Triggers */}
      {manifest?.triggers && manifest.triggers.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">Triggers</h4>
          <div className="flex flex-wrap gap-1.5">
            {manifest.triggers.map((t) => (
              <Badge key={t.event} variant="outline" className="text-xs">
                {t.label || t.event}
              </Badge>
            ))}
          </div>
        </div>
      )}

      <Separator />

      {/* Test + Activity */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleTest} disabled={isTesting}>
            <TestTube className="w-3.5 h-3.5 mr-1.5" />
            {isTesting ? 'Sending...' : 'Send Test Event'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowActivity(!showActivity)}
          >
            {showActivity ? 'Hide Activity' : 'Show Activity Log'}
          </Button>
        </div>

        {showActivity && <IntegrationActivityLog instanceId={instance.id} />}
      </div>

      <Separator />

      {/* Danger zone */}
      <div className="space-y-2">
        <h4 className="text-sm font-medium text-destructive">Danger Zone</h4>
        <Button size="sm" variant="destructive" onClick={handleUninstall}>
          <Trash2 className="w-3.5 h-3.5 mr-1.5" />
          Remove Integration
        </Button>
      </div>
    </div>
  )
}
