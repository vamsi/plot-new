// =============================================================================
// APPLICATION CONFIGURATION
// Environment variables and global settings
// =============================================================================

// Get environment variable with fallback
// In Vite, environment variables are accessed via import.meta.env.VITE_*
const getEnvVar = (key: string, defaultValue: string): string => {
  // Access Vite environment variables
  const envValue = (import.meta.env as Record<string, string | undefined>)[key]
  return envValue ?? defaultValue
}

export const CONFIG = {
  // API - use environment variable or default to relative URL for Vite proxy
  // Set VITE_API_BASE_URL in .env file for different environments
  // Examples:
  //   Development (default): /api (uses Vite proxy)
  //   Production: https://api.plane.app
  API_BASE_URL: getEnvVar('VITE_API_BASE_URL', '/api'),

  // Auth indicator cookie name (non-httpOnly hint set by the server)
  AUTH_INDICATOR_COOKIE: 'plot_authed',

  // Storage Keys (tokens now in httpOnly cookies — only non-auth keys here)
  STORAGE_KEYS: {
    THEME: 'plane_theme',
    PREFERENCES: 'plane_preferences',
  },

  // Timeouts (ms)
  TIMEOUTS: {
    API_REQUEST: 30000,
    DEBOUNCE: 300,
    ANIMATION_FADE: 50,
    ANIMATION_FOCUS: 600,
    AI_RESPONSE_DELAY: 1000,
    GENERATION_COMPLETE_DELAY: 1500,
  },
} as const
