// =============================================================================
// PLOT SETTINGS DIALOG — Notion-style two-pane settings for plot + properties
// =============================================================================

import { useState } from 'react'
import { Settings2, SlidersHorizontal } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { GeneralSection } from './general-section'
import { PropertiesSection } from './properties-section'

type SettingsSection = 'general' | 'properties'

const NAV_ITEMS: { id: SettingsSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'properties', label: 'Properties', icon: SlidersHorizontal },
]

interface PlotSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  plotId: string
}

export function PlotSettingsDialog({ open, onOpenChange, plotId }: PlotSettingsDialogProps) {
  const [section, setSection] = useState<SettingsSection>('general')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-3xl h-[70vh] p-0 gap-0 flex flex-col md:flex-row overflow-hidden"
        showCloseButton={false}
      >
        <DialogTitle className="sr-only">Plot Settings</DialogTitle>

        {/* Nav — horizontal tabs on mobile, vertical sidebar on desktop */}
        <nav className="w-full md:w-48 bg-muted/30 border-b md:border-b-0 md:border-r border-border flex md:flex-col py-2 md:py-4 px-3 shrink-0 overflow-x-auto md:overflow-x-visible gap-1 md:gap-0">
          <h2 className="hidden md:block text-xs font-medium text-muted-foreground uppercase tracking-wider px-2 mb-2">
            Plot Settings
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
        <div className="flex-1 overflow-y-auto">
          {section === 'general' && <GeneralSection plotId={plotId} />}
          {section === 'properties' && <PropertiesSection plotId={plotId} />}
        </div>
      </DialogContent>
    </Dialog>
  )
}
