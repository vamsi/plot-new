import { HighlightStore } from './graph-highlight-store'

function makeTasks(deps: [string, string][]) {
  const ids = new Set<string>()
  for (const [a, b] of deps) { ids.add(a); ids.add(b) }
  return Array.from(ids).map(id => ({
    id,
    blocked_by: deps
      .filter(([, target]) => target === id)
      .map(([source]) => ({ task_id: source })),
  }))
}

describe('HighlightStore', () => {
  it('starts with no highlight', () => {
    const store = new HighlightStore()
    store.setTasks(makeTasks([['a', 'b']]))
    expect(store.getNodeState('a')).toBe('normal')
    expect(store.getNodeState('b')).toBe('normal')
    expect(store.getHasActiveHighlight()).toBe(false)
    expect(store.getSelectedId()).toBe(null)
  })

  describe('direct mode', () => {
    it('highlights direct upstream/downstream on hover', () => {
      const store = new HighlightStore()
      // a → b → c  (a blocks b, b blocks c)
      store.setTasks(makeTasks([['a', 'b'], ['b', 'c']]))

      store.setHovered('b')
      expect(store.getNodeState('b')).toBe('active')
      expect(store.getNodeState('a')).toBe('upstream')
      expect(store.getNodeState('c')).toBe('downstream')
      expect(store.getHasActiveHighlight()).toBe(true)
    })

    it('dims unrelated nodes', () => {
      const store = new HighlightStore()
      // a → b, c is standalone
      store.setTasks([
        { id: 'a', blocked_by: [] },
        { id: 'b', blocked_by: [{ task_id: 'a' }] },
        { id: 'c', blocked_by: [] },
      ])

      store.setHovered('b')
      expect(store.getNodeState('c')).toBe('dimmed')
    })

    it('does NOT traverse transitive deps in direct mode', () => {
      const store = new HighlightStore()
      // a → b → c
      store.setTasks(makeTasks([['a', 'b'], ['b', 'c']]))

      store.setHovered('c')
      // Only b is direct upstream of c; a is transitive
      expect(store.getNodeState('b')).toBe('upstream')
      expect(store.getNodeState('a')).toBe('dimmed')
    })
  })

  describe('chain mode', () => {
    it('traverses full upstream/downstream chains', () => {
      const store = new HighlightStore()
      // a → b → c → d
      store.setTasks(makeTasks([['a', 'b'], ['b', 'c'], ['c', 'd']]))
      store.setHighlightMode('chain')

      store.setHovered('b')
      expect(store.getNodeState('b')).toBe('active')
      expect(store.getNodeState('a')).toBe('upstream')
      expect(store.getNodeState('c')).toBe('downstream')
      expect(store.getNodeState('d')).toBe('downstream')
    })

    it('handles diamond dependencies', () => {
      const store = new HighlightStore()
      // a → b, a → c, b → d, c → d
      store.setTasks(makeTasks([['a', 'b'], ['a', 'c'], ['b', 'd'], ['c', 'd']]))
      store.setHighlightMode('chain')

      store.setHovered('a')
      expect(store.getNodeState('a')).toBe('active')
      expect(store.getNodeState('b')).toBe('downstream')
      expect(store.getNodeState('c')).toBe('downstream')
      expect(store.getNodeState('d')).toBe('downstream')
    })
  })

  describe('edge highlights', () => {
    it('marks upstream edges correctly', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      store.setHovered('b')
      expect(store.getEdgeState('e-a-b')).toBe('upstream')
    })

    it('marks downstream edges correctly', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      store.setHovered('a')
      expect(store.getEdgeState('e-a-b')).toBe('downstream')
    })

    it('dims unrelated edges', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b'], ['c', 'd']]))

      store.setHovered('a')
      expect(store.getEdgeState('e-c-d')).toBe('dimmed')
    })
  })

  describe('selection', () => {
    it('overrides hover when selected', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b'], ['b', 'c']]))

      store.setSelected('a')
      store.setHovered('c')
      // Selection takes precedence
      expect(store.getNodeState('a')).toBe('active')
      expect(store.getNodeState('b')).toBe('downstream')
      expect(store.getSelectedId()).toBe('a')
    })

    it('toggles off when same id is selected twice', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      store.setSelected('a')
      expect(store.getSelectedId()).toBe('a')

      store.setSelected('a')
      expect(store.getSelectedId()).toBe(null)
      expect(store.getHasActiveHighlight()).toBe(false)
    })
  })

  describe('subscription', () => {
    it('notifies listeners on state changes', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      const listener = vi.fn()
      store.subscribe(listener)

      store.setHovered('a')
      expect(listener).toHaveBeenCalled()
    })

    it('stops notifying after unsubscribe', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      const listener = vi.fn()
      const unsub = store.subscribe(listener)
      unsub()

      store.setHovered('a')
      expect(listener).not.toHaveBeenCalled()
    })

    it('skips notification when value does not change', () => {
      const store = new HighlightStore()
      store.setTasks(makeTasks([['a', 'b']]))

      const listener = vi.fn()
      store.subscribe(listener)

      store.setHovered('a')
      listener.mockClear()

      // Same hover again — no-op
      store.setHovered('a')
      expect(listener).not.toHaveBeenCalled()
    })
  })
})
