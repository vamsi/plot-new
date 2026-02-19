// =============================================================================
// TASK DETAIL REDIRECT
// Redirects old task detail URLs to the plot page with ?task= query param
// =============================================================================

import { Navigate, useParams } from 'react-router-dom'

export function TaskDetailRedirect() {
  const { plotId, taskId } = useParams<{ plotId: string; taskId: string }>()

  return (
    <Navigate
      to={`/plots/${plotId}?task=${taskId}`}
      replace
    />
  )
}
