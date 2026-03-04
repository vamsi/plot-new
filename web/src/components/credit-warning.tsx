import { useNavigate } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/auth-store'
import { formatCredits } from '@/lib/utils'

/** Threshold below which the inline warning banner appears */
const INLINE_WARNING_THRESHOLD = 500

/**
 * Inline credit warning banner.
 * Shows when credits are low or depleted.
 * Used in agent-sidecar, artifact generation flows, and generating page.
 */
export function CreditWarning() {
  const credits = useAuthStore((s) => s.credits)
  const navigate = useNavigate()

  if (credits > INLINE_WARNING_THRESHOLD) return null

  const depleted = credits <= 0

  return (
    <div className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs ${
      depleted
        ? 'bg-destructive/10 text-destructive border border-destructive/20'
        : 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800'
    }`}>
      <AlertTriangle size={14} className="shrink-0" />
      <span className="flex-1">
        {depleted
          ? 'Out of credits. Purchase more to continue using AI features.'
          : `Low credits: ${formatCredits(credits)} remaining.`}
      </span>
      <Button
        variant="outline"
        size="sm"
        className="h-6 text-[10px] px-2"
        onClick={() => navigate('/billing')}
      >
        Buy Credits
      </Button>
    </div>
  )
}
