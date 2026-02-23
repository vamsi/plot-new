import { useState } from 'react'
import { ArrowLeft, Trash2, Send, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { IntegrationActivityLog } from './integration-activity-log'
import { useIntegrationStore } from '@/stores/integration-store'
import { cn } from '@/lib/utils'
import type { IntegrationInstance } from '@/types'
import { toast } from 'sonner'

interface WebhookSettingsProps {
  instance: IntegrationInstance
  onBack: () => void
  onDelete: () => void
}

const WEBHOOK_EVENTS = [
  { value: 'task.created', label: 'Task Created' },
  { value: 'task.updated', label: 'Task Updated' },
  { value: 'task.status_changed', label: 'Status Changed' },
  { value: 'task.deleted', label: 'Task Deleted' },
  { value: 'plot.updated', label: 'Plot Updated' },
]

export function WebhookSettings({ instance, onBack, onDelete }: WebhookSettingsProps) {
  const { updateInstance, uninstallIntegration, testIntegration } = useIntegrationStore()

  const [name, setName] = useState(instance.name || '')
  const [webhookUrl, setWebhookUrl] = useState((instance.config?.webhook_url as string) || '')
  const [webhookSecret, setWebhookSecret] = useState((instance.config?.webhook_secret as string) || '')
  const [events, setEvents] = useState<string[]>((instance.config?.events as string[]) || [])
  const [isSaving, setIsSaving] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [showActivity, setShowActivity] = useState(false)

  const toggleEvent = (event: string) => {
    setEvents((prev) =>
      prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]
    )
  }

  const handleSave = async () => {
    if (!webhookUrl.trim()) {
      toast.error('Webhook URL is required')
      return
    }
    setIsSaving(true)
    try {
      await updateInstance(instance.id, {
        name: name || undefined,
        config: { webhook_url: webhookUrl, webhook_secret: webhookSecret || undefined, events },
      })
      toast.success('Webhook saved')
    } catch {
      toast.error('Failed to save webhook')
    }
    setIsSaving(false)
  }

  const handleToggleActive = async () => {
    try {
      await updateInstance(instance.id, { is_active: !instance.is_active })
      toast.success(instance.is_active ? 'Webhook paused' : 'Webhook activated')
    } catch {
      toast.error('Failed to update webhook')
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

  const handleDelete = async () => {
    try {
      await uninstallIntegration(instance.id)
      toast.success('Webhook deleted')
      onDelete()
    } catch {
      toast.error('Failed to delete webhook')
    }
  }

  return (
    <div className="space-y-5">
      {/* Header: back + editable name + active toggle */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="shrink-0" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Webhook name"
          className="text-base font-semibold border-none shadow-none px-1 h-auto focus-visible:ring-0"
        />
        <div className="flex items-center gap-2 shrink-0">
          <Switch checked={instance.is_active} onCheckedChange={handleToggleActive} />
          <span className="text-sm text-muted-foreground">
            {instance.is_active ? 'Active' : 'Paused'}
          </span>
        </div>
      </div>

      {/* Error banner */}
      {instance.last_error && (
        <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3">
          <div className="text-sm font-medium text-destructive">Last Error</div>
          <div className="text-xs text-destructive/80 mt-1">{instance.last_error}</div>
        </div>
      )}

      <Separator />

      {/* Webhook URL */}
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Webhook URL <span className="text-destructive">*</span>
        </label>
        <Input
          value={webhookUrl}
          onChange={(e) => setWebhookUrl(e.target.value)}
          placeholder="https://hooks.example.com/..."
        />
      </div>

      {/* Secret */}
      <div className="space-y-2">
        <label className="text-sm font-medium">Secret</label>
        <Input
          value={webhookSecret}
          onChange={(e) => setWebhookSecret(e.target.value)}
          placeholder="Optional HMAC secret"
        />
        <p className="text-xs text-muted-foreground">
          Used for HMAC signature verification (X-Webhook-Signature header)
        </p>
      </div>

      <Separator />

      {/* Events */}
      <div className="space-y-3">
        <label className="text-sm font-medium">Events</label>
        <div className="space-y-1.5">
          {WEBHOOK_EVENTS.map((evt) => {
            const checked = events.includes(evt.value)
            return (
              <button
                key={evt.value}
                type="button"
                onClick={() => toggleEvent(evt.value)}
                className="flex items-center gap-2.5 w-full text-left px-1 py-1 rounded hover:bg-accent/50 transition-colors"
              >
                <div className={cn(
                  'w-4 h-4 rounded border flex items-center justify-center shrink-0',
                  checked ? 'bg-primary border-primary' : 'border-muted-foreground/40'
                )}>
                  {checked && <Check className="w-3 h-3 text-primary-foreground" />}
                </div>
                <span className="text-sm">{evt.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <Separator />

      {/* Save + Test */}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save'}
        </Button>
        <Button size="sm" variant="outline" onClick={handleTest} disabled={isTesting}>
          <Send className="w-3.5 h-3.5 mr-1.5" />
          {isTesting ? 'Sending...' : 'Send test'}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setShowActivity(!showActivity)}
        >
          {showActivity ? 'Hide activity' : 'Activity log'}
        </Button>
      </div>

      {showActivity && <IntegrationActivityLog instanceId={instance.id} />}

      <Separator />

      {/* Delete */}
      <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={handleDelete}>
        <Trash2 className="w-3.5 h-3.5 mr-1.5" />
        Delete webhook
      </Button>
    </div>
  )
}
