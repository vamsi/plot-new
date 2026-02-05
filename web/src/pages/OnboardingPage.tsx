// =============================================================================
// ONBOARDING PAGE - Multi-step user setup
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertCircle, Loader2, ArrowRight, Check, Sparkles } from 'lucide-react'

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
// STEP COMPONENTS
// =============================================================================

interface StepProps {
  onNext: () => void
  data: OnboardingFormData
  setData: (data: OnboardingFormData) => void
}

interface OnboardingFormData {
  fullName: string
  role: string
  referralSource: string
  company: string
  companySize: string
  workspaceName: string
}

function StepOne({ onNext, data, setData }: StepProps) {
  const canContinue = data.fullName.trim() && data.role

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Welcome to Plane!</h1>
        <p className="mt-2 text-muted-foreground">Let's get to know you a bit.</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">What's your name?</label>
          <Input
            placeholder="Your full name"
            value={data.fullName}
            onChange={(e) => setData({ ...data, fullName: e.target.value })}
            autoFocus
            className="h-11"
          />
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium">What best describes your role?</label>
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map((role) => (
              <button
                key={role.id}
                type="button"
                onClick={() => setData({ ...data, role: role.id })}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left text-sm transition-all ${
                  data.role === role.id
                    ? 'border-primary bg-primary/5 text-primary'
                    : 'border-border hover:border-primary/50 hover:bg-accent'
                }`}
              >
                <span>{role.emoji}</span>
                <span>{role.label}</span>
                {data.role === role.id && <Check className="w-4 h-4 ml-auto" />}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <label className="text-sm font-medium text-muted-foreground">
            How did you hear about us? <span className="opacity-50">(optional)</span>
          </label>
          <div className="flex flex-wrap gap-2">
            {REFERRAL_SOURCES.map((source) => (
              <button
                key={source.id}
                type="button"
                onClick={() => setData({ ...data, referralSource: source.id })}
                className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                  data.referralSource === source.id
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

      <Button onClick={onNext} disabled={!canContinue} className="w-full h-11">
        Continue
        <ArrowRight className="w-4 h-4 ml-2" />
      </Button>
    </div>
  )
}

function StepTwo({ onNext, data, setData }: StepProps) {
  const [showCompanyFields, setShowCompanyFields] = useState(!!data.company)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Almost there!</h1>
        <p className="mt-2 text-muted-foreground">Tell us about your workspace.</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">Name your workspace</label>
          <Input
            placeholder="e.g., My Startup, Personal Projects"
            value={data.workspaceName}
            onChange={(e) => setData({ ...data, workspaceName: e.target.value })}
            autoFocus
            className="h-11"
          />
          <p className="text-xs text-muted-foreground">
            This is where your plans and projects will live.
          </p>
        </div>

        {!showCompanyFields ? (
          <button
            type="button"
            onClick={() => setShowCompanyFields(true)}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            + Add company details (optional)
          </button>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Company name</label>
              <Input
                placeholder="Your company"
                value={data.company}
                onChange={(e) => setData({ ...data, company: e.target.value })}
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
                    onClick={() => setData({ ...data, companySize: size.id })}
                    className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                      data.companySize === size.id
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
      </div>

      <Button onClick={onNext} disabled={!data.workspaceName.trim()} className="w-full h-11">
        Create workspace
        <Sparkles className="w-4 h-4 ml-2" />
      </Button>
    </div>
  )
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function OnboardingPage() {
  const navigate = useNavigate()
  const { user, isAuthenticated, isLoading, error, completeOnboarding, clearError } = useAuthStore()

  const [step, setStep] = useState(1)
  const [formData, setFormData] = useState<OnboardingFormData>({
    fullName: user?.name || '',
    role: '',
    referralSource: '',
    company: '',
    companySize: '',
    workspaceName: '',
  })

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
      referralSource: formData.referralSource || undefined,
      company: formData.company || undefined,
      companySize: formData.companySize || undefined,
      workspaceName: formData.workspaceName,
    })

    if (result.success && result.workspaceSlug) {
      navigate(`/${result.workspaceSlug}`)
    }
  }

  // Don't render until we know auth state
  if (!isAuthenticated || user?.isOnboarded) {
    return null
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-md">
        {/* Progress indicator */}
        <div className="flex items-center justify-center gap-2 mb-8">
          {[1, 2].map((s) => (
            <div
              key={s}
              className={`h-1.5 rounded-full transition-all ${
                s === step ? 'w-8 bg-primary' : s < step ? 'w-8 bg-primary/30' : 'w-8 bg-muted'
              }`}
            />
          ))}
        </div>

        {/* Error display */}
        {error && (
          <div className="mb-6 flex items-start gap-3 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Steps */}
        {step === 1 && (
          <StepOne data={formData} setData={setFormData} onNext={() => setStep(2)} />
        )}

        {step === 2 && (
          <div className="space-y-6">
            <StepTwo
              data={formData}
              setData={setFormData}
              onNext={handleComplete}
            />

            {isLoading && (
              <div className="flex items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span className="text-sm">Setting up your workspace...</span>
              </div>
            )}

            <button
              onClick={() => setStep(1)}
              className="w-full text-center text-sm text-muted-foreground hover:text-foreground"
            >
              ← Go back
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
