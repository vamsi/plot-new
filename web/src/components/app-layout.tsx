// =============================================================================
// APP LAYOUT
// Shared layout component with sidebar and header
// Responsive: desktop shows inline sidebar, mobile uses a slide-out Sheet
// =============================================================================

import { useState, useCallback } from 'react'
import { Header } from '@/components/header'
import { AppSidebar } from '@/components/app-sidebar'
import { MobileHeader } from '@/components/mobile-header'
import { CommandMenu, useCommandMenu } from '@/components/command-menu'
import { SettingsModal, useSettingsModal } from '@/components/settings-modal'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { useMobile } from '@/hooks/use-mobile'

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  const { open: commandOpen, setOpen: setCommandOpen } = useCommandMenu()
  const { open: settingsOpen, setOpen: setSettingsOpen } = useSettingsModal()
  const isMobile = useMobile()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const handleNavigate = useCallback(() => {
    setSidebarOpen(false)
  }, [])

  return (
    <div className="h-dvh bg-background">
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <SettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />

      {isMobile ? (
        /* ── Mobile layout ── */
        <>
          <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
            <SheetContent side="left" showCloseButton={false} className="w-72 p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <AppSidebar onNavigate={handleNavigate} inSheet />
            </SheetContent>
          </Sheet>
          <div className="flex flex-col h-dvh overflow-hidden">
            <MobileHeader onMenuOpen={() => setSidebarOpen(true)} />
            <main className="flex-1 overflow-auto">
              {children}
            </main>
          </div>
        </>
      ) : (
        /* ── Desktop layout ── */
        <div className="flex h-dvh overflow-hidden">
          <AppSidebar />
          <div className="flex-1 flex flex-col min-w-0">
            <Header />
            <main className="flex-1 overflow-auto">
              {children}
            </main>
          </div>
        </div>
      )}
    </div>
  )
}
