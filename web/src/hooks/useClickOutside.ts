import { useEffect, useRef } from 'react'

// =============================================================================
// useClickOutside
// Detects clicks outside a referenced element and triggers a callback
// =============================================================================

export function useClickOutside<T extends HTMLElement>(
  callback: () => void,
  enabled: boolean = true
): React.RefObject<T | null> {
  const ref = useRef<T | null>(null)

  useEffect(() => {
    if (!enabled) return

    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        callback()
      }
    }

    // Use mousedown for immediate response
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [callback, enabled])

  return ref
}
