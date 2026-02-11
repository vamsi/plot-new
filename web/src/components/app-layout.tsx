// =============================================================================
// APP LAYOUT
// Shared layout component with sidebar and header
// =============================================================================

import { Header } from '@/components/header'
import { AppSidebar } from '@/components/app-sidebar'
import { CommandMenu, useCommandMenu } from '@/components/command-menu'
import { SettingsModal, useSettingsModal } from '@/components/settings-modal'

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  const { open: commandOpen, setOpen: setCommandOpen } = useCommandMenu()
  const { open: settingsOpen, setOpen: setSettingsOpen } = useSettingsModal()

  return (
    <div className="h-screen bg-background">
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
      <div className="flex h-screen overflow-hidden">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <Header />
          <main className="flex-1 overflow-auto">
            {children}
          </main>
        </div>
      </div>
    </div>
  )
}
