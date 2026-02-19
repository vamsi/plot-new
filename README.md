# Plot

AI-powered project planning tool. Describe what you want to accomplish and Plot generates a structured project with tasks, phases, timelines, and budgets — then lets you manage it with board, list, calendar, timeline, and grid views.

## Features

- **AI Generation** — Describe a goal in natural language and get a fully structured project with phases, tasks, dependencies, and time estimates via streaming SSE
- **Multiple Views** — Board (kanban), list, calendar, timeline (Gantt), and grid views with per-view filtering, sorting, and property visibility
- **Custom Properties** — Define custom fields per plot (select, multi-select, text, number, date, checkbox, URL, person) with inline editing across all views
- **AI Chat** — Conversational AI threads at the plot level and per-task for refinement, brainstorming, and content generation
- **AI Attachments** — Generate documents, spreadsheets, checklists, emails, and visuals attached to tasks
- **Collaboration** — Invite collaborators with editor/viewer roles, real-time shared access
- **Public Sharing** — Share plots via public links with optional view restrictions and an explore gallery
- **Integrations** — Connect to Airtable, Notion, and other services via webhook-based event dispatch
- **Rich Text Editor** — TipTap-based editor with slash commands, bubble toolbar, and markdown support for plot overviews
- **Export** — CSV, Markdown, and PDF export

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | Python 3.11, FastAPI, SQLAlchemy 2.0 (async), PostgreSQL 16, Alembic |
| **Frontend** | React 19, TypeScript 5.7, Vite 6, Zustand 5, TailwindCSS 4, Radix UI |
| **AI** | Anthropic Claude / OpenAI (configurable), streaming SSE pipeline |
| **Infrastructure** | Docker, Nginx, Redis, Resend (email) |

## Quick Start

### Prerequisites

- Python 3.11+
- Node.js 20+
- PostgreSQL 16+
- Redis 7+ (optional for caching)

### Option A: Docker Compose (recommended)

```bash
cp backend/.env.example backend/.env
# Edit backend/.env with your LLM API key

docker compose up
```

This starts PostgreSQL, Redis, the backend (port 8000), and the web frontend (port 5173). The database is automatically migrated on startup.

### Option B: Local Development

**1. Database**

```bash
# Start PostgreSQL and Redis (or use Docker for just these)
docker compose up postgres redis -d
```

**2. Backend**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

cp .env.example .env
# Edit .env — at minimum set an LLM API key

python main.py
```

The backend runs at `http://localhost:8000` with hot reload enabled. Alembic migrations run automatically on startup. API docs are available at `/docs` in development mode.

**3. Frontend**

```bash
cd web
npm install
cp .env.example .env

npm run dev
```

The frontend runs at `http://localhost:5173`. Vite proxies `/api` requests to the backend, so no CORS configuration is needed in development.

## Project Structure

```
plot/
├── backend/
│   ├── main.py                 # FastAPI app entry point
│   ├── app/
│   │   ├── core/               # Config, database, auth context
│   │   ├── models/             # SQLAlchemy models
│   │   ├── schemas/            # Pydantic request/response schemas
│   │   ├── endpoints/          # API route handlers
│   │   ├── services/           # Business logic (email, events, titles)
│   │   ├── ai/                 # AI generation engine, agents, prompts
│   │   ├── bgtasks/            # Background task processing
│   │   ├── middlewares/        # Rate limiting
│   │   └── fixtures/           # Seed data (integration providers)
│   ├── alembic/                # Database migrations (16 versions)
│   └── tests/                  # pytest test suite
│
├── web/
│   └── src/
│       ├── components/
│       │   ├── ui/             # shadcn/radix primitives
│       │   ├── plot/           # Plot-level UI (header, toolbar, share)
│       │   ├── plot-views/     # Board, list, calendar, timeline, grid views
│       │   ├── task-detail/    # Task detail panel
│       │   └── outline/        # Plot overview/outline editor
│       ├── pages/              # Route pages
│       ├── stores/             # Zustand state management
│       ├── hooks/              # Custom React hooks
│       ├── lib/                # API client, utilities, export
│       └── types/              # TypeScript type definitions
│
├── docker-compose.yml
└── CLAUDE.md                   # Architecture documentation
```

## Configuration

### Backend Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgresql+asyncpg://postgres:postgres@localhost:5432/plot` | PostgreSQL connection string (asyncpg prefix auto-fixed) |
| `SECRET_KEY` | dev key | **Required in production.** Generate with `python -c "import secrets; print(secrets.token_urlsafe(32))"` |
| `LLM_PROVIDER` | `anthropic` | `"anthropic"` or `"openai"` (OpenAI covers any compatible API) |
| `ANTHROPIC_API_KEY` | — | Anthropic API key (if using `anthropic` provider) |
| `OPENAI_API_KEY` | — | OpenAI API key (if using `openai` provider) |
| `OPENAI_MODEL` | `gpt-4` | Model name for OpenAI-compatible providers |
| `OPENAI_BASE_URL` | — | Custom base URL for OpenAI-compatible APIs (Baseten, Together, etc.) |
| `REDIS_URL` | `redis://localhost:6379/0` | Redis connection for caching |
| `CORS_ORIGINS` | `["http://localhost:3000","http://localhost:5173"]` | JSON array of allowed CORS origins |
| `FRONTEND_URL` | `http://localhost:5173` | Used for links in emails |
| `RESEND_API_KEY` | — | Resend API key for email delivery (codes print to console without it) |
| `STORAGE_BACKEND` | `local` | `"local"` or `"s3"` |
| `RATE_LIMIT_PER_MINUTE` | `60` | Per-user API rate limit |

