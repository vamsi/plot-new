# Plane - Project Intelligence

This file contains key architectural decisions, patterns, and rules for the Plane project. Claude should reference this when working on the codebase.

## Project Structure

```
plot/
├── backend/          # FastAPI backend (Python)
│   ├── app/
│   │   ├── core/     # Database, auth, workspace context
│   │   ├── endpoints/# API routes
│   │   ├── models/   # SQLAlchemy models
│   │   ├── schemas/  # Pydantic schemas
│   │   └── services/ # Business logic
│   └── main.py       # FastAPI app entry point
│
└── web/              # React frontend (TypeScript)
    └── src/
        ├── components/
        ├── pages/
        ├── providers/ # Context providers (workspace, etc.)
        ├── stores/    # Zustand stores
        ├── lib/       # API client, utilities
        └── types/
```

## Terminology

**"Plan" in this codebase refers to project plans, NOT pricing/subscription plans.**

A Plan is the core domain object representing a user's project or campaign:
- Marketing campaign plans
- Product launch roadmaps
- Event planning documents
- Any structured project with tasks/cards

Plans contain Cards (tasks), which have Threads (AI conversations) and Attachments (generated content).

The workspace subscription tier (free/pro/team/enterprise) is stored in `workspace.settings.tier`. Don't confuse:
- `Plan` model → Project/campaign (the main feature)
- `workspace.settings.tier` → Subscription tier (billing)

## Critical Rule: Workspace-Scoped APIs

**EVERY authenticated API endpoint MUST be scoped to a workspace via URL.**

This is non-negotiable. The workspace context ensures:
1. Data isolation between workspaces
2. Permission validation at the URL level
3. Consistent API patterns
4. No accidental cross-workspace data access

### API URL Structure

All authenticated endpoints are prefixed with `/api/workspaces/{workspace_slug}`. No IDs in query params - all IDs in URL path.

```
# Public (no workspace)
/api/auth/*
/api/users/*

# Workspace management
/api/workspaces/{workspace_slug}

# Plans
/api/workspaces/{workspace_slug}/plans                   # List/Create
/api/workspaces/{workspace_slug}/plans/{plan_id}         # Get/Update/Delete

# Cards (two patterns)
/api/workspaces/{workspace_slug}/plans/{plan_id}/cards   # List/Create (need plan context)
/api/workspaces/{workspace_slug}/cards/{card_id}         # Get/Update/Delete (card_id is unique)

# Threads (two patterns)
/api/workspaces/{workspace_slug}/cards/{card_id}/threads # List/Create (need card context)
/api/workspaces/{workspace_slug}/threads/{thread_id}     # Get/Update/Delete (thread_id is unique)
/api/workspaces/{workspace_slug}/threads/{thread_id}/messages  # Messages in thread
/api/workspaces/{workspace_slug}/threads/{thread_id}/chat      # AI chat

# Attachments (two patterns)
/api/workspaces/{workspace_slug}/cards/{card_id}/attachments     # List/Create (need card context)
/api/workspaces/{workspace_slug}/attachments/{attachment_id}     # Get/Update/Delete (attachment_id is unique)
```

### Two URL Patterns for Child Resources

Resources with globally unique UUIDs use two URL patterns:

- **List/Create** → Nested under parent (need parent context)
  - `/workspaces/{slug}/plans/{plan_id}/cards`
  - `/workspaces/{slug}/cards/{card_id}/threads`
  - `/workspaces/{slug}/cards/{card_id}/attachments`

- **Get/Update/Delete** → Direct access by ID (UUID is unique)
  - `/workspaces/{slug}/cards/{card_id}`
  - `/workspaces/{slug}/threads/{thread_id}`
  - `/workspaces/{slug}/attachments/{attachment_id}`

Validation always joins through the hierarchy to ensure the resource belongs to the workspace.

## Backend Patterns

### Endpoint File Structure

Each resource has a single file with one router:

```
app/endpoints/
├── __init__.py       # Router registration with workspace prefix
├── dependencies.py   # Resource dependencies (PlanDep, CardDep, etc.)
├── plans.py          # Single router for plan endpoints
├── cards.py          # Single router for card endpoints
├── threads.py        # Single router for thread endpoints
├── attachments.py    # Single router for attachment endpoints
├── auth.py           # Public auth endpoints (no workspace)
├── users.py          # User endpoints
└── workspaces.py     # Workspace management
```

### WorkspaceContext Dependency

All workspace-scoped endpoints must use the `WorkspaceContext` dependency:

```python
from app.core.workspace import WorkspaceContext, require_workspace

@router.get("/something")
async def get_something(
    workspace: WorkspaceContext = Depends(require_workspace),
):
    # workspace.workspace_id - UUID of workspace
    # workspace.workspace_slug - slug from URL
    # workspace.user_id - authenticated user's ID
    # workspace.can_write - bool for permission check
    # workspace.require_write() - raises 403 if viewer
    pass
```

### Dependency Injection for Workspace Validation

All workspace-scoped resources use dependency injection for automatic validation. This prevents developers from forgetting to validate that resources belong to the workspace.

**Dependencies** (defined in `app/endpoints/dependencies.py`):

```python
PlanDep / PlanWriteDep        # Auto-validates plan belongs to workspace
CardDep / CardWriteDep        # Auto-validates card -> plan -> workspace
ThreadDep / ThreadWriteDep    # Auto-validates thread -> card -> plan -> workspace
AttachmentDep / AttachmentWriteDep # Auto-validates attachment -> card -> plan -> workspace
```

**Usage Pattern:**

