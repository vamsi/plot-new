import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

/**
 * k6 Load Test: REST API CRUD operations
 *
 * Simulates typical user workflows:
 * - List plots
 * - Create/delete task cycle
 * - Get plot details
 *
 * Run: k6 run load-tests/scripts/api-crud.js
 * With env: k6 run -e BASE_URL=https://api.staging.example.com load-tests/scripts/api-crud.js
 */

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000/api'
const AUTH_TOKEN = __ENV.AUTH_TOKEN || 'load-test-token'
const PLOT_ID = __ENV.PLOT_ID || ''

// Custom metrics
const errorRate = new Rate('errors')
const plotListDuration = new Trend('plot_list_duration')
const taskCreateDuration = new Trend('task_create_duration')
const taskDeleteDuration = new Trend('task_delete_duration')

export const options = {
  stages: [
    { duration: '30s', target: 10 },  // Ramp up to 10 users
    { duration: '1m', target: 25 },   // Ramp up to 25 users
    { duration: '2m', target: 25 },   // Stay at 25 users
    { duration: '30s', target: 0 },   // Ramp down
  ],
  thresholds: {
    http_req_duration: ['p(95)<300', 'p(99)<800'],
    errors: ['rate<0.005'],           // < 0.5% error rate
    plot_list_duration: ['p(95)<300'],
    task_create_duration: ['p(95)<500'],
  },
}

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${AUTH_TOKEN}`,
}

export default function () {
  // 1. List plots
  const listRes = http.get(`${BASE_URL}/plots?limit=20`, { headers })
  plotListDuration.add(listRes.timings.duration)
  check(listRes, {
    'list plots: status 200': (r) => r.status === 200,
    'list plots: has items': (r) => {
      try { return JSON.parse(r.body).items !== undefined } catch { return false }
    },
  }) || errorRate.add(1)

  sleep(0.5)

  // 2. Get a specific plot (if PLOT_ID is set)
  if (PLOT_ID) {
    const getRes = http.get(`${BASE_URL}/plots/${PLOT_ID}`, { headers })
    check(getRes, {
      'get plot: status 200': (r) => r.status === 200,
    }) || errorRate.add(1)

    sleep(0.3)

    // 3. Create a task on the plot
    const taskPayload = JSON.stringify({
      title: `Load Test Task ${Date.now()}`,
      priority: 'medium',
      status: 'todo',
    })

    const createRes = http.post(`${BASE_URL}/plots/${PLOT_ID}/tasks`, taskPayload, { headers })
    taskCreateDuration.add(createRes.timings.duration)
    const createOk = check(createRes, {
      'create task: status 201': (r) => r.status === 201,
    })

    if (createOk) {
      const taskId = JSON.parse(createRes.body).id
      sleep(0.3)

      // 4. Delete the task we just created
      const deleteRes = http.del(`${BASE_URL}/tasks/${taskId}`, null, { headers })
      taskDeleteDuration.add(deleteRes.timings.duration)
      check(deleteRes, {
        'delete task: status 204': (r) => r.status === 204,
      }) || errorRate.add(1)
    } else {
      errorRate.add(1)
    }
  }

  sleep(1)
}
