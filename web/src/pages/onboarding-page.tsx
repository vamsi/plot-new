// =============================================================================
// ONBOARDING PAGE - Guided setup around the user's first workflow
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getTemplateById } from '@/data'
import { buildStarterPrompt, STARTER_OUTPUT_OPTIONS, STARTER_PLAYBOOKS } from '@/data/starter-playbooks'
import { AlertCircle, ArrowRight, Check, Loader2, Sparkles, Users } from 'lucide-react'

// =============================================================================
// CONSTANTS
// =============================================================================

const ROLES = [
  { id: 'founder', label: 'Founder / CEO', emoji: '🚀' },
  { id: 'product', label: 'Product Manager', emoji: '📋' },
  { id: 'developer', label: 'Developer', emoji: '💻' },
  { id: 'designer', label: 'Designer', emoji: '🎨' },
  { id: 'marketer', label: 'Marketing', emoji: '📢' },
  { id: 'student', label: 'Student', emoji: '📚' },
  { id: 'other', label: 'Other', emoji: '✨' },
]

const REFERRAL_SOURCES = [
  { id: 'twitter', label: 'Twitter / X' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'friend', label: 'Friend / Colleague' },
  { id: 'search', label: 'Google Search' },
  { id: 'producthunt', label: 'Product Hunt' },
  { id: 'other', label: 'Other' },
]

const COMPANY_SIZES = [
  { id: 'solo', label: 'Just me' },
  { id: '2-10', label: '2-10 people' },
  { id: '11-50', label: '11-50 people' },
  { id: '51-200', label: '51-200 people' },
  { id: '200+', label: '200+ people' },
]

// =============================================================================
// TYPES
// =============================================================================

