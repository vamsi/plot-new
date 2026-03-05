// =============================================================================
// ONBOARDING PAGE - Single-step user setup (name + role)
// =============================================================================

import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertCircle, Loader2, Sparkles, Check } from 'lucide-react'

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
  referralSource: string
  company: string
  companySize: string
}

// =============================================================================
// MAIN COMPONENT
// =============================================================================

export function OnboardingPage() {
  const navigate = useNavigate()
  const { user, isAuthenticated, isLoading, error, completeOnboarding, clearError } = useAuthStore()

  const [formData, setFormData] = useState<OnboardingFormData>({
    fullName: user?.name || '',
    role: '',
    referralSource: '',
    company: '',
    companySize: '',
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
      referralSource: formData.referralSource || undefined,
      company: formData.company || undefined,
      companySize: formData.companySize || undefined,
    })

    if (result.success) {
      navigate('/')
    }
  }

  const canSubmit = formData.fullName.trim() && formData.role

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
            <h1 className="text-2xl font-semibold">Welcome to Plot!</h1>
            <p className="mt-2 text-muted-foreground">Let's get to know you a bit.</p>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">What's your name?</label>
              <Input
                placeholder="Your full name"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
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

            <div className="space-y-2">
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
          </div>

          <Button onClick={handleComplete} disabled={!canSubmit || isLoading} className="w-full h-11">
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Setting up...
              </>
            ) : (
              <>
                Get Started
                <Sparkles className="w-4 h-4 ml-2" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}
