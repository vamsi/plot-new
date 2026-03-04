import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Coins, Check } from 'lucide-react'
import { toast } from 'sonner'
import { AppLayout } from '@/components/app-layout'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatCredits } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import type { CreditPack } from '@/types'

export function BillingPage() {
  const navigate = useNavigate()
  const credits = useAuthStore((s) => s.credits)
  const planTier = useAuthStore((s) => s.planTier)
  const refreshCredits = useAuthStore((s) => s.refreshCredits)

  const [plans, setPlans] = useState<CreditPack[]>([])
  const [loading, setLoading] = useState(true)
  const [purchasing, setPurchasing] = useState<string | null>(null)

  useEffect(() => {
    api.getBillingPlans()
      .then((data) => setPlans(data.plans))
      .catch(() => toast.error('Failed to load plans'))
      .finally(() => setLoading(false))
  }, [])

  // Refresh credits on mount (in case user just completed a purchase)
  useEffect(() => {
    refreshCredits()
  }, [refreshCredits])

  const handlePurchase = async (packId: string) => {
    setPurchasing(packId)
    try {
      const { url } = await api.createCheckoutSession({
        packId,
        successUrl: `${window.location.origin}/billing?success=true`,
        cancelUrl: `${window.location.origin}/billing?cancelled=true`,
      })
      window.location.href = url
    } catch {
      toast.error('Failed to start checkout. Please try again.')
      setPurchasing(null)
    }
  }

  // Check for success/cancelled query params
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('success') === 'true') {
      // Webhook may not have processed yet — poll briefly for the updated balance.
      toast.success('Payment received! Credits are being added to your account.')
      window.history.replaceState({}, '', '/billing')
      const before = useAuthStore.getState().credits
      const poll = async () => {
        for (let i = 0; i < 5; i++) {
          await new Promise(r => setTimeout(r, 2000))
          await refreshCredits()
          if (useAuthStore.getState().credits > before) break
        }
      }
      poll()
    } else if (params.get('cancelled') === 'true') {
      toast('Purchase cancelled.')
      window.history.replaceState({}, '', '/billing')
    }
  }, [refreshCredits])

  return (
    <AppLayout>
      <div className="p-6 min-w-0 max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-8">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => navigate(-1)}
          >
            <ArrowLeft size={16} />
          </Button>
          <div>
            <h1 className="text-2xl font-semibold">Buy Credits</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              Purchase credits to power your AI features
            </p>
          </div>
        </div>

        {/* Current Balance */}
        <div className="border border-border rounded-lg p-5 mb-8 bg-background flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-md bg-muted">
              <Coins size={18} className="text-muted-foreground" />
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Current Balance</div>
              <div className="text-2xl font-semibold">{formatCredits(credits)} credits</div>
            </div>
          </div>
          <div className="text-xs text-muted-foreground px-2 py-1 rounded bg-muted">
            {planTier.charAt(0).toUpperCase() + planTier.slice(1)} plan
          </div>
        </div>

        {/* Plans */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((pack) => {
              const priceDisplay = `$${(pack.price_cents / 100).toFixed(2)}`
              const perThousand = `$${(pack.price_cents / pack.credits * 1000 / 100).toFixed(2)}`
              const isPopular = pack.id === 'pro'

              return (
                <div
                  key={pack.id}
                  className={`border rounded-lg p-5 bg-background flex flex-col ${
                    isPopular
                      ? 'border-primary ring-1 ring-primary'
                      : 'border-border'
                  }`}
                >
                  {isPopular && (
                    <div className="text-[10px] font-medium text-primary mb-3 uppercase tracking-wider">
                      Most Popular
                    </div>
                  )}
                  <div className="text-lg font-semibold mb-1">{pack.label}</div>
                  <div className="text-3xl font-bold mb-1">{priceDisplay}</div>
                  <div className="text-xs text-muted-foreground mb-4">
                    {perThousand} per 1,000 credits
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1.5 mb-5 flex-1">
                    <li className="flex items-center gap-1.5">
                      <Check size={12} className="text-green-500" />
                      {pack.credits.toLocaleString()} credits
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check size={12} className="text-green-500" />
                      Never expires
                    </li>
                    <li className="flex items-center gap-1.5">
                      <Check size={12} className="text-green-500" />
                      All AI features included
                    </li>
                  </ul>
                  <Button
                    className="w-full"
                    variant={isPopular ? 'default' : 'outline'}
                    disabled={purchasing !== null}
                    onClick={() => handlePurchase(pack.id)}
                  >
                    {purchasing === pack.id ? 'Redirecting...' : `Buy ${pack.label}`}
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </AppLayout>
  )
}