interface OnboardingFormData {
  fullName: string
  role: string
  useCase: string
  firstOutput: string
  referralSource: string
  company: string
  companySize: string
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function OnboardingPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user, isAuthenticated, isLoading, error, completeOnboarding, clearError } = useAuthStore()
  const templateId = location.state?.templateId as string | undefined
  const selectedTemplate = getTemplateById(templateId)
  const starterUseCase = (location.state?.starterUseCase as string | undefined) || selectedTemplate?.useCase || user?.useCase
  const referrerId = location.state?.referrerId as string | undefined
  const referralSourceHint = (location.state?.referralSourceHint as string | undefined) || (referrerId ? 'friend' : undefined)

  const [formData, setFormData] = useState<OnboardingFormData>({
    fullName: user?.name || '',
    role: '',
    useCase: starterUseCase || '',
    firstOutput: 'task-breakdown',
    referralSource: referralSourceHint || '',
    company: '',
    companySize: user?.companySize || '',
  })
  const [showCompanyFields, setShowCompanyFields] = useState(false)

  // Redirect if not authenticated or already onboarded
  useEffect(() => {
    if (!isAuthenticated) {
      navigate('/login')
    } else if (user?.isOnboarded) {
      navigate('/')
    }
  }, [isAuthenticated, user, navigate])

  // Clear error when form data changes
  useEffect(() => {
    if (error) clearError()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only trigger on input changes, not on error/clearError changes
  }, [formData])

  const handleComplete = async () => {
    const result = await completeOnboarding({
      fullName: formData.fullName,
      role: formData.role,
      referralSource: referrerId ? `referral:${referrerId}` : formData.referralSource || undefined,
      company: formData.company || undefined,
      companySize: formData.companySize || undefined,
      useCase: formData.useCase || undefined,
    })

    if (result.success) {
      navigate('/', {
        state: {
          starterUseCase: formData.useCase,
          starterOutput: formData.firstOutput,
          starterPrompt: buildStarterPrompt(formData.useCase, formData.firstOutput),
        },
      })
    }
  }

  const canSubmit = formData.fullName.trim() && formData.role && formData.useCase

  // Don't render until we know auth state
  if (!isAuthenticated || user?.isOnboarded) {
    return null
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background px-4 safe-y">
      <div className="w-full max-w-md">
        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-2 mb-8">
          <div className="h-1.5 rounded-full w-8 bg-primary" />
        </div>

        {/* Error display */}
        {error && (
          <div className="mb-6 flex items-start gap-3 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-semibold">Set Plot up around what you need to ship.</h1>
            <p className="mt-2 text-muted-foreground">
              Start with the motion you care about most. We&apos;ll use it to guide your first plan instead of dropping you onto a blank page.
            </p>
          </div>

          {(selectedTemplate || referrerId) && (
            <div className="rounded-xl border border-border bg-card p-4">
              {selectedTemplate ? (
                <div className="flex items-start gap-3">
                  <Sparkles className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-foreground">Starting from {selectedTemplate.name}</div>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      We&apos;ll use this as the base for your first workflow so you can move straight into execution.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-3">
                  <Users className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                  <div>
                    <div className="text-sm font-medium text-foreground">You came in through a teammate invite</div>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      We&apos;ll keep that referral attached and tune your first plan toward shared execution work.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">What should we call you?</label>
              <Input
                placeholder="Your full name"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                autoFocus
                className="h-11"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">What are you here to ship first?</label>
              <div className="grid gap-2">
                {STARTER_PLAYBOOKS.map((playbook) => {
                  const Icon = playbook.icon
                  const isActive = formData.useCase === playbook.id

                  return (
                    <button
                      key={playbook.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, useCase: playbook.id })}
                      className={`rounded-xl border p-4 text-left transition-all ${
                        isActive
                          ? 'border-primary bg-primary/5 shadow-xs'
                          : 'border-border hover:border-primary/40 hover:bg-accent'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="rounded-lg bg-muted p-2">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium">{playbook.label}</span>
                            {isActive && <Check className="h-4 w-4 text-primary" />}
                          </div>
                          <p className="mt-1 text-sm text-foreground">{playbook.title}</p>
                          <p className="mt-1 text-xs text-muted-foreground">{playbook.description}</p>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">What would make Plot immediately useful?</label>
              <div className="grid grid-cols-2 gap-2">
                {STARTER_OUTPUT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setFormData({ ...formData, firstOutput: option.id })}
                    className={`rounded-lg border px-3 py-3 text-left transition-all ${
                      formData.firstOutput === option.id
                        ? 'border-primary bg-primary/5 text-foreground'
                        : 'border-border hover:border-primary/40 hover:bg-accent'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-sm font-medium">
                      <span>{option.label}</span>
                      {formData.firstOutput === option.id && <Check className="h-4 w-4 text-primary" />}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{option.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">What best describes your role?</label>
              <div className="grid grid-cols-2 gap-2">
                {ROLES.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setFormData({ ...formData, role: role.id })}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left text-sm transition-all ${
                      formData.role === role.id
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-border hover:border-primary/50 hover:bg-accent'
                    }`}
                  >
                    <span>{role.emoji}</span>
                    <span>{role.label}</span>
                    {formData.role === role.id && <Check className="w-4 h-4 ml-auto" />}
                  </button>
                ))}
              </div>
            </div>

            {!showCompanyFields ? (
              <button
                type="button"
                onClick={() => setShowCompanyFields(true)}
                className="text-sm text-muted-foreground hover:text-foreground"
              >
                + Add team context (optional)
              </button>
            ) : (
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Company name</label>
                  <Input
                    placeholder="Your company"
                    value={formData.company}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                    className="h-10"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Team size</label>
                  <div className="flex flex-wrap gap-2">
                    {COMPANY_SIZES.map((size) => (
                      <button
                        key={size.id}
                        type="button"
                        onClick={() => setFormData({ ...formData, companySize: size.id })}
                        className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                          formData.companySize === size.id
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted hover:bg-muted/80'
                        }`}
                      >
                        {size.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <label className="text-sm font-medium text-muted-foreground">
                How did you hear about us? <span className="opacity-50">(optional)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {REFERRAL_SOURCES.map((source) => (
                  <button
                    key={source.id}
                    type="button"
                    onClick={() => setFormData({ ...formData, referralSource: source.id })}
                    className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                      formData.referralSource === source.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted hover:bg-muted/80'
                    }`}
                  >
                    {source.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <Button onClick={handleComplete} disabled={!canSubmit || isLoading} className="w-full h-11">
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Setting up your workspace...
              </>
            ) : (
              <>
                Build my first plot
                <ArrowRight className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>

          <p className="text-xs text-muted-foreground text-center">
            You&apos;ll start with a guided prompt tuned to your use case, then you can change anything.
          </p>
        </div>
      </div>
    </div>
  )
}
