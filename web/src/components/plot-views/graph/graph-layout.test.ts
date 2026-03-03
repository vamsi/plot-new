import { computeGraphLayout, type GraphTaskLike } from './graph-layout'

function task(id: string, overrides: Partial<GraphTaskLike> = {}): GraphTaskLike {
  return { id, status: 'todo', title: `Task ${id}`, ...overrides }
}

describe('computeGraphLayout', () => {
  it('returns empty when no tasks have dependencies', () => {
    const tasks = [task('a'), task('b'), task('c')]
    const result = computeGraphLayout(tasks)

    expect(result.nodes).toHaveLength(0)
    expect(result.edges).toHaveLength(0)
    expect(result.unlinkedTasks).toHaveLength(3)
  })

  it('returns empty when task list is empty', () => {
    const result = computeGraphLayout([])
    expect(result.nodes).toHaveLength(0)
    expect(result.edges).toHaveLength(0)
    expect(result.unlinkedTasks).toHaveLength(0)
  })

  it('partitions linked and unlinked tasks', () => {
    const tasks = [
      task('a', { blocked_by: [{ task_id: 'b' }] }),
      task('b', { blocking: [{ task_id: 'a' }] }),
      task('c'), // unlinked
    ]
    const result = computeGraphLayout(tasks)

    expect(result.nodes).toHaveLength(2)
    expect(result.unlinkedTasks).toHaveLength(1)
    expect(result.unlinkedTasks[0].id).toBe('c')
  })

  it('creates edges from blocked_by relationships', () => {
    const tasks = [
      task('a', { blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a' }] }),
    ]
    const result = computeGraphLayout(tasks)

    expect(result.edges).toHaveLength(1)
    expect(result.edges[0]).toMatchObject({
      id: 'e-a-b',
      source: 'a',
      target: 'b',
      type: 'dependency',
    })
  })

  it('sets edge data.done when dep status is done', () => {
    const tasks = [
      task('a', { blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a', status: 'done' }] }),
    ]
    const result = computeGraphLayout(tasks)
    expect(result.edges[0].data).toEqual({ done: true })
  })

  it('sets edge data.done=false when dep status is not done', () => {
    const tasks = [
      task('a', { blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a', status: 'in_progress' }] }),
    ]
    const result = computeGraphLayout(tasks)
    expect(result.edges[0].data).toEqual({ done: false })
  })

  it('assigns positions to nodes via dagre', () => {
    const tasks = [
      task('a', { blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a' }] }),
    ]
    const result = computeGraphLayout(tasks)

    for (const node of result.nodes) {
      expect(node.position).toBeDefined()
      expect(typeof node.position.x).toBe('number')
      expect(typeof node.position.y).toBe('number')
    }

    // Source (a) should be to the left of target (b) in LR layout
    const nodeA = result.nodes.find(n => n.id === 'a')!
    const nodeB = result.nodes.find(n => n.id === 'b')!
    expect(nodeA.position.x).toBeLessThan(nodeB.position.x)
  })

  it('passes task data through to nodes', () => {
    const tasks = [
      task('a', { priority: 'high', blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a' }] }),
    ]
    const result = computeGraphLayout(tasks)
    const nodeA = result.nodes.find(n => n.id === 'a')!
    expect((nodeA.data as { task: GraphTaskLike }).task.priority).toBe('high')
  })

  it('skips edges where one end is not in the linked set', () => {
    // b references a dependency on x, but x is not in the task list
    const tasks = [
      task('a', { blocking: [{ task_id: 'b' }] }),
      task('b', { blocked_by: [{ task_id: 'a' }, { task_id: 'x' }] }),
    ]
    const result = computeGraphLayout(tasks)

    // Only the a→b edge should exist, not x→b
    expect(result.edges).toHaveLength(1)
    expect(result.edges[0].id).toBe('e-a-b')
  })

  it('handles multiple dependencies per task', () => {
    const tasks = [
      task('a', { blocking: [{ task_id: 'c' }] }),
      task('b', { blocking: [{ task_id: 'c' }] }),
      task('c', { blocked_by: [{ task_id: 'a' }, { task_id: 'b' }] }),
    ]
    const result = computeGraphLayout(tasks)

    expect(result.edges).toHaveLength(2)
    const edgeIds = result.edges.map(e => e.id).sort()
    expect(edgeIds).toEqual(['e-a-c', 'e-b-c'])
  })
})
