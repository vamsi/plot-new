// =============================================================================
// PREVIEW STORAGE — localStorage wrapper for try-before-signup flow
// =============================================================================

const STORAGE_KEY = 'plot_preview'
const EXPIRY_MS = 2 * 60 * 60 * 1000 // 2 hours (matches backend)

interface PreviewData {
  token: string
  plotId: string
  prompt: string
  createdAt: number
}

export function savePreview(data: PreviewData): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

export function getPreview(): PreviewData | null {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return null

  try {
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
  localStorage.removeItem(STORAGE_KEY)
}
