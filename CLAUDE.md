# Plane - Project Intelligence

This file contains key architectural decisions, patterns, and rules for the Plane project. Claude should reference this when working on the codebase.

## Project Structure

```
plot/
├── backend/          # FastAPI backend (Python)
│   ├── app/
│   │   ├── core/     # Database, auth context, (legacy workspace context)
│   │   ├── endpoints/# API routes
│   │   ├── models/   # SQLAlchemy models
│   │   ├── schemas/  # Pydantic schemas
│   │   ├── services/ # Business logic
│   │   └── ai/       # AI generation engine + endpoints
│   └── main.py       # FastAPI app entry point
│
└── web/              # React frontend (TypeScript)
    └── src/
        ├── components/   # kebab-case files (see naming rules below)
        │   ├── ui/           # shadcn primitives (lowercase: button.tsx, dialog.tsx)
        │   ├── task-detail/  # Task detail components + barrel index.ts
        │   ├── plot-views/   # Layout views (board, list, etc.) + barrel index.ts
        │   │   └── shared/   # Shared types, utils, constants for views
        │   └── plot/         # Plot-level UI (header, toolbar, etc.) + barrel index.ts
        ├── pages/        # kebab-case (home-page.tsx, plot-page.tsx)
        │   └── public/   # Public/unauthenticated pages
        ├── providers/    # Auth guard
        ├── stores/       # Zustand stores (kebab-case: plot-store.ts)
        ├── hooks/        # Custom hooks (kebab-case: use-plot-data.ts, use-view-manager.ts)
        ├── lib/          # API client, utilities (lowercase: api.ts, utils.ts)
        └── types/
```

## Terminology

**"Plot" is the core domain entity — a user's project or campaign.**

A Plot represents:
- Marketing campaign plots
- Product launch roadmaps
- Event planning documents
- Any structured project with tasks

Plots contain Tasks, which have Threads (AI conversations) and Artifacts (generated content).

**Always use "Artifact" — never "deliverable".** All user-facing text, comments, variable names, and component names must use "artifact" / "artifacts". The old term "deliverable" has been fully removed from the codebase.

## Architecture: Plot-First

Plots are the primary object. Users own plots directly. There is no workspace requirement — plots exist independently.

