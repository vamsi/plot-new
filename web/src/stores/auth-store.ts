// =============================================================================
// AUTH STORE
// Manages user authentication state with passwordless API integration
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { toast } from 'sonner'
import { api, ApiError, RateLimitError, ValidationError } from '@/lib/api'
import type { UserResponse, ResolvedInvite } from '@/lib/api'

type PlanTier = 'free' | 'pro' | 'team'
const VALID_TIERS = new Set<PlanTier>(['free', 'pro', 'team'])

function parsePlanTier(value: string | undefined | null): PlanTier {
  if (value && VALID_TIERS.has(value as PlanTier)) return value as PlanTier
  return 'free'
}

// =============================================================================
// TYPES
// =============================================================================

interface User {
  id: string
  name: string
  email: string
  username: string | null
  avatar?: string
  isVerified: boolean
  isOnboarded: boolean
  role?: string
  company?: string
  companySize?: string
  useCase?: string
}

type AuthStep = 'email' | 'code' | 'authenticated'

interface AuthState {
  // State
  isAuthenticated: boolean
  isLoading: boolean
  authChecked: boolean  // True once initial auth check completes
  user: User | null
  credits: number
  planTier: PlanTier
  sidebarCollapsed: boolean
  error: string | null
  rateLimitRetryAfter: number | null

  // Passwordless flow state
  authStep: AuthStep
  pendingEmail: string | null
  codeExpiresIn: number | null
  isNewUser: boolean
  resolvedInvites: ResolvedInvite[]

  // Actions
  sendCode: (email: string) => Promise<boolean>
  verifyCode: (code: string) => Promise<boolean>
  completeOnboarding: (data: OnboardingData) => Promise<{ success: boolean }>
  updateProfile: (data: { full_name?: string }) => Promise<boolean>
  logout: () => Promise<void>
  checkAuth: () => Promise<void>
  refreshCredits: () => Promise<void>
  resetAuthFlow: () => void
  clearError: () => void
  setCredits: (credits: number) => void
  toggleSidebar: () => void
  setSidebarCollapsed: (collapsed: boolean) => void
}

interface OnboardingData {
  fullName: string
  role: string
  referralSource?: string
  company?: string
  companySize?: string
  useCase?: string
}

// =============================================================================
// HELPERS
// =============================================================================

function mapUserResponse(user: UserResponse): User {
  return {
    id: user.id,
    name: user.full_name || user.username || user.email.split('@')[0],
    email: user.email,
    username: user.username,
    avatar: user.avatar_url || undefined,
    isVerified: user.is_verified,
    isOnboarded: user.is_onboarded,
    role: user.role || undefined,
    company: user.company || undefined,
    companySize: user.company_size || undefined,
    useCase: user.use_case || undefined,
  }
}

