// =============================================================================
// PRICING PAGE - Marketing copy aligned with the actual credit model
// =============================================================================

import { Link } from 'react-router-dom'
import { ArrowRight, Check, Coins, Layers3, Sparkles, Users } from 'lucide-react'
import { Header } from '@/components/header'
import { Button } from '@/components/ui/button'

const PACKS = [
  {
    name: 'Free Starter',
    price: '$0',
    unit: 'to start',
    description: 'Best for deploying agents on a real mission before you buy more capacity.',
    highlight: '5,000 credits included on signup',
    features: [
      'Deploy agents on your first mission and see what they produce',
      'Refine scope with agent chat and guided prompts',
      'Share missions and explore community templates',
    ],
    cta: 'Start Free',
    href: '/signup',
    featured: false,
  },
  {
    name: 'Pro Pack',
    price: '$20',
    unit: 'one-time',
    description: 'Best for running multiple missions across launches, builds, and campaigns.',
    highlight: '25,000 credits',
    features: [
      'Agent execution, refinements, and task-level chat',
      'Artifact generation for briefs, docs, checklists, and emails',
      'Progress reporting and automated status updates',
    ],
    cta: 'Start With Free Credits',
    href: '/signup',
    featured: true,
  },
  {
    name: 'Scale Pack',
    price: '$50',
    unit: 'one-time',
    description: 'Best for agencies, heavier teams, or running agents across multiple missions.',
    highlight: '100,000 credits',
    features: [
      'Best effective price for high-volume agent execution',
      'Deploy agents across launches, client work, and parallel missions',
      'Credits never expire, so you can buy ahead of demand',
    ],
    cta: 'Buy When Ready',
    href: '/signup',
    featured: false,
  },
] as const

const HOW_IT_WORKS = [
  {
    title: 'Deploy agents for free',
    body: 'Every new account gets 5,000 credits. Deploy agents on a real mission and see what they produce before you spend a dollar.',
    icon: Sparkles,
  },
  {
    title: 'Buy capacity when agents prove value',
    body: 'Credits power agent execution — generation, artifacts, tools, and reporting. Editing your missions stays available.',
    icon: Coins,
  },
  {
    title: 'Scale execution with your team',
    body: 'Use shared missions and collaboration today. If you need higher-volume agent capacity or team onboarding, talk to us.',
    icon: Users,
  },
] as const

export function PricingPage() {
  return (
    <div className="min-h-dvh flex flex-col bg-background">
      <Header />

      <main className="flex-1 px-6 py-16">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto max-w-2xl text-center">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
              <Layers3 className="h-3.5 w-3.5" />
              Pricing for teams that deploy agents
            </div>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-foreground">
              Start free. Buy agent capacity when they prove they can ship for you.
            </h1>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              Deploy agents on a real mission with 5,000 free credits. When you need more
              execution, artifacts, and tools, buy another pack. No subscription, seats, or contracts.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {PACKS.map((pack) => (
              <div
                key={pack.name}
                className={`relative rounded-3xl border p-6 ${
                  pack.featured
                    ? 'border-primary bg-card shadow-lg'
                    : 'border-border bg-card'
                }`}
              >
                {pack.featured && (
                  <div className="absolute -top-3 left-6 inline-flex items-center rounded-full bg-primary px-3 py-1 text-[11px] font-medium text-primary-foreground">
                    Best starting pack
                  </div>
                )}

                <div className="mb-6">
                  <div className="text-lg font-semibold text-foreground">{pack.name}</div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{pack.description}</p>
                </div>

                <div className="mb-6">
                  <div className="text-4xl font-bold text-foreground">{pack.price}</div>
                  <div className="mt-1 text-sm text-muted-foreground">{pack.unit}</div>
                  <div className="mt-3 inline-flex rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                    {pack.highlight}
                  </div>
                </div>

                <ul className="mb-8 space-y-3">
                  {pack.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm text-foreground">
                      <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Button asChild className="w-full" variant={pack.featured ? 'default' : 'outline'}>
                  <Link to={pack.href}>
                    {pack.cta}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            ))}
          </div>

          <section className="mt-14 rounded-3xl border border-border bg-card p-6">
            <div className="max-w-2xl">
              <h2 className="text-xl font-semibold text-foreground">How billing works</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Plot earns trust before asking for money. The free allocation lets agents prove they
                can ship for you, and packs let you scale execution without seats or subscriptions.
              </p>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {HOW_IT_WORKS.map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.title} className="rounded-2xl border border-border bg-background p-5">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                      <Icon className="h-4 w-4 text-foreground" />
                    </div>
                    <h3 className="text-base font-medium text-foreground">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
                  </div>
                )
              })}
            </div>
          </section>

          <div className="mt-10 text-center">
            <p className="text-sm text-muted-foreground">
              Need help buying for a team or a client workflow?{' '}
              <a className="text-primary hover:underline" href="mailto:feedback@plane.so?subject=Plot%20team%20pricing">
                Talk to us
              </a>
              .
            </p>
          </div>
        </div>
      </main>
    </div>
  )
}
