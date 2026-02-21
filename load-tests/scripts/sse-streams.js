import http from 'k6/http'
import { check, sleep } from 'k6'
import { Rate, Trend } from 'k6/metrics'

/**
 * k6 Load Test: SSE streaming (AI generation)
 *
 * Simulates concurrent SSE connections to test:
 * - DB connection pool saturation
 * - SSE time-to-first-event
 * - Concurrent stream handling
 *
 * NOTE: Full SSE streaming requires xk6-sse extension.
 * This script tests the HTTP POST that starts generation
 * and measures initial response time.
 *
 * Run: k6 run load-tests/scripts/sse-streams.js
 */

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000/api'
const AUTH_TOKEN = __ENV.AUTH_TOKEN || 'load-test-token'

// Custom metrics
const sseStartDuration = new Trend('sse_start_duration')
const errorRate = new Rate('errors')

export const options = {
  scenarios: {
    sse_connections: {
      executor: 'ramping-vus',
      startVUs: 1,
      stages: [
        { duration: '15s', target: 10 },
        { duration: '30s', target: 25 },
        { duration: '30s', target: 50 },
        { duration: '15s', target: 0 },
      ],
    },
  },
  thresholds: {
    sse_start_duration: ['p(95)<2000'], // < 2s to first event
    errors: ['rate<0.01'],
  },
}

const headers = {
  'Content-Type': 'application/json',
  Authorization: `Bearer ${AUTH_TOKEN}`,
}

export default function () {
  // Test the AI generation endpoint's initial response
  // We use stream: false to avoid hanging in k6 (no native SSE support)
  const payload = JSON.stringify({
    prompt: `Load test plot ${Date.now()}`,
    stream: false,
    complexity: 'simple',
    intent: 'build',
  })

  const res = http.post(`${BASE_URL}/ai/generate`, payload, {
    headers,
    timeout: '30s',
  })

  sseStartDuration.add(res.timings.duration)

  check(res, {
    'generate: status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'generate: response has body': (r) => r.body && r.body.length > 0,
  }) || errorRate.add(1)

  // Rate limit safety — don't hammer the LLM
  sleep(2 + Math.random() * 3)
}
