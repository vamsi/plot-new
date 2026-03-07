// =============================================================================
// WELCOME PAGE - Focused landing for unauthenticated users
// =============================================================================

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Files, MessageSquareText, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Logo, SparkIcon } from '@/components/icons'
import { Header } from '@/components/header'
import { STARTER_PLAYBOOKS } from '@/data/starter-playbooks'
import { cn } from '@/lib/utils'

const VALUE_PROPS = [
  {
    title: 'Move from idea to operating plan',
    body: 'Plot turns a launch, build, or campaign into scoped tasks, milestones, dependencies, and owners.',
    icon: CheckCircle2,
  },
  {
    title: 'Generate the working assets too',
    body: 'Briefs, checklists, stakeholder updates, and supporting docs live inside the same plan.',
    icon: Files,
  },
  {
    title: 'Keep everyone aligned as work changes',
    body: 'Use AI to re-scope, draft updates, and keep product, growth, and delivery teams in sync.',
    icon: MessageSquareText,
  },
] as const

const OUTPUT_STRIP = [
  'Launch checklist',
  'Asset briefs',
  'Timeline with milestones',
  'Stakeholder update draft',
] as const

export function WelcomePage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [value, setValue] = useState('')
  const [isFocused, setIsFocused] = useState(false)
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string>(STARTER_PLAYBOOKS[0].id)

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), 50)
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 400)
    return () => {
      clearTimeout(timer)
      clearTimeout(focusTimer)
    }
  }, [])

  const handleSubmit = () => {
    if (value.trim() && !isSubmitting) {
      setIsSubmitting(true)
      navigate('/generating', {
        state: { prompt: value, isPreview: true },
      })
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && value.trim()) {
      e.preventDefault()
      handleSubmit()
    }
  }

  return (
    <div className="min-h-dvh bg-background">
      <Header />

      <main className="px-6 py-10 md:py-14">
        <div
          className={cn(
            'mx-auto max-w-6xl transition-all duration-500 ease-out',
            isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4',
          )}
        >
          <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
            <section className="space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">
                <Logo size={14} />
                Plot for launches, builds, and campaigns
              </div>

              <div className="space-y-4">
                <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
                  Plan the launch. Draft the assets. Keep every team aligned.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
                  Plot is strongest when a product, growth, or delivery team needs to go from
                  &nbsp;idea to execution fast. Describe the work once and get the task plan,
                  supporting docs, and communication layer needed to run it.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                {OUTPUT_STRIP.map((item) => (
                  <span key={item} className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground">
                    {item}
                  </span>
                ))}
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Sparkles className="h-4 w-4 text-primary" />
                  Start from a proven motion
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {STARTER_PLAYBOOKS.map((playbook) => {
                    const Icon = playbook.icon
                    const isActive = selectedPlaybookId === playbook.id

                    return (
                      <button
                        key={playbook.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlaybookId(playbook.id)
                          setValue(playbook.prompt)
                          inputRef.current?.focus()
                        }}
                        className={cn(
                          'rounded-2xl border p-4 text-left transition-all',
                          'bg-gradient-to-br',
                          playbook.accent,
                          isActive
                            ? 'border-primary shadow-xs'
                            : 'border-border hover:border-primary/40 hover:bg-accent',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <div className={cn('rounded-xl p-2', playbook.iconAccent)}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground">{playbook.label}</div>
                            <p className="mt-1 text-sm text-foreground">{playbook.title}</p>
                            <p className="mt-2 text-xs leading-5 text-muted-foreground">{playbook.audience}</p>
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

            </section>

            <section className="lg:sticky lg:top-20">
              <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
                <div className="mb-4">
                  <div className="text-sm font-medium text-foreground">Try Plot on a real workflow</div>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    Preview a launch, build, or campaign plan before you create an account.
                  </p>
                </div>

                <div
                  className={cn(
                    'rounded-2xl border bg-background transition-all duration-150',
                    isFocused ? 'border-border-hover shadow-xs' : 'border-border',
                  )}
                >
                  <textarea
                    ref={inputRef}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onFocus={() => setIsFocused(true)}
                    onBlur={() => setIsFocused(false)}
                    onKeyDown={handleKeyDown}
                    placeholder="Plan an 8-week launch for our new B2B SaaS feature. I need milestones, owners, launch assets, and stakeholder updates."
                    rows={7}
                    className="w-full resize-none border-none bg-transparent px-4 py-4 text-sm leading-7 text-foreground outline-hidden placeholder:text-muted-foreground"
                  />
                  <div className="border-t border-border px-4 py-3">
                    <Button
                      onClick={handleSubmit}
                      disabled={!value.trim() || isSubmitting}
                      loading={isSubmitting}
                      size="lg"
                      className="w-full justify-center"
                    >
                      <SparkIcon size={14} />
                      Generate Preview
                    </Button>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl bg-muted/40 p-4">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <ArrowRight className="h-4 w-4 text-primary" />
                    What you should expect
                  </div>
                  <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                    <li>Structured tasks grouped into milestones and phases.</li>
                    <li>Artifacts and briefs you can hand directly to the team.</li>
                    <li>A saved preview you can claim after signup.</li>
                  </ul>
                </div>
              </div>
            </section>
          </div>

          <section className="mt-12 grid gap-4 md:grid-cols-3">
            {VALUE_PROPS.map((item) => {
              const Icon = item.icon
              return (
                <div key={item.title} className="rounded-2xl border border-border bg-card p-5">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-muted">
                    <Icon className="h-4 w-4 text-foreground" />
                  </div>
                  <h2 className="text-base font-medium text-foreground">{item.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
                </div>
              )
            })}
          </section>
        </div>
      </main>
    </div>
  )
}
