/**
 * Parse an SSE buffer into events and remaining incomplete data.
 * The SSE format uses "data: {...}\n\n" for events.
 */
export function parseSSEChunk(buffer: string): {
  events: Array<{ type: string; data?: unknown; [key: string]: unknown }>
  remaining: string
} {
  const events: Array<{ type: string; data?: unknown; [key: string]: unknown }> = []
  const lines = buffer.split('\n')
  const remaining = lines.pop() || ''

  for (const line of lines) {
    if (line.startsWith('data: ')) {
      try {
        const event = JSON.parse(line.slice(6))
        events.push(event)
      } catch {
        // Ignore parse errors for partial data
      }
    }
  }

  return { events, remaining }
}
