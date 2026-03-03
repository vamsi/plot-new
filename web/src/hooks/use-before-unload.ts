import { useEffect, useRef } from 'react'

// =============================================================================
// useBeforeUnload
// Registers a flush callback for beforeunload + unmount.
// Uses a single shared document listener to avoid stacking N listeners
// from N hook instances.
// =============================================================================

const handlers = new Set<() => void>()
let listenerAttached = false

function ensureListener() {
  if (listenerAttached) return
  listenerAttached = true
  window.addEventListener('beforeunload', () => {
    handlers.forEach(fn => fn())
  })
}

/**
 * Register a callback that runs on beforeunload and on cleanup (unmount).
 * Only one global beforeunload listener is shared across all callers.
 */
export function useBeforeUnload(callback: () => void) {
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    ensureListener()

    const handler = () => callbackRef.current()
    handlers.add(handler)

    return () => {
      handlers.delete(handler)
      // Also flush on unmount (SPA navigation)
      handler()
    }
  }, [])
}
