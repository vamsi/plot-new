// =============================================================================
// APP LAYOUT
// Shared layout component with header and sidebar
// =============================================================================

import { Header } from '@/components/header'
import { AppSidebar } from '@/components/app-sidebar'
import { CommandMenu, useCommandMenu } from '@/components/command-menu'

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  const { open: commandOpen, setOpen: setCommandOpen } = useCommandMenu()

  return (
    <div className="min-h-screen bg-background">
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <Header />
      <div className="flex h-[calc(100vh-56px)] overflow-hidden">
        <AppSidebar />
        <main className="flex-1 min-w-0 overflow-auto">
          {children}
        </main>
      </div>
    </div>
  )
}
