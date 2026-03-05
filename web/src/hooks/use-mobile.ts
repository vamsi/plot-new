// =============================================================================
// USE MOBILE — Media query hooks for responsive behavior
// =============================================================================

import { useState, useEffect } from 'react'

/**
 * Subscribe to a CSS media query and return whether it matches.
 */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.matchMedia(query).matches
  })

  useEffect(() => {
    const mql = window.matchMedia(query)
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches)
    mql.addEventListener('change', onChange)
    setMatches(mql.matches)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return matches
}

/**
 * Returns true when viewport width < 768px (matches Tailwind `md:` breakpoint).
 */
export function useMobile(): boolean {
  return useMediaQuery('(max-width: 767px)')
}