// =============================================================================
// STORE
// =============================================================================

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      // Initial state
      isAuthenticated: false,
      isLoading: false,
      authChecked: false,
      user: null,
      credits: 0,
      planTier: 'free',
      sidebarCollapsed: false,
      error: null,
      rateLimitRetryAfter: null,

      // Passwordless flow state
      authStep: 'email',
      pendingEmail: null,
      codeExpiresIn: null,
      isNewUser: false,
      resolvedInvites: [],

      // Step 1: Send verification code to email
      sendCode: async (email: string): Promise<boolean> => {
        set({ isLoading: true, error: null, rateLimitRetryAfter: null })

        try {
          const response = await api.sendCode(email)

          set({
            isLoading: false,
            authStep: 'code',
            pendingEmail: email,
            codeExpiresIn: response.expires_in,
            error: null,
          })

          return true
        } catch (err) {
          let errorMessage = 'Failed to send code'
          let retryAfter: number | null = null

          if (err instanceof RateLimitError) {
            errorMessage = err.message
            retryAfter = err.retryAfter || 60
          } else if (err instanceof ValidationError) {
            errorMessage = err.message
          } else if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
            rateLimitRetryAfter: retryAfter,
          })

          return false
        }
      },

      // Step 2: Verify code and complete authentication
      verifyCode: async (code: string): Promise<boolean> => {
        const { pendingEmail } = get()

        if (!pendingEmail) {
          set({ error: 'No email provided. Please start over.' })
          return false
        }

        set({ isLoading: true, error: null, rateLimitRetryAfter: null })

        try {
          const { user, isNewUser, resolvedInvites } = await api.verifyCode(pendingEmail, code)

          set({
            isAuthenticated: true,
            isLoading: false,
            authStep: 'authenticated',
            user: mapUserResponse(user),
            isNewUser,
            resolvedInvites,
            credits: user.credit_balance ?? 0,
            planTier: parsePlanTier(user.plan_tier),
            error: null,
            pendingEmail: null,
            codeExpiresIn: null,
          })

          // Show toast for each resolved invite
          if (resolvedInvites.length > 0) {
            for (const invite of resolvedInvites) {
              toast.success(`You've been invited to "${invite.plot_name}"`, {
                description: 'Check shared plots to view',
                action: {
                  label: 'View shared',
                  onClick: () => { window.location.href = '/shared' },
                },
              })
            }
          }

          return true
        } catch (err) {
          let errorMessage = 'Invalid verification code'
          let retryAfter: number | null = null

          if (err instanceof RateLimitError) {
            errorMessage = err.message
            retryAfter = err.retryAfter || 60
          } else if (err instanceof ValidationError) {
            errorMessage = err.message
          } else if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
            rateLimitRetryAfter: retryAfter,
          })

          return false
        }
      },

      // Complete onboarding
      completeOnboarding: async (data: OnboardingData) => {
        set({ isLoading: true, error: null })

        try {
          const response = await api.completeOnboarding({
            full_name: data.fullName,
            role: data.role,
            referral_source: data.referralSource,
            company: data.company,
            company_size: data.companySize,
            use_case: data.useCase,
          })

          set({
            isLoading: false,
            user: mapUserResponse(response.user),
            error: null,
          })

          return { success: true }
        } catch (err) {
          let errorMessage = 'Failed to complete onboarding'

          if (err instanceof ApiError) {
            errorMessage = err.message
          } else if (err instanceof Error) {
            errorMessage = err.message
          }

          set({
            isLoading: false,
            error: errorMessage,
          })

          return { success: false }
        }
      },

      // Update profile
      updateProfile: async (data: { full_name?: string }): Promise<boolean> => {
        try {
          const response = await api.updateProfile(data)
          set({ user: mapUserResponse(response) })
          return true
        } catch {
          return false
        }
      },

      // Logout
      logout: async (): Promise<void> => {
        try {
          await api.logout()
        } catch {
          // Ignore logout errors
        } finally {
          set({
            isAuthenticated: false,
            authChecked: true,
            user: null,
            credits: 0,
            planTier: 'free',
            error: null,
            rateLimitRetryAfter: null,
            authStep: 'email',
            pendingEmail: null,
            codeExpiresIn: null,
            isNewUser: false,
            resolvedInvites: [],
          })
        }
      },

      // Check if user is authenticated (on app load)
      checkAuth: async (): Promise<void> => {
        if (!api.isAuthenticated()) {
          set({ isAuthenticated: false, user: null, authStep: 'email', authChecked: true })
          return
        }

        set({ isLoading: true })

        try {
          const user = await api.getCurrentUser()

          set({
            isAuthenticated: true,
            isLoading: false,
            authStep: 'authenticated',
            user: mapUserResponse(user),
            credits: user.credit_balance ?? 0,
            planTier: parsePlanTier(user.plan_tier),
          })

          // Mark auth check as complete
          set({ authChecked: true })
        } catch {
          set({
            isAuthenticated: false,
            isLoading: false,
            user: null,
            authStep: 'email',
            authChecked: true,
          })
        }
      },

      // Refresh credit balance (call after AI operations)
      refreshCredits: async (): Promise<void> => {
        try {
          const data = await api.getCredits()
          set({
            credits: data.credit_balance,
            planTier: parsePlanTier(data.plan_tier),
          })
        } catch {
          // Silently fail — credits will be stale but not broken
        }
      },

      // Reset auth flow (go back to email step)
      resetAuthFlow: () =>
        set({
          authStep: 'email',
          pendingEmail: null,
          codeExpiresIn: null,
          error: null,
          rateLimitRetryAfter: null,
        }),

      // Clear error
      clearError: () => set({ error: null, rateLimitRetryAfter: null }),

      // Other actions
      setCredits: (credits) => set({ credits }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
    }),
    {
      name: 'plane_auth',
      partialize: (state) => ({
        sidebarCollapsed: state.sidebarCollapsed,
      }),
    }
  )
)

// =============================================================================
// GLOBAL 401 → LOGOUT
// =============================================================================

// When any API call gets a 401 that can't be refreshed, reset auth state.
// Uses setState() directly (not logout()) to avoid re-calling the API.
// AuthGuard already redirects to /login when isAuthenticated becomes false.
api.onAuthError(() => {
  const state = useAuthStore.getState()
  if (state.isAuthenticated) {
    useAuthStore.setState({
      isAuthenticated: false,
      authChecked: true,
      user: null,
      credits: 0,
      planTier: 'free',
      error: null,
      rateLimitRetryAfter: null,
      authStep: 'email' as AuthStep,
      pendingEmail: null,
      codeExpiresIn: null,
      isNewUser: false,
      resolvedInvites: [],
    })
  }
})

// =============================================================================
// EXPORTS
// =============================================================================

export type { User, AuthStep, OnboardingData }
