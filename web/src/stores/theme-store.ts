// =============================================================================
// THEME STORE
// Manages application theme (light/dark/system)
// =============================================================================

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CONFIG } from '@/config'

// =============================================================================
// TYPES
// =============================================================================

type Theme = 'light' | 'dark' | 'system'

interface ThemeState {
  theme: Theme
  setTheme: (theme: Theme) => void
}

// =============================================================================
// STORE
// =============================================================================

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: 'dark',
      setTheme: (theme) => {
        set({ theme })
        applyTheme(theme)
      },
    }),
    {
      name: CONFIG.STORAGE_KEYS.THEME,
      onRehydrateStorage: () => (state) => {
        if (state) {
          applyTheme(state.theme)
        }
      },
    }
  )
)

// =============================================================================
// HELPERS
// =============================================================================

function applyTheme(theme: Theme) {
  const root = document.documentElement
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = theme === 'dark' || (theme === 'system' && systemDark)

  if (isDark) {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }

  // Update PWA theme-color meta tag
  const themeColor = isDark ? '#1a1714' : '#fdfcfb'
  document.querySelectorAll('meta[name="theme-color"]').forEach(el => el.remove())
  const meta = document.createElement('meta')
  meta.name = 'theme-color'
  meta.content = themeColor
  document.head.appendChild(meta)
}

// Initialize theme on load (guarded against HMR double-init)
let didInitTheme = false
if (typeof window !== 'undefined' && !didInitTheme) {
  didInitTheme = true
  try {
    const stored = localStorage.getItem(CONFIG.STORAGE_KEYS.THEME)
    if (stored) {
      const { state } = JSON.parse(stored)
      applyTheme(state?.theme || 'dark')
    } else {
      applyTheme('dark')
    }
  } catch {
    applyTheme('dark')
  }
}
