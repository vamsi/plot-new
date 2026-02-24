import { useState, useCallback } from 'react'
import { api } from '@/lib/api'

interface UseMcpOAuthReturn {
  startOAuth: (serverUrl: string, instanceId?: string) => Promise<string>
  isConnecting: boolean
}

export function useMcpOAuth(): UseMcpOAuthReturn {
  const [isConnecting, setIsConnecting] = useState(false)

  const startOAuth = useCallback(async (serverUrl: string, instanceId?: string): Promise<string> => {
    setIsConnecting(true)

    try {
      const { auth_url } = await api.startMcpOAuth({
        server_url: serverUrl,
        instance_id: instanceId,
      })

      // Open popup
      const popup = window.open(auth_url, 'mcp-oauth', 'width=600,height=700,scrollbars=yes')

      if (!popup) {
        throw new Error('Popup blocked — please allow popups for this site')
      }

      // Listen for postMessage from callback page
      return new Promise<string>((resolve, reject) => {
        const handler = (event: MessageEvent) => {
          if (event.data?.type === 'mcp-oauth-success') {
            window.removeEventListener('message', handler)
            popup?.close()
            setIsConnecting(false)
            resolve(event.data.instance_id)
          }
          if (event.data?.type === 'mcp-oauth-error') {
            window.removeEventListener('message', handler)
            popup?.close()
            setIsConnecting(false)
            reject(new Error(event.data.error))
          }
        }
        window.addEventListener('message', handler)

        // Timeout after 5 minutes
        setTimeout(() => {
          window.removeEventListener('message', handler)
          popup?.close()
          setIsConnecting(false)
          reject(new Error('OAuth timed out'))
        }, 300_000)
      })
    } catch (e) {
      setIsConnecting(false)
      throw e
    }
  }, [])

  return { startOAuth, isConnecting }
}
