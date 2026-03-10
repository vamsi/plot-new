import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { useAutomationStore } from '@/stores/automation-store'
import { ArrowLeft } from 'lucide-react'
import type { AutomationTemplate } from '@/types'

interface CreateAutomationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
}

export function CreateAutomationDialog({ open, onOpenChange, plotId }: CreateAutomationDialogProps) {
  const { templates, fetchTemplates, createAutomation } = useAutomationStore()
  const [selectedTemplate, setSelectedTemplate] = useState<AutomationTemplate | null>(null)
  const [name, setName] = useState('')
  const [prompt, setPrompt] = useState('')
  const [triggerType, setTriggerType] = useState('manual')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    if (open && templates.length === 0) {
      fetchTemplates()
    }
  }, [open, templates.length, fetchTemplates])

  const handleSelectTemplate = (template: AutomationTemplate) => {
    setSelectedTemplate(template)
    setName(template.name)
    setPrompt(template.prompt)
    setTriggerType(template.trigger_type)
  }

  const handleCreate = async () => {
    setCreating(true)
    try {
      await createAutomation(plotId, {
        template_key: selectedTemplate?.key || 'custom',
        name: name || undefined,
        prompt: prompt || undefined,
        trigger_type: triggerType || undefined,
        trigger_config: selectedTemplate?.trigger_config || undefined,
      })
      onOpenChange(false)
      // Reset state
      setSelectedTemplate(null)
      setName('')
      setPrompt('')
      setTriggerType('manual')
    } finally {
      setCreating(false)
    }
  }

  const handleBack = () => {
    setSelectedTemplate(null)
    setName('')
    setPrompt('')
    setTriggerType('manual')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {selectedTemplate && (
              <button onClick={handleBack} className="p-1 hover:bg-accent rounded">
                <ArrowLeft className="size-4" />
              </button>
            )}
            {selectedTemplate ? 'Configure automation' : 'Add automation'}
          </DialogTitle>
        </DialogHeader>

        {!selectedTemplate ? (
          // Template gallery
          <div className="grid grid-cols-2 gap-3 mt-2">
            {templates.map((t) => (
              <button
                key={t.key}
                onClick={() => handleSelectTemplate(t)}
                className={cn(
                  'flex flex-col items-start gap-1.5 p-3 rounded-lg border border-border',
                  'hover:border-primary/50 hover:bg-accent/50 transition-colors text-left',
                )}
              >
                <span className="text-2xl">{t.icon}</span>
                <span className="text-sm font-medium text-foreground">{t.name}</span>
                <span className="text-xs text-muted-foreground line-clamp-2">{t.description}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground mt-1">
                  {t.trigger_type === 'schedule' ? 'Scheduled' : t.trigger_type === 'event' ? 'Event' : 'Manual'}
                </span>
              </button>
            ))}
          </div>
        ) : (
          // Configuration form
          <div className="space-y-4 mt-2">
            <div>
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Automation name"
              />
            </div>

            <div>
              <Label htmlFor="prompt">What should this automation do?</Label>
              <Textarea
                id="prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Describe what this automation should do..."
                rows={4}
              />
            </div>

            <div>
              <Label>Trigger</Label>
              <div className="flex gap-2 mt-1">
                {(['manual', 'schedule', 'event'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTriggerType(t)}
                    className={cn(
                      'px-3 py-1.5 rounded-md text-xs font-medium transition-colors',
                      triggerType === t
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {t === 'manual' ? 'Manual' : t === 'schedule' ? 'Scheduled' : 'Event'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || !prompt.trim()}>
                {creating ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
