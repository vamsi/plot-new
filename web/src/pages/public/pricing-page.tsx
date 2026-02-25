// =============================================================================
// PRICING PAGE - Simple pricing tiers
// =============================================================================

import { Link } from 'react-router-dom'
import { Header } from '@/components/header'
import { Button } from '@/components/ui/button'
import { Check } from 'lucide-react'

// =============================================================================
// PRICING DATA
// =============================================================================

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    period: 'forever',
    description: 'For individuals getting started',
    features: [
      '3 plots per account',
      'AI-powered plan generation',
      'Artifact generation (docs, spreadsheets, checklists)',
      'Export to PDF',
      'Community support',
    ],
    cta: 'Get Started',
    href: '/login',
    popular: false,
  },
  {
    name: 'Pro',
    price: '$12',
    period: 'per month',
    description: 'For professionals and small teams',
    features: [
      'Unlimited plots',
      'Advanced AI generation with artifact kit',
      'AI chat on tasks and plots',
      'Priority support',
      'Custom templates',
      'Collaboration and sharing',
      'Export to all formats (PDF, DOCX, XLSX, CSV)',
    ],
    cta: 'Start Free Trial',
    href: '/login',
    popular: true,
  },
  {
    name: 'Team',
    price: '$29',
    period: 'per user/month',
    description: 'For growing teams and organizations',
    features: [
      'Everything in Pro',
      'Team spaces with shared plots',
      'Admin controls and permissions',
      'SSO integration',
      'Proactive AI assistant (deadline reminders, progress reports)',
      'Advanced analytics and insights',
      'Dedicated support',
    ],
    cta: 'Contact Sales',
    href: '/login',
    popular: false,
  },
]

// =============================================================================
// COMPONENT
// =============================================================================

export function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="max-w-5xl mx-auto">
          {/* Header */}
          <div className="text-center mb-12">
            <h1 className="text-3xl font-semibold mb-3">Simple, transparent pricing</h1>
            <p className="text-muted-foreground max-w-lg mx-auto">
              Start for free. Get complete execution plans with AI-generated artifacts, timelines, and everything you need to execute.
            </p>
          </div>

          {/* Pricing Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`relative p-6 rounded-xl border ${
                  plan.popular
                    ? 'border-primary bg-card shadow-lg'
                    : 'border-border bg-card'
                }`}
              >
                {plan.popular && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span className="px-3 py-1 text-xs font-medium bg-primary text-primary-foreground rounded-full">
                      Most Popular
                    </span>
                  </div>
                )}

                <div className="mb-6">
                  <h3 className="text-lg font-semibold mb-1">{plan.name}</h3>
                  <p className="text-sm text-muted-foreground">{plan.description}</p>
                </div>

                <div className="mb-6">
                  <span className="text-4xl font-bold">{plan.price}</span>
                  <span className="text-muted-foreground ml-1">/{plan.period}</span>
                </div>

                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm">
                      <Check className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Button
                  asChild
                  className="w-full"
                  variant={plan.popular ? 'default' : 'outline'}
                >
                  <Link to={plan.href}>{plan.cta}</Link>
                </Button>
              </div>
            ))}
          </div>

          {/* FAQ Link */}
          <div className="text-center mt-12">
            <p className="text-sm text-muted-foreground">
              Have questions?{' '}
              <Link to="/faq" className="text-primary hover:underline">
                Check our FAQ
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