### Frontend Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE_URL` | `/api` | API base URL. In development, Vite proxies this to the backend. In production, set to the full backend URL. |

## Architecture

### Plot-First Design

Plots are the primary object. There are no workspaces or organizations — users own plots directly.

**Access control** — a user can access a plot if:
1. They created it (`Plot.created_by_id == user.id`)
2. They are an invited collaborator (`PlotCollaborator`)
3. The plot belongs to a space they're a member of

All resource access is enforced via dependency injection. Endpoints use typed dependencies (`PlotDep`, `PlotWriteDep`, `TaskDep`, `TaskWriteDep`, etc.) that automatically validate the access chain.

### API Structure

Flat REST API under `/api` — no workspace prefix, no API version prefix.

```
POST   /api/plots                         # Create plot
GET    /api/plots/{plot_id}               # Get plot
PATCH  /api/plots/{plot_id}               # Update plot
DELETE /api/plots/{plot_id}               # Delete plot

POST   /api/plots/{plot_id}/tasks         # Create task (needs plot context)
GET    /api/tasks/{task_id}               # Get task (globally unique ID)
PATCH  /api/tasks/{task_id}               # Update task

POST   /api/ai/generate                   # Generate plot via AI (SSE)
POST   /api/ai/plots/{plot_id}/chat       # Chat with AI about a plot
POST   /api/ai/threads/{thread_id}/chat   # Chat within a thread
```

Child resources use two URL patterns: nested under parent for list/create (where parent context is needed), direct access by ID for get/update/delete (since UUIDs are globally unique).

### AI Pipeline

The generation engine uses a multi-agent architecture:

1. **Router Agent** — Classifies the goal (complexity, intent, time horizon)
2. **Architect Agent** — Designs the phase structure
3. **Planner Agent** — Generates tasks per phase with dependencies
4. **Enricher Agent** — Adds detailed descriptions, time estimates, and budgets

Generation streams results via SSE so the frontend can show real-time progress. Each agent step emits events (`classification`, `phase`, `task`, `dependency`, `complete`) that the frontend consumes incrementally.

The LLM provider is configurable — set `LLM_PROVIDER=anthropic` or `LLM_PROVIDER=openai` (which covers any OpenAI-compatible API including Baseten, Together, vLLM, etc.).

### Data Model

```
Plot
├── Phase[]                    # Grouped sections (color-coded)
│   └── Task[]                 # Individual work items
│       ├── TaskDependency[]   # Task-to-task dependencies
│       ├── PropertyValue[]    # Custom field values
│       ├── Thread[]           # AI conversation threads
│       │   └── Message[]      # Chat messages
│       └── Attachment[]       # Generated content (docs, spreadsheets, etc.)
│           └── AttachmentVersion[]
├── PropertyDefinition[]       # Custom field schemas
│   └── SelectOption[]         # Options for select/multi-select fields
├── PlotCollaborator[]         # Invited users
└── PlotShare[]                # Public share links
```

### Frontend Architecture

- **State Management** — Zustand stores split by domain (active plot, library, config, collaboration, AI generation)
- **API Client** — Centralized `ApiClient` class in `lib/api.ts` with automatic token refresh, retry logic, and rate limiting. All HTTP goes through this — never raw `fetch()` in components.
- **Views** — Each layout (board, list, calendar, timeline, grid) is a standalone component that receives filtered/sorted tasks from the `useViewManager` hook
- **Rich Text** — TipTap editor with custom extensions for plot overviews, task descriptions, and attachment content
- **File Naming** — Strict kebab-case for all files (`plot-header.tsx`, `use-plot-data.ts`). Only exported symbols are PascalCase.

## Development

### Running Tests

```bash
cd backend
source .venv/bin/activate
pytest
```

### Available Scripts

```bash
# Backend
python main.py                    # Start with hot reload
pytest tests/test_auth.py         # Run specific test file

# Frontend
npm run dev                       # Development server
npm run build                     # Production build (tsc + vite)
npm run lint                      # ESLint
npm run preview                   # Preview production build
```

### Database Migrations

Migrations run automatically on startup. To create a new migration:

```bash
cd backend
source .venv/bin/activate
alembic revision -m "description_of_change"
```

All migrations must be idempotent — check if tables/columns/indexes exist before renaming or altering. See `CLAUDE.md` for PostgreSQL-specific syntax gotchas.

## Deployment

### Docker

```bash
docker compose up --build
```

- Backend: port 8000 (FastAPI + Uvicorn)
- Frontend: port 5173 (Nginx serving static SPA with HTML5 history fallback)
- PostgreSQL: port 5432
- Redis: port 6379

### Production Checklist

- [ ] Set `SECRET_KEY` to a secure random value
- [ ] Set `ENVIRONMENT=production` and `DEBUG=false`
- [ ] Configure `CORS_ORIGINS` to your frontend domain
- [ ] Set `FRONTEND_URL` to your deployed frontend URL
- [ ] Set `RESEND_API_KEY` for email delivery
- [ ] Set your LLM provider credentials (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`)
- [ ] Use a managed PostgreSQL instance with connection pooling
- [ ] Set `STORAGE_BACKEND=s3` with AWS credentials for file uploads

## License

Private repository. All rights reserved.
