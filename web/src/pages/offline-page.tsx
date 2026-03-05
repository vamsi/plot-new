// =============================================================================
// OFFLINE PAGE — Shown when network is unavailable and no cached data
// =============================================================================

import { Logo } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { WifiOff } from 'lucide-react'

export function OfflinePage() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6 safe-y">
      <div className="text-center max-w-sm">
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
            <WifiOff className="w-8 h-8 text-muted-foreground" />
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 mb-4">
          <Logo size={20} />
          <span className="text-lg font-semibold text-foreground">Plot</span>
        </div>
        <h1 className="text-xl font-semibold text-foreground mb-2">You're offline</h1>
        <p className="text-muted-foreground mb-6">
          Check your internet connection and try again.
        </p>
        <Button onClick={() => window.location.reload()}>
          Try again
        </Button>
      </div>
    </div>
  )
}
