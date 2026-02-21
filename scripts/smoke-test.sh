#!/usr/bin/env bash
# =============================================================================
# Post-Deploy Smoke Test
# Validates critical endpoints after deployment. < 60 seconds.
#
# Usage: ./scripts/smoke-test.sh [BASE_URL]
# Example: ./scripts/smoke-test.sh https://api.plot.app
# =============================================================================

set -euo pipefail

BASE_URL="${1:-http://localhost:8000}"
PASS=0
FAIL=0

check() {
  local name="$1"
  local url="$2"
  local expected_status="${3:-200}"

  status=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$url" 2>/dev/null || echo "000")

  if [ "$status" = "$expected_status" ]; then
    echo "  PASS  $name (HTTP $status)"
    PASS=$((PASS + 1))
  else
    echo "  FAIL  $name (expected $expected_status, got $status)"
    FAIL=$((FAIL + 1))
  fi
}

check_json() {
  local name="$1"
  local url="$2"
  local key="$3"

  body=$(curl -s --max-time 10 "$url" 2>/dev/null || echo "{}")
  status=$(curl -s -o /dev/null -w "%{http_code}" --max-time 10 "$url" 2>/dev/null || echo "000")

  if [ "$status" = "200" ] && echo "$body" | grep -q "\"$key\""; then
    echo "  PASS  $name (HTTP $status, has '$key')"
    PASS=$((PASS + 1))
  else
    echo "  FAIL  $name (HTTP $status, missing '$key')"
    FAIL=$((FAIL + 1))
  fi
}

echo ""
echo "Smoke Test: $BASE_URL"
echo "==========================================="

# 1. Health check (liveness)
check_json "Health check" "$BASE_URL/health" "status"

# 2. Deep readiness check
check_json "Readiness (DB + Redis)" "$BASE_URL/health/ready" "checks"

# 3. Auth endpoint rejects empty body (should return 422)
check "Auth rejects empty body" "$BASE_URL/api/auth/send-code" "422"

# 4. Public explore endpoint accessible
check "Public explore gallery" "$BASE_URL/api/public/explore" "200"

# 5. Unauthenticated plot list returns 401
check "Plots requires auth" "$BASE_URL/api/plots" "401"

echo ""
echo "==========================================="
echo "Results: $PASS passed, $FAIL failed"

if [ "$FAIL" -gt 0 ]; then
  echo "SMOKE TEST FAILED"
  exit 1
fi

echo "SMOKE TEST PASSED"
exit 0
