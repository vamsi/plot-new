// =============================================================================
// TASK DETAIL REDIRECT
// Redirects old task detail URLs to the plan page with ?task= query param
// =============================================================================

import { Navigate, useParams } from 'react-router-dom'

export function TaskDetailRedirect() {
  const { planId, taskId } = useParams<{ planId: string; taskId: string }>()

  return (
    <Navigate
      to={`/plans/${planId}?task=${taskId}`}
      replace
    />
  )
}
