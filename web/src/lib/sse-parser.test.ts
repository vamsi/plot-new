import { parseSSEChunk } from '@/lib/sse-parser'

describe('parseSSEChunk', () => {
  it('parses a complete data line correctly', () => {
    const buffer = 'data: {"type":"status","message":"Working..."}\n'
    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({ type: 'status', message: 'Working...' })
    expect(remaining).toBe('')
  })

  it('parses multiple events in one chunk', () => {
    const buffer = [
      'data: {"type":"status","message":"Step 1"}',
      'data: {"type":"grouping_option","data":{"id":"p1","label":"Group 1"}}',
      'data: {"type":"complete","data":{"plot_id":"plot-1"}}',
      '',
    ].join('\n')

    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(3)
    expect(events[0]).toEqual({ type: 'status', message: 'Step 1' })
    expect(events[1]).toEqual({ type: 'grouping_option', data: { id: 'p1', label: 'Group 1' } })
    expect(events[2]).toEqual({ type: 'complete', data: { plot_id: 'plot-1' } })
    expect(remaining).toBe('')
  })

  it('preserves incomplete last line in remaining', () => {
    const buffer = 'data: {"type":"status","message":"done"}\ndata: {"type":"gro'
    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({ type: 'status', message: 'done' })
    expect(remaining).toBe('data: {"type":"gro')
  })

  it('ignores non-data lines (comments like :keepalive)', () => {
    const buffer = ':keepalive\ndata: {"type":"status","message":"ok"}\n: another comment\n'
    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({ type: 'status', message: 'ok' })
    expect(remaining).toBe('')
  })

  it('skips malformed JSON without throwing', () => {
    const buffer = 'data: {not valid json}\ndata: {"type":"valid"}\n'
    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({ type: 'valid' })
    expect(remaining).toBe('')
  })

  it('returns empty events for empty buffer', () => {
    const { events, remaining } = parseSSEChunk('')
    expect(events).toHaveLength(0)
    expect(remaining).toBe('')
  })

  it('handles data with nested JSON objects', () => {
    const nested = {
      type: 'classification',
      data: {
        intent: 'campaign',
        complexity: 'medium',
        title: 'Q1 Launch',
        summary: 'A marketing campaign',
        task_target: 12,
        group_target: 3,
        assumptions: ['Budget is $10k', 'Team of 5'],
      },
    }
    const buffer = `data: ${JSON.stringify(nested)}\n`
    const { events, remaining } = parseSSEChunk(buffer)

    expect(events).toHaveLength(1)
    expect(events[0]).toEqual(nested)
    expect(remaining).toBe('')
  })

  it('handles buffer with only newlines', () => {
    const { events, remaining } = parseSSEChunk('\n\n\n')
    expect(events).toHaveLength(0)
    expect(remaining).toBe('')
  })

  it('handles data lines with extra whitespace after prefix', () => {
    // The SSE spec uses "data: " (with space) - this tests that format
    const buffer = 'data: {"type":"test"}\n'
    const { events } = parseSSEChunk(buffer)
    expect(events).toHaveLength(1)
    expect(events[0].type).toBe('test')
  })

  it('handles event with empty data object', () => {
    const buffer = 'data: {"type":"heartbeat"}\n'
    const { events } = parseSSEChunk(buffer)
    expect(events).toHaveLength(1)
    expect(events[0]).toEqual({ type: 'heartbeat' })
  })
})
