// =============================================================================
// AUTH PAGE - Passwordless Authentication
// =============================================================================

import { useState, useEffect, useMemo, useRef } from 'react'
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuthStore } from '@/stores/auth-store'
import { api } from '@/lib/api'
import { getTemplateById } from '@/data'
import { getPreview, clearPreview } from '@/lib/preview-storage'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AlertCircle, ArrowLeft, Loader2, Mail, Sparkles, Users } from 'lucide-react'
import { toast } from 'sonner'

export function AuthPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const isSignup = location.pathname === '/signup'
  const {
    authStep,
    pendingEmail,
    isLoading,
    error,
    rateLimitRetryAfter,
    isAuthenticated,
    sendCode,
    verifyCode,
    resetAuthFlow,
    clearError,
  } = useAuthStore()

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [countdown, setCountdown] = useState<number | null>(null)
  const codeInputRef = useRef<HTMLInputElement>(null)
  const templateId = searchParams.get('template') || (location.state?.templateId as string | undefined)
  const selectedTemplate = getTemplateById(templateId)
  const referrerId = searchParams.get('referrer') || (location.state?.referrerId as string | undefined)
  const source = searchParams.get('source') || (location.state?.source as string | undefined)
  const starterUseCase = searchParams.get('use_case')
    || selectedTemplate?.useCase
    || (location.state?.starterUseCase as string | undefined)
  const postAuthState = useMemo(() => ({
    templateId: selectedTemplate?.id || templateId,
    templateName: selectedTemplate?.name || (location.state?.templateName as string | undefined),
    starterUseCase,
    starterPrompt: selectedTemplate?.prompt || (location.state?.starterPrompt as string | undefined),
    referralSourceHint: referrerId ? 'friend' : (location.state?.referralSourceHint as string | undefined),
    referrerId,
    source,
  }), [location.state, referrerId, selectedTemplate, source, starterUseCase, templateId])

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) {
      navigate('/', { state: postAuthState, replace: true })
    }
  }, [isAuthenticated, navigate, postAuthState])

  // Handle rate limit countdown
  useEffect(() => {
    if (rateLimitRetryAfter && rateLimitRetryAfter > 0) {
      setCountdown(rateLimitRetryAfter)
      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(interval)
            return null
          }
          return prev - 1
        })
      }, 1000)
      return () => clearInterval(interval)
    }
  }, [rateLimitRetryAfter])

  // Clear error when inputs change
  useEffect(() => {
    if (error) {
      clearError()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only trigger on input changes, not on error/clearError changes
  }, [email, code])

  // Focus code input when step changes
  useEffect(() => {
    if (authStep === 'code' && codeInputRef.current) {
      codeInputRef.current.focus()
    }
  }, [authStep])

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (countdown && countdown > 0) return
    await sendCode(email)
  }

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault()
    if (countdown && countdown > 0) return
    const success = await verifyCode(code)
    if (success) {
      // Get fresh state after verification
      const { user } = useAuthStore.getState()
      // Redirect to onboarding if new user
      if (user && !user.isOnboarded) {
        navigate('/onboarding', { state: postAuthState })
        return
      }

      // Check for pending preview plot to claim
      const preview = getPreview()
      if (preview) {
        try {
          const result = await api.claimPreviewPlot(preview.token)
          clearPreview()
          toast.success('Your plot has been saved!')
          navigate(`/plots/${result.plot_id}?view=outline`, { replace: true })
          return
        } catch {
          clearPreview()
          // Preview expired — continue with default redirect
        }
      }

      // Handle fork action redirect
      const redirectTo = searchParams.get('redirect')
      const action = searchParams.get('action')
      if (action === 'fork' && redirectTo) {
        // Extract share token from redirect path like /share/{token}
        const match = redirectTo.match(/\/(share|brief)\/([^/]+)/)
        if (match) {
          try {
            const result = await api.forkSharedPlot(match[2])
            toast.success('Plot forked to your library')
            navigate(`/plots/${result.plot_id}`)
            return
          } catch {
            toast.error('Failed to fork plot')
          }
        }
      }

      // Default redirect
      if (redirectTo) {
        navigate(redirectTo, { state: postAuthState })
      } else {
        navigate('/', { state: postAuthState })
      }
    }
  }

  const handleBack = () => {
    resetAuthFlow()
    setCode('')
  }

  const handleResendCode = async () => {
    if (pendingEmail) {
      setCode('')
      await sendCode(pendingEmail)
    }
  }

  const isDisabled = isLoading || (countdown !== null && countdown > 0)

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background px-4 safe-y">
      <div className="w-full max-w-sm">
        {/* Logo/Header */}
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex items-center gap-2 text-2xl font-semibold">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
              <span className="text-primary-foreground font-bold">P</span>
            </div>
            Plot
          </Link>
        </div>

        {authStep === 'email' ? (
          // Step 1: Email Input
          <div>
            <h1 className="text-xl font-semibold text-center">
              {isSignup ? 'Create your account' : 'Welcome back'}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground text-center">
              {isSignup ? 'Get started with Plot' : 'Log in to your account'}
            </p>

            {(selectedTemplate || referrerId || source === 'explore') && (
              <div className="mt-5 rounded-xl border border-border bg-card p-4 text-left">
                {selectedTemplate ? (
                  <div className="flex items-start gap-3">
                    <Sparkles className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-foreground">You&apos;ll start from {selectedTemplate.name}</div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        We&apos;ll carry this template into your first plot so you land in an execution-ready workflow, not a blank page.
                      </p>
                    </div>
                  </div>
                ) : referrerId ? (
                  <div className="flex items-start gap-3">
                    <Users className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-foreground">You were invited by someone already using Plot</div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        Sign up and we&apos;ll tune your onboarding around shared launch and execution workflows.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3">
                    <Sparkles className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                    <div>
                      <div className="text-sm font-medium text-foreground">Exploring proven workflows</div>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        We&apos;ll guide you into a launch, build, or campaign flow instead of a generic planner setup.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSendCode} className="mt-6 space-y-4">
              {error && (
                <div className="flex items-start gap-3 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <Input
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={isDisabled}
                required
                autoComplete="email"
                autoFocus
                className="h-11"
              />

              <Button type="submit" className="w-full h-11" disabled={isDisabled || !email}>
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Sending code...
                  </>
                ) : countdown !== null && countdown > 0 ? (
                  `Wait ${countdown}s`
                ) : (
                  <>
                    <Mail className="w-4 h-4 mr-2" />
                    Continue with email
                  </>
                )}
              </Button>
            </form>
          </div>
        ) : (
          // Step 2: Code Verification
          <div>
            <button
              onClick={handleBack}
              className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-6"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </button>

            <h1 className="text-xl font-semibold">Check your email</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              We sent a code to <span className="font-medium text-foreground">{pendingEmail}</span>
            </p>

            <form onSubmit={handleVerifyCode} className="mt-6 space-y-4">
              {error && (
                <div className="flex items-start gap-3 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <Input
                  ref={codeInputRef}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="000000"
                  value={code}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '').slice(0, 6)
                    setCode(value)
                  }}
                  disabled={isDisabled}
                  required
                  maxLength={6}
                  autoComplete="one-time-code"
                  className="h-11 text-center text-lg tracking-widest font-mono"
                />
                <p className="mt-2 text-xs text-muted-foreground text-center">
                  Enter the 6-digit code
                </p>
              </div>

              <Button
                type="submit"
                className="w-full h-11"
                disabled={isDisabled || code.length !== 6}
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Verifying...
                  </>
                ) : countdown !== null && countdown > 0 ? (
                  `Wait ${countdown}s`
                ) : (
                  'Verify code'
                )}
              </Button>

              <p className="text-center text-sm text-muted-foreground">
                Didn't receive the code?{' '}
                <button
                  type="button"
                  onClick={handleResendCode}
                  disabled={isDisabled}
                  className="font-medium text-primary hover:underline disabled:opacity-50"
                >
                  Resend
                </button>
              </p>
            </form>
          </div>
        )}

        {/* Toggle between login/signup */}
        <p className="mt-6 text-center text-sm text-muted-foreground">
          {isSignup ? (
            <>Already have an account?{' '}<Link to={`/login${location.search}`} className="font-medium text-primary hover:underline">Log in</Link></>
          ) : (
            <>Don't have an account?{' '}<Link to={`/signup${location.search}`} className="font-medium text-primary hover:underline">Sign up</Link></>
          )}
        </p>

        {/* Footer */}
        <p className="mt-4 text-center text-xs text-muted-foreground">
          By continuing, you agree to our Terms of Service and Privacy Policy
        </p>
      </div>
    </div>
  )
}
