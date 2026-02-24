import { useState, useEffect } from 'react'
import { ArrowLeft, Trash2, Zap, Eye, EyeOff, Loader2, Shield, Key, Link2, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import { useMcpStore } from '@/stores/mcp-store'
import { useMcpOAuth } from '@/hooks/use-mcp-oauth'
import type { McpServer, McpTool } from '@/types'
import { toast } from 'sonner'

interface McpServerDetailProps {
  server: McpServer
  onBack: () => void
  onDelete: () => void
}

export function McpServerDetail({ server, onBack, onDelete }: McpServerDetailProps) {
  const { updateServer, removeServer, refreshServer } = useMcpStore()
  const { startOAuth, isConnecting } = useMcpOAuth()

  const [name, setName] = useState(server.name || '')
  const [serverUrl, setServerUrl] = useState(server.server_url || '')
  const [authToken, setAuthToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const handleSave = async () => {
    if (!serverUrl.trim()) {
      toast.error('Server URL is required')
      return
    }
    setIsSaving(true)
    try {
      await updateServer(server.id, {
        name: name || undefined,
        server_url: serverUrl,
        ...(authToken ? { auth_token: authToken } : {}),
      })
      toast.success('MCP server saved')
    } catch {
      toast.error('Failed to save')
    }
    setIsSaving(false)
  }

  const handleToggleActive = async () => {
    try {
      await updateServer(server.id, { is_active: !server.is_active })
      toast.success(server.is_active ? 'Server paused' : 'Server activated')
    } catch {
      toast.error('Failed to update server')
    }
  }

  const handleDelete = async () => {
    try {
      await removeServer(server.id)
      toast.success('MCP server removed')
      onDelete()
    } catch {
      toast.error('Failed to remove server')
    }
  }

  const handleReconnectOAuth = async () => {
    try {
      await startOAuth(server.server_url, server.id)
      await refreshServer(server.id)
      toast.success('Reconnected via OAuth')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'OAuth reconnection failed')
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="shrink-0" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Server name"
          className="text-base font-semibold border-none shadow-none px-1 h-auto focus-visible:ring-0"
        />
        <div className="flex items-center gap-2 shrink-0">
          <Switch checked={server.is_active} onCheckedChange={handleToggleActive} />
          <span className="text-sm text-muted-foreground">
            {server.is_active ? 'Active' : 'Paused'}
          </span>
        </div>
      </div>

      {/* Auth type badge */}
      <AuthBadge authType={server.auth_type} oauthConnected={server.oauth_connected} />

      {/* Error banner */}
      {server.last_error && (
        <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3">
          <div className="text-sm font-medium text-destructive">Connection Error</div>
          <div className="text-xs text-destructive/80 mt-1">{server.last_error}</div>
        </div>
      )}

      <Separator />

      {/* Server URL */}
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Server URL <span className="text-destructive">*</span>
        </label>
        <Input
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
          placeholder="https://mcp.example.com/sse"
        />
      </div>

      {/* Auth section — depends on auth_type */}
      {server.auth_type === 'oauth' ? (
        <div className="space-y-2">
          <label className="text-sm font-medium">Authentication</label>
          <div className="flex items-center gap-2 p-3 rounded-md border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950/30">
            <Shield className="w-4 h-4 text-green-600" />
            <span className="text-sm text-green-700 dark:text-green-400">Connected via OAuth</span>
            <Button
              variant="ghost"
              size="sm"
              className="ml-auto h-7 text-xs"
              onClick={handleReconnectOAuth}
              disabled={isConnecting}
            >
              {isConnecting ? (
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3 mr-1" />
              )}
              Reconnect
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <label className="text-sm font-medium">Auth Token</label>
          <div className="flex gap-2">
            <Input
              type={showToken ? 'text' : 'password'}
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
              placeholder="Optional bearer token"
              className="flex-1"
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowToken(!showToken)}
            >
              {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Sent as Authorization: Bearer header
          </p>
        </div>
      )}

      <Separator />

      {/* Discovered Tools */}
      {server.tools.length > 0 && (
        <div className="space-y-3">
          <label className="text-sm font-medium">
            Discovered Tools ({server.tools.length})
          </label>
          <div className="space-y-1">
            {server.tools.map((tool) => (
              <ToolItem key={tool.name} tool={tool} />
            ))}
          </div>
          <Separator />
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving ? 'Saving...' : 'Save'}
        </Button>
      </div>

      <Separator />

      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        onClick={handleDelete}
      >
        <Trash2 className="w-3.5 h-3.5 mr-1.5" />
        Remove server
      </Button>
    </div>
  )
}

function AuthBadge({ authType, oauthConnected }: { authType: string | null; oauthConnected: boolean }) {
  if (authType === 'oauth') {
    return (
      <div className="flex items-center gap-1.5">
        <div className={`w-2 h-2 rounded-full ${oauthConnected ? 'bg-green-500' : 'bg-yellow-500'}`} />
        <span className="text-xs font-medium text-muted-foreground">
          {oauthConnected ? 'OAuth Connected' : 'OAuth Expired'}
        </span>
      </div>
    )
  }
  if (authType === 'token') {
    return (
      <div className="flex items-center gap-1.5">
        <Key className="w-3 h-3 text-muted-foreground" />
        <span className="text-xs font-medium text-muted-foreground">Token Auth</span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-1.5">
      <Link2 className="w-3 h-3 text-muted-foreground" />
      <span className="text-xs font-medium text-muted-foreground">No Auth</span>
    </div>
  )
}

function ToolItem({ tool }: { tool: McpTool }) {
  return (
    <div className="flex items-start gap-2 px-2 py-1.5 rounded-md border border-border bg-muted/30">
      <Zap className="w-3.5 h-3.5 mt-0.5 text-amber-500 shrink-0" />
      <div className="min-w-0">
        <div className="text-sm font-medium truncate">{tool.name}</div>
        {tool.description && (
          <div className="text-xs text-muted-foreground line-clamp-2">{tool.description}</div>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// ADD SERVER FORM
// =============================================================================

interface AddMcpServerFormProps {
  onBack: () => void
  onAdded: (server: McpServer) => void
}

type AuthMode = 'detecting' | 'oauth' | 'token' | 'none'

export function AddMcpServerForm({ onBack, onAdded }: AddMcpServerFormProps) {
  const { addServer, testConnection, discoverOAuth, testResult, testLoading, testError, clearTestResult, refreshServer } = useMcpStore()
  const { startOAuth, isConnecting } = useMcpOAuth()

  const [name, setName] = useState('')
  const [serverUrl, setServerUrl] = useState('')
  const [authToken, setAuthToken] = useState('')
  const [showToken, setShowToken] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [authMode, setAuthMode] = useState<AuthMode>('none')
  const [isDetecting, setIsDetecting] = useState(false)
  const [oauthScopes, setOauthScopes] = useState<string[]>([])

  // Detect auth when URL changes (debounced)
  useEffect(() => {
    if (!serverUrl.trim() || !serverUrl.startsWith('http')) {
      setAuthMode('none')
      return
    }

    const timeout = setTimeout(async () => {
      setIsDetecting(true)
      const result = await discoverOAuth(serverUrl)
      if (result) {
        setAuthMode('oauth')
        setOauthScopes(result.scopes_supported)
      } else {
        setAuthMode('token')
      }
      setIsDetecting(false)
    }, 800)

    return () => clearTimeout(timeout)
  }, [serverUrl, discoverOAuth])

  const handleTest = async () => {
    if (!serverUrl.trim()) {
      toast.error('Server URL is required')
      return
    }
    try {
      const tools = await testConnection({
        server_url: serverUrl,
        ...(authToken ? { auth_token: authToken } : {}),
      })
      toast.success(`Connected! ${tools.length} tools discovered`)
    } catch {
      toast.error(testError || 'Connection failed')
    }
  }

  const handleAdd = async () => {
    if (!serverUrl.trim()) {
      toast.error('Server URL is required')
      return
    }
    if (!name.trim()) {
      toast.error('Server name is required')
      return
    }
    setIsAdding(true)
    try {
      const server = await addServer({
        name,
        server_url: serverUrl,
        ...(authToken ? { auth_token: authToken } : {}),
      })
      clearTestResult()
      toast.success('MCP server added')
      onAdded(server)
    } catch {
      toast.error('Failed to add server')
    }
    setIsAdding(false)
  }

  const handleOAuthConnect = async () => {
    if (!serverUrl.trim()) {
      toast.error('Server URL is required')
      return
    }
    try {
      const instanceId = await startOAuth(serverUrl)
      // Refresh servers to get the newly created one
      await refreshServer(instanceId)
      clearTestResult()
      toast.success('Connected via OAuth')
      const { servers: updatedServers } = useMcpStore.getState()
      const newServer = updatedServers.find(s => s.id === instanceId)
      if (newServer) {
        onAdded(newServer)
      } else {
        onBack()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'OAuth connection failed')
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" className="shrink-0" onClick={onBack}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <h3 className="text-base font-semibold">Add MCP Server</h3>
      </div>

      <Separator />

      {/* Name */}
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Name <span className="text-destructive">*</span>
        </label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. GitHub, Linear, Custom..."
        />
      </div>

      {/* Server URL */}
      <div className="space-y-2">
        <label className="text-sm font-medium">
          Server URL <span className="text-destructive">*</span>
        </label>
        <Input
          value={serverUrl}
          onChange={(e) => setServerUrl(e.target.value)}
          placeholder="https://mcp.example.com/sse"
        />
        {isDetecting && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" />
            Detecting auth method...
          </div>
        )}
      </div>

      {/* Auth section — adapts based on detected auth mode */}
      {authMode === 'oauth' && (
        <div className="space-y-3">
          <div className="rounded-md border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30 p-3">
            <div className="flex items-center gap-2 mb-1">
              <Shield className="w-4 h-4 text-blue-600" />
              <span className="text-sm font-medium text-blue-700 dark:text-blue-400">OAuth Required</span>
            </div>
            <p className="text-xs text-blue-600 dark:text-blue-400">
              This server requires OAuth authorization. Click below to connect.
            </p>
            {oauthScopes.length > 0 && (
              <p className="text-xs text-blue-500 mt-1">
                Scopes: {oauthScopes.join(', ')}
              </p>
            )}
          </div>
          <Button
            size="sm"
            onClick={handleOAuthConnect}
            disabled={isConnecting || !name.trim() || !serverUrl.trim()}
            className="w-full"
          >
            {isConnecting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Connecting...
              </>
            ) : (
              <>
                <Shield className="w-3.5 h-3.5 mr-1.5" />
                Connect with OAuth
              </>
            )}
          </Button>
        </div>
      )}

      {authMode === 'token' && (
        <>
          <div className="space-y-2">
            <label className="text-sm font-medium">Auth Token</label>
            <div className="flex gap-2">
              <Input
                type={showToken ? 'text' : 'password'}
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                placeholder="Optional bearer token"
                className="flex-1"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setShowToken(!showToken)}
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </Button>
            </div>
          </div>

          <Separator />

          {/* Test result */}
          {testError && (
            <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3">
              <div className="text-sm text-destructive">{testError}</div>
            </div>
          )}

          {testResult && (
            <div className="space-y-2">
              <div className="text-sm font-medium text-green-600">
                {testResult.length} tools discovered
              </div>
              <div className="space-y-1 max-h-40 overflow-y-auto">
                {testResult.map((tool) => (
                  <ToolItem key={tool.name} tool={tool} />
                ))}
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleTest}
              disabled={testLoading || !serverUrl.trim()}
            >
              {testLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Testing...
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 mr-1.5" />
                  Test connection
                </>
              )}
            </Button>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={isAdding || !name.trim() || !serverUrl.trim()}
            >
              {isAdding ? 'Adding...' : 'Add server'}
            </Button>
          </div>
        </>
      )}

      {authMode === 'none' && !isDetecting && serverUrl.trim() && (
        <>
          <Separator />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleTest}
              disabled={testLoading || !serverUrl.trim()}
            >
              {testLoading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Testing...
                </>
              ) : (
                <>
                  <Zap className="w-3.5 h-3.5 mr-1.5" />
                  Test connection
                </>
              )}
            </Button>
            <Button
              size="sm"
              onClick={handleAdd}
              disabled={isAdding || !name.trim() || !serverUrl.trim()}
            >
              {isAdding ? 'Adding...' : 'Add server'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