**Access control:** A user can access a plot if ANY of:
1. `Plot.created_by_id == user.id` (they own it)
2. `PlotCollaborator(plot_id, user_id)` exists (they're invited)
3. `Plot.workspace_id IS NOT NULL` AND user is a member of that workspace/space

**Write access:** owner, EDITOR collaborator, or space member with write role.

**Future Spaces feature:** When team grouping is needed, create a new `Space` model with a `space_plot` join table. Do NOT rename the existing workspace model — create fresh.

## API URL Structure

All authenticated endpoints use flat paths — no workspace prefix. All IDs in URL path, not query params.

```
# Public
/api/auth/*
/api/users/*

# Plots
/api/plots                              # List/Create
/api/plots/shared                       # List shared-with-me plots
/api/plots/{plot_id}                    # Get/Update/Delete
/api/plots/{plot_id}/duplicate          # Duplicate

# Tasks
/api/plots/{plot_id}/tasks              # List/Create (need plot context)
/api/tasks/{task_id}                    # Get/Update/Delete (task_id is unique)

# Phases
/api/plots/{plot_id}/phases             # List/Create
/api/phases/{phase_id}                  # Get/Update/Delete

# Threads
/api/tasks/{task_id}/threads            # List/Create (need task context)
/api/plots/{plot_id}/threads            # List/Create plot-level threads
/api/threads/{thread_id}               # Get/Update/Delete
/api/threads/{thread_id}/messages      # Messages in thread
/api/threads/{thread_id}/chat          # AI chat

# Artifacts
/api/tasks/{task_id}/artifacts         # List/Create
/api/artifacts/{artifact_id}           # Get/Update/Delete

# Collaborators & Sharing
/api/plots/{plot_id}/collaborators     # List/Add/Remove
/api/plots/{plot_id}/share             # Get/Create/Delete share link

# AI
/api/ai/generate                       # AI plot generation (SSE)
/api/ai/plots/{plot_id}/update         # AI plot update
/api/ai/plots/{plot_id}/chat           # AI plot chat
/api/ai/tasks/{task_id}/artifact             # AI artifact generation
/api/ai/threads/{thread_id}/chat       # AI thread chat
```

### Two URL Patterns for Child Resources

Resources with globally unique UUIDs use two URL patterns:

- **List/Create** → Nested under parent (need parent context)
  - `/plots/{plot_id}/tasks`
  - `/tasks/{task_id}/threads`
  - `/tasks/{task_id}/artifacts`

- **Get/Update/Delete** → Direct access by ID (UUID is unique)
  - `/tasks/{task_id}`
  - `/threads/{thread_id}`
  - `/artifacts/{artifact_id}`

## Backend Patterns

### Endpoint File Structure

Each resource has a single file with one router:

```
app/endpoints/
├── __init__.py       # Router registration (no workspace prefix)
├── dependencies.py   # Resource dependencies with plot-access filters
├── plots.py
├── tasks.py
├── threads.py
├── artifacts.py
├── phases.py
├── collaborators.py
├── auth.py           # Public auth endpoints
├── users.py
└── workspaces.py     # Legacy workspace management
```

### AuthContext Dependency

All authenticated endpoints use the `AuthContext` dependency (replaces the old WorkspaceContext):

```python
from app.core.auth_context import AuthContext, require_auth

@router.get("/plots")
async def list_plots(
    auth: AuthContext = Depends(require_auth),
):
    # auth.user - the authenticated User model
    # auth.user_id - UUID shortcut
    # auth.db - async database session
    pass
```

### Plot-Access Filter Pattern

All resource dependencies use plot-access filters to validate that the authenticated user can access the resource. Defined in `app/endpoints/dependencies.py`:

```python
def _plot_access_filter(user_id: UUID) -> list:
    """User is owner OR collaborator OR space member."""
    return [or_(
        Plot.created_by_id == user_id,
        Plot.id.in_(select(PlotCollaborator.plot_id).where(PlotCollaborator.user_id == user_id)),
        and_(
            Plot.workspace_id.isnot(None),
            Plot.workspace_id.in_(
                select(UserWorkspace.workspace_id).where(UserWorkspace.user_id == user_id)
            ),
        ),
    )]

def _plot_write_filter(user_id: UUID) -> list:
    """Same but requires EDITOR collab role or space write role."""
    ...
```

### Dependency Injection for Access Validation

All resources use dependency injection for automatic access validation:

```python
PlotDep / PlotWriteDep        # Auto-validates user can access plot
PhaseDep / PhaseWriteDep      # Auto-validates phase -> plot access
TaskDep / TaskWriteDep        # Auto-validates task -> plot access
ThreadDep / ThreadWriteDep    # Auto-validates thread -> task -> plot access
ArtifactDep / ArtifactWriteDep     # Auto-validates artifact -> task -> plot access
```

**Usage Pattern:**

```python
from app.endpoints.dependencies import TaskDep, TaskWriteDep

# Read-only endpoint
@router.get("/tasks/{task_id}")
async def get_task(task: TaskDep):  # Auto-validated
    return task_to_response(task)

# Write endpoint
@router.patch("/tasks/{task_id}")
async def update_task(
    data: TaskUpdate,
    task: TaskWriteDep,  # Auto-validated + write permission
    auth: AuthContext = Depends(require_auth),
):
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(task, field, value)
    await auth.db.commit()
    return task_to_response(task)

# Creating child resources
@router.post("/tasks/{task_id}/threads")
async def create_thread(
    data: ThreadCreate,
    task: TaskWriteDep,
    auth: AuthContext = Depends(require_auth),
):
    thread = Thread(task_id=task.id, ...)
    auth.db.add(thread)
    await auth.db.commit()
    return thread
```

**Key Benefits:**
- Impossible to forget access validation — enforced by the type system
- Write permission automatically checked with `*WriteDep` variants
- Join chain validates entire hierarchy (e.g., artifact -> task -> plot -> owner/collaborator check)
- Returns 404 if resource doesn't exist or user doesn't have access

## Frontend Patterns

### File Naming Convention

**All frontend files use kebab-case.** This is strictly enforced.

| Directory | Convention | Examples |
|-----------|-----------|----------|
| `components/` | **kebab-case** | `agent-sidecar.tsx`, `error-boundary.tsx` |
| `components/ui/` | **lowercase** (shadcn convention) | `button.tsx`, `dialog.tsx`, `dropdown-menu.tsx` |
| `pages/` | **kebab-case** | `plot-page.tsx`, `home-page.tsx` |
| `hooks/` | **kebab-case** | `use-plot-data.ts`, `use-view-manager.ts` |
| `stores/` | **kebab-case** | `plot-store.ts`, `auth-store.ts` |
| `lib/` | **lowercase** | `api.ts`, `utils.ts` |
| `types/` | **lowercase** | `index.ts` |

**Rules:**
- **NEVER use PascalCase or camelCase for file names.** Only the exported component/function names are PascalCase (e.g., `export function PlotHeader` inside `plot-header.tsx`).
- New component files → `kebab-case.tsx`
- New hook files → `use-{name}.ts` (kebab-case with `use-` prefix)
- New page files → `{name}-page.tsx`
- Barrel exports use `index.ts` in each component subdirectory

### Component Organization

Components are grouped by feature domain with barrel `index.ts` files:

```
components/
├── task-detail/          # Task detail feature
│   ├── index.ts          # Barrel: exports TaskDetails, ArtifactGrid, InlineTaskDetail
│   ├── task-details.tsx
│   ├── inline-task-detail.tsx
│   ├── artifact-grid.tsx
│   ├── artifact-editor-modal.tsx
│   └── markdown-message.tsx
├── plot-views/           # Plot layout views
│   ├── index.ts          # Barrel: exports BoardView, ListView, etc.
│   ├── board-view.tsx
│   ├── list-view.tsx
│   ├── calendar-view.tsx
│   ├── timeline-view.tsx
│   ├── grid-view.tsx
│   ├── create-task-dialog.tsx
│   └── shared/           # Shared view utilities
│       ├── index.ts
│       ├── types.ts
│       ├── constants.ts
│       ├── utils.ts
│       └── property-editors.tsx
├── plot/                 # Plot-level UI
│   ├── index.ts          # Barrel: exports PlotHeader, ViewTabs, ViewToolbar, etc.
│   ├── plot-header.tsx   # Header with plot-level actions (Artifacts, Insights, Generate, Export, Archive, Settings, Share)
│   ├── view-tabs.tsx
│   ├── share-dialog.tsx
│   ├── insights-panel.tsx
│   └── trash-drawer.tsx  # Archive drawer for deleted tasks
├── outline/              # Outline view components
│   ├── index.ts
│   ├── outline-view.tsx
│   ├── outline-artifacts.tsx  # Artifact gallery in outline (was outline-deliverables)
│   └── ...
├── plan-brief/           # Public shared plan brief
│   ├── index.ts
│   ├── brief-artifacts.tsx    # Artifact gallery in public brief (was brief-deliverables)
│   └── ...
├── ui/                   # shadcn/radix primitives (don't modify unless necessary)
├── artifacts-gallery-dialog.tsx  # Full-screen modal to browse all plot artifacts
├── agent-sidecar.tsx     # AI agent panel (left sidebar in PlotPage)
├── kit-ready-view.tsx    # Execution kit landing after generation (with clickable artifact previews)
├── app-layout.tsx        # Authenticated app shell
├── app-sidebar.tsx       # Navigation sidebar
├── icons.tsx             # All custom SVG icons
└── ...
```

**Import rules:**
- External consumers import from barrel `index.ts`: `import { TaskDetails } from '@/components/task-detail'`
- Internal siblings use relative paths: `import { MarkdownMessage } from './markdown-message'`
- Cross-domain components use absolute paths: `import { MarkdownMessage } from '@/components/task-detail/markdown-message'`

### Key Components

| Component | File | Purpose |
|-----------|------|---------|
| `AgentSidecar` | `agent-sidecar.tsx` | Left sidebar AI chat panel in PlotPage. Handles plot-level and task-level threads. |
| `InlineTaskDetail` | `task-detail/inline-task-detail.tsx` | Task detail view rendered inline in PlotPage (replaces main view area). |
| `TaskDetails` | `task-detail/task-details.tsx` | The actual task content: title, properties, description, artifacts, checklist. |
| `ArtifactGrid` | `task-detail/artifact-grid.tsx` | Grid of artifact tiles with mini previews and editor modal. |
| `ArtifactsGalleryDialog` | `artifacts-gallery-dialog.tsx` | Full-screen modal to browse, filter, and open all artifacts across a plot. |
| `PlotPage` | `pages/plot-page.tsx` | Main plot workspace. Orchestrates agent sidebar, views, and inline task detail. |

### Adding New Components

1. **Create file** in the appropriate feature directory using kebab-case
2. **Export** the component with PascalCase name: `export function MyComponent() {}`
3. **Add to barrel** `index.ts` if the component is used outside its directory
4. **Never create standalone files** that duplicate existing functionality — check first

### AuthGuard

All authenticated routes are wrapped in `AuthGuard` (in `providers/auth-guard.tsx`):

```tsx
// App.tsx routes
<Route element={<AuthGuard />}>
  <Route path="/library" element={<LibraryPage />} />
  <Route path="/plots/:plotId" element={<PlotPage />} />
  <Route path="/new" element={<NewPlotPage />} />
  <Route path="/generating" element={<GeneratingPage />} />
  <Route path="/templates" element={<TemplatesPage />} />
</Route>
```

### Frontend Route Structure

```
/                                    # Welcome (public)
/login, /signup                      # Auth (public)
/onboarding                          # Profile setup (no workspace creation)
/library                             # All user's plots
/new                                 # Create plot
/generating                          # AI generation in progress
/plots/:plotId                       # Plot detail
/plots/:plotId/generating            # Plot AI generation
/plots/:plotId/tasks/:taskId         # Task detail redirect
/templates                           # Templates
```

### API Client Pattern

API methods use direct resource IDs — no workspace slug:

```typescript
// Plots
api.getPlots()
api.getPlot(plotId)
api.createPlot(data)
api.deletePlot(plotId)

// Tasks
api.getTasks(plotId)
api.getTask(taskId)
api.updateTask(taskId, data)

// Threads
api.getThreads(taskId)
api.createThread(taskId)
api.getMessages(threadId)

// AI
api.generatePlotAI(request, onEvent)
api.chatAI(threadId, data)
```

### Store Actions

Zustand store actions take direct resource IDs:

```typescript
// In store
fetchPlots: async (opts) => {
  const plots = await api.getPlots(opts)
  set({ plots })
}

// In component
const { fetchPlots } = usePlotStore()

useEffect(() => {
  fetchPlots({ limit: 50 })
}, [])
```

## Adding New Endpoints

When adding a new resource type:

1. **Backend:**
   - Create `app/endpoints/{resource}.py` with a single `router = APIRouter()`
   - Add dependencies to `app/endpoints/dependencies.py` using plot-access filters
   - Use dependency injection (`ThingDep`, `ThingWriteDep`) in endpoints
   - Register in `__init__.py` (no workspace prefix)

   ```python
   # dependencies.py
   async def _get_thing(
       thing_id: UUID = Path(...),
       auth: AuthContext = Depends(require_auth),
   ) -> Thing:
       result = await auth.db.execute(
           select(Thing)
           .join(Parent, Thing.parent_id == Parent.id)
           .join(Plot, Parent.plot_id == Plot.id)
           .where(Thing.id == thing_id, *_plot_access_filter(auth.user_id))
       )
       thing = result.scalar_one_or_none()
       if not thing:
           raise HTTPException(status_code=404, detail="Thing not found")
       return thing

   ThingDep = Annotated[Thing, Depends(_get_thing)]
   ThingWriteDep = Annotated[Thing, Depends(_get_thing_write)]
   ```

   ```python
   # __init__.py - no workspace prefix
   router.include_router(things.router, tags=["things"])
   ```

2. **Frontend:**
   - Add API methods to `lib/api.ts` with direct resource IDs
   - Update relevant store actions (no workspace slug)
   - New component files must use **kebab-case** (e.g., `my-component.tsx`)
   - Add to barrel `index.ts` if used outside the directory

## Common Mistakes to Avoid

1. **Adding workspace prefix to new endpoints**
   - The app uses plot-first architecture. No workspace scoping.

2. **Manual validation instead of dependency injection**
   - Use `TaskDep`/`TaskWriteDep`, not manual helper calls

3. **Forgetting write permission check**
   - Use `*WriteDep` for PATCH/DELETE/POST endpoints

4. **Using workspace context in new code**
   - Use `AuthContext` from `app.core.auth_context`, not `WorkspaceContext`

5. **Using PascalCase or camelCase for file names**
   - All frontend files use **kebab-case**: `my-component.tsx`, not `MyComponent.tsx`
   - Only the exported symbols are PascalCase

6. **Creating duplicate components**
   - Check existing components before creating new ones. Use barrel imports to discover what exists.
   - The `agent-sidecar.tsx` is the active AI panel — there is no separate AgentPanel component.

7. **Leaving dead code / unused files**
   - Remove files that are no longer imported anywhere. Don't leave stale components around.

8. **Hardcoding or overriding LLM models**
   - NEVER pass a specific model to `LLMClient()` unless the code already does so. The default model is configured via `LLMClient` and should not be overridden.
   - Do not swap models for performance optimization (e.g., replacing Sonnet with Haiku). Model selection is an explicit user decision.
   - Only use `ANTHROPIC_FAST_MODEL` where the existing code already uses it (e.g., phase proposals via Haiku).

9. **Using "deliverable" instead of "artifact"**
   - The term "deliverable" has been fully removed. Always use "artifact" / "artifacts" in code, UI labels, comments, and prompts.

10. **Raw `fetch()` or `localStorage` token access in components/hooks**
   - NEVER use raw `fetch()`, manual URL construction, or direct `localStorage` token retrieval in React components, hooks, or pages. All HTTP calls and auth handling must go through the `api` service (`@/lib/api`).
   - If a special behavior is needed (e.g., `keepalive: true` for page-unload saves, SSE streaming), add a dedicated method to `ApiClient` in `lib/api.ts` and call that from the component.
   - This keeps auth logic, base URL, error handling, and token refresh centralized in one place.

## Alembic Migration Rules

Migrations run on **PostgreSQL** via async SQLAlchemy. Follow these rules:

### Idempotent Migrations

The initial migration (`0001`) uses `Base.metadata.create_all()` with **current** model definitions. This means databases created after code changes already have the new schema. All rename/alter migrations **must be idempotent** — check if the old name exists before renaming.

```python
from sqlalchemy import inspect, text

def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()

def _column_exists(conn, table: str, column: str) -> bool:
    return column in [c["name"] for c in inspect(conn).get_columns(table)]

def _enum_type_exists(conn, enum_name: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_type WHERE typname = :name"
    ), {"name": enum_name})
    return result.scalar() is not None

def _enum_label_exists(conn, enum_name: str, label: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid "
        "WHERE t.typname = :enum_name AND e.enumlabel = :label"
    ), {"enum_name": enum_name, "label": label})
    return result.scalar() is not None

def _constraint_exists(conn, table: str, constraint: str) -> bool:
    result = conn.execute(text(
        "SELECT 1 FROM information_schema.table_constraints "
        "WHERE table_name = :table AND constraint_name = :constraint"
    ), {"table": table, "constraint": constraint})
    return result.scalar() is not None
```

### PostgreSQL Syntax Gotchas

- `ALTER INDEX IF EXISTS ... RENAME TO ...` — works
- `ALTER TABLE ... RENAME CONSTRAINT IF EXISTS ...` — **does NOT work** in PostgreSQL. Use a Python-side `_constraint_exists()` check instead.
- `ALTER TYPE ... RENAME VALUE ...` — no `IF EXISTS` support. Use `_enum_label_exists()` check.
- `ALTER TYPE ... RENAME TO ...` — no `IF EXISTS` support. Use `_enum_type_exists()` check.
- Always use `sqlalchemy.text()` for raw queries with parameters — never use f-strings or `op.inline_literal()` with `conn.execute()`.

### Migration Template

```python
def upgrade() -> None:
    conn = op.get_bind()
    # Always guard renames with existence checks
    if _table_exists(conn, 'old_name'):
        op.rename_table('old_name', 'new_name')
```

## Tech Stack

- **Backend:** FastAPI, SQLAlchemy (async), PostgreSQL, Alembic
- **Frontend:** React, TypeScript, Vite, Zustand, TailwindCSS, Radix UI
- **Auth:** Passwordless (email code), JWT tokens
