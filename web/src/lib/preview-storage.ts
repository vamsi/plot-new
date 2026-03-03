// =============================================================================
// PREVIEW STORAGE — localStorage wrapper for try-before-signup flow
// =============================================================================

const STORAGE_KEY = 'plot_preview:v1'
const EXPIRY_MS = 2 * 60 * 60 * 1000 // 2 hours (matches backend)

interface PreviewData {
  token: string
  plotId: string
  prompt: string
  createdAt: number
}

export function savePreview(data: PreviewData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Silently fail in incognito/quota exceeded
  }
}

export function getPreview(): PreviewData | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null

    const data: PreviewData = JSON.parse(raw)
    // Auto-expire client-side
    if (Date.now() - data.createdAt > EXPIRY_MS) {
      clearPreview()
      return null
    }
    return data
  } catch {
    clearPreview()
    return null
  }
}

export function clearPreview(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Silently fail
  }
}
