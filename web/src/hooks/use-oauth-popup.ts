import { useEffect, useCallback, useRef } from 'react'

interface OAuthResult {
  success: boolean
}

export function useOAuthPopup(onComplete?: (result: OAuthResult) => void) {
  const callbackRef = useRef(onComplete)
  callbackRef.current = onComplete

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.data?.type === 'oauth_complete') {
        callbackRef.current?.({ success: event.data.success })
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  const openPopup = useCallback((url: string) => {
    window.open(url, 'oauth-popup', 'width=600,height=700')
  }, [])

  return { openPopup }
}