```python
from app.endpoints.dependencies import CardDep, CardWriteDep

# Read-only endpoint - uses CardDep
@router.get("/cards/{card_id}")
async def get_card(card: CardDep):  # Auto-validated
    return card_to_response(card)

# Write endpoint - uses CardWriteDep (auto-checks write permission)
@router.patch("/cards/{card_id}")
async def update_card(
    data: CardUpdate,
    card: CardWriteDep,  # Auto-validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    # card is already validated and write permission checked
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(card, field, value)
    await workspace.db.commit()
    return card_to_response(card)

# Creating child resources - use parent's WriteDep
@router.post("/cards/{card_id}/threads")
async def create_thread(
    data: ThreadCreate,
    card: CardWriteDep,  # Parent validated + write permission
    workspace: WorkspaceContext = Depends(require_workspace),
):
    thread = Thread(card_id=card.id, ...)
    workspace.db.add(thread)
    await workspace.db.commit()
    return thread
```

**Key Benefits:**
- Impossible to forget workspace validation - it's enforced by the type system
- Write permission automatically checked with `*WriteDep` variants
- Join chain validates entire hierarchy (e.g., attachment → card → plan → workspace)
- Returns 404 if resource doesn't exist or doesn't belong to workspace
- No need to manually call helper functions in every endpoint

## Frontend Patterns

### WorkspaceProvider

All authenticated routes are wrapped in `WorkspaceProvider`:

```tsx
// App.tsx routes
<Route path="/:workspaceSlug" element={<WorkspaceProvider />}>
  <Route path="library" element={<LibraryPage />} />
  <Route path="plans/:planId" element={<PlanPage />} />
  {/* ... */}
</Route>
```

### useWorkspace Hook

Components inside workspace routes use the `useWorkspace()` hook:

```tsx
import { useWorkspace } from '@/providers/workspace-provider'

function MyComponent() {
  const { workspaceSlug, workspaceId } = useWorkspace()

  // Use workspaceSlug in API calls
  const plans = await api.getPlans(workspaceSlug)
}
```

### API Client Pattern

All API methods that access workspace resources require `workspaceSlug` as first parameter:

```typescript
// Good - workspace scoped
api.getPlans(workspaceSlug)
api.getCard(workspaceSlug, cardId)
api.getThreads(workspaceSlug, cardId)

// Bad - missing workspace scope
api.getPlans()  // ❌ No workspace context
```

### Store Actions

Zustand store actions also require `workspaceSlug`:

```typescript
// In store
fetchPlans: async (workspaceSlug: string) => {
  const plans = await api.getPlans(workspaceSlug)
  set({ plans })
}

// In component
const { fetchPlans } = usePlanStore()
const { workspaceSlug } = useWorkspace()

useEffect(() => {
  fetchPlans(workspaceSlug)
}, [workspaceSlug])
```

## Adding New Endpoints

When adding a new resource type:

1. **Backend:**
   - Create `app/endpoints/{resource}.py` with a single `router = APIRouter()`
   - Define routes with full paths (e.g., `/things/{thing_id}`)
   - Add dependencies to `app/endpoints/dependencies.py` for workspace validation
   - Use dependency injection (`ThingDep`, `ThingWriteDep`) in endpoints
   - Register in `__init__.py` with prefix `/workspaces/{workspace_slug}`

   ```python
   # dependencies.py - add new dependencies
   async def _get_thing(
       thing_id: UUID = Path(...),
       workspace: WorkspaceContext = Depends(require_workspace),
   ) -> Thing:
       result = await workspace.db.execute(
           select(Thing)
           .join(Parent, Thing.parent_id == Parent.id)
           .where(Thing.id == thing_id, Parent.workspace_id == workspace.workspace_id)
       )
       thing = result.scalar_one_or_none()
       if not thing:
           raise HTTPException(status_code=404, detail="Thing not found")
       return thing

   async def _get_thing_write(...) -> Thing:
       workspace.require_write()
       # ... same query ...

   ThingDep = Annotated[Thing, Depends(_get_thing)]
   ThingWriteDep = Annotated[Thing, Depends(_get_thing_write)]
   ```

   ```python
   # things.py - use dependencies
   from app.endpoints.dependencies import ThingDep, ThingWriteDep

   router = APIRouter()

   @router.get("/things/{thing_id}")
   async def get_thing(thing: ThingDep):  # Auto-validated
       return thing_to_response(thing)

   @router.patch("/things/{thing_id}")
   async def update_thing(
       data: ThingUpdate,
       thing: ThingWriteDep,  # Auto-validated + write permission
       workspace: WorkspaceContext = Depends(require_workspace),
   ):
       # thing is already validated
       ...
   ```

   ```python
   # __init__.py - workspace prefix added once
   router.include_router(things.router, prefix="/workspaces/{workspace_slug}", tags=["things"])
   ```

2. **Frontend:**
   - Add API methods to `lib/api.ts` with `workspaceSlug` parameter
   - Update relevant store to accept `workspaceSlug` in actions
   - Use `useWorkspace()` hook in components

## Common Mistakes to Avoid

1. **Creating endpoints without workspace scope**
   - ❌ `/api/cards/{card_id}`
   - ✅ `/api/workspaces/{workspace_slug}/cards/{card_id}`

2. **Manual validation instead of dependency injection**
   - ❌ `card = await get_card_in_workspace(card_id, workspace)` (manual helper call)
   - ✅ `async def get_card(card: CardDep):` (dependency injection)

3. **Forgetting write permission check**
   - ❌ `card: CardDep` for PATCH/DELETE endpoints
   - ✅ `card: CardWriteDep` for any mutating operation

4. **Frontend API calls without workspaceSlug**
   - ❌ `api.getCard(cardId)`
   - ✅ `api.getCard(workspaceSlug, cardId)`

5. **Using useParams for workspaceSlug in nested routes**
   - ❌ `const { workspaceSlug } = useParams()`
   - ✅ `const { workspaceSlug } = useWorkspace()`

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
