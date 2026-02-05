import { useState, useEffect } from 'react'

// =============================================================================
// useFadeIn
// Simple fade-in animation on mount
// =============================================================================

export function useFadeIn(delay: number = 50): boolean {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(true), delay)
    return () => clearTimeout(timer)
  }, [delay])

  return isVisible
}
