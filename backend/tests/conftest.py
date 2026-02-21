"""Shared test fixtures for backend tests."""
import asyncio
import uuid
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import get_db
from app.models.base import Base
from app.models.user.user import User
from app.models.plot import Plot
from app.models.plot_collaborator import PlotCollaborator
from app.models.enum import CollaboratorRole
from app.core.security import create_access_token

# ---------------------------------------------------------------------------
# Test database URL — derived from the main DATABASE_URL
# ---------------------------------------------------------------------------
TEST_DATABASE_URL = settings.DATABASE_URL.replace("/plot", "/plot_test")


# ---------------------------------------------------------------------------
# Event loop (session-scoped so the engine can be reused across all tests)
# ---------------------------------------------------------------------------

@pytest.fixture(scope="session")
def event_loop():
    """Create a session-scoped event loop for async tests."""
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


# ---------------------------------------------------------------------------
# Database engine & schema management
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture(scope="session")
async def engine():
    """Create a session-scoped async engine and set up / tear down tables."""
    eng = create_async_engine(TEST_DATABASE_URL, poolclass=NullPool)
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield eng
    async with eng.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await eng.dispose()


# ---------------------------------------------------------------------------
# Per-test database session (rolls back after each test)
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def db(engine) -> AsyncGenerator[AsyncSession, None]:
    """Provide a transactional database session that rolls back after each test."""
    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    async with session_factory() as session:
        yield session
        await session.rollback()


# ---------------------------------------------------------------------------
# HTTPX async test client (uses the test db session)
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def client(db: AsyncSession) -> AsyncGenerator[AsyncClient, None]:
    """Create an async HTTP client wired to the FastAPI app with test db."""
    from main import app

    async def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


# ---------------------------------------------------------------------------
# User fixtures
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def test_user(db: AsyncSession) -> User:
    """Create a test user."""
    user = User(
        id=uuid.uuid4(),
        email=f"test-{uuid.uuid4().hex[:8]}@example.com",
        username=f"testuser-{uuid.uuid4().hex[:8]}",
        full_name="Test User",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


@pytest_asyncio.fixture
async def other_user(db: AsyncSession) -> User:
    """Create a second test user for access control tests."""
    user = User(
        id=uuid.uuid4(),
        email=f"other-{uuid.uuid4().hex[:8]}@example.com",
        username=f"otheruser-{uuid.uuid4().hex[:8]}",
        full_name="Other User",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user


# ---------------------------------------------------------------------------
# Plot fixtures
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def test_plot(db: AsyncSession, test_user: User) -> Plot:
    """Create a plot owned by test_user."""
    plot = Plot(
        id=uuid.uuid4(),
        name="Test Plot",
        slug=str(uuid.uuid4()),
        description="A plot for testing",
        created_by_id=test_user.id,
        is_public=False,
        is_template=False,
        total_tasks=0,
        completed_tasks=0,
    )
    db.add(plot)
    await db.commit()
    await db.refresh(plot)
    return plot


# ---------------------------------------------------------------------------
# Collaborator fixture
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture
async def collaborator(
    db: AsyncSession, test_plot: Plot, other_user: User
) -> PlotCollaborator:
    """Add other_user as an EDITOR collaborator on test_plot."""
    collab = PlotCollaborator(
        id=uuid.uuid4(),
        plot_id=test_plot.id,
        user_id=other_user.id,
        email=other_user.email,
        role=CollaboratorRole.EDITOR,
    )
    db.add(collab)
    await db.commit()
    await db.refresh(collab)
    return collab


# ---------------------------------------------------------------------------
# Auth helpers
# ---------------------------------------------------------------------------

def auth_headers(user: User) -> dict:
    """Create Authorization headers with a valid JWT for the given user."""
    token = create_access_token({"sub": str(user.id), "email": user.email})
    return {"Authorization": f"Bearer {token}"}


# ---------------------------------------------------------------------------
# New fixtures for expanded test coverage
# ---------------------------------------------------------------------------

from app.models.phase import Phase
from app.models.task import Task
from app.models.thread import Thread
from app.models.artifact import Artifact
from app.models.plot_share import PlotShare
from app.models.property_definition import PropertyDefinition
from app.models.property_value import PropertyValue
from app.models.select_option import SelectOption
from app.models.enum import TaskStatus, TaskPriority, ArtifactType, PropertyType, MessageRole


@pytest_asyncio.fixture
async def viewer_collaborator(db: AsyncSession, test_plot: Plot, other_user: User) -> PlotCollaborator:
    """Add other_user as a VIEWER collaborator on test_plot."""
    collab = PlotCollaborator(
        id=uuid.uuid4(),
        plot_id=test_plot.id,
        user_id=other_user.id,
        email=other_user.email,
        role=CollaboratorRole.VIEWER,
    )
    db.add(collab)
    await db.commit()
    await db.refresh(collab)
    return collab


@pytest_asyncio.fixture
async def test_phase(db: AsyncSession, test_plot: Plot) -> Phase:
    """Create a phase in test_plot."""
    phase = Phase(
        id=uuid.uuid4(),
        name="Phase 1",
        slug="phase-1",
        color="#3B82F6",
        order=0,
        plot_id=test_plot.id,
    )
    db.add(phase)
    await db.commit()
    await db.refresh(phase)
    return phase


@pytest_asyncio.fixture
async def test_task(db: AsyncSession, test_plot: Plot) -> Task:
    """Create a task in test_plot."""
    task = Task(
        id=uuid.uuid4(),
        title="Test Task",
        description="A test task",
        status=TaskStatus.TODO,
        priority=TaskPriority.MEDIUM,
        order=0,
        plot_id=test_plot.id,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return task


@pytest_asyncio.fixture
async def test_task_with_phase(db: AsyncSession, test_plot: Plot, test_phase: Phase) -> Task:
    """Create a task assigned to test_phase."""
    task = Task(
        id=uuid.uuid4(),
        title="Phased Task",
        description="Task in a phase",
        status=TaskStatus.TODO,
        priority=TaskPriority.HIGH,
        order=0,
        plot_id=test_plot.id,
        phase_id=test_phase.id,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return task


@pytest_asyncio.fixture
async def test_thread(db: AsyncSession, test_task: Task, test_user: User) -> Thread:
    """Create a thread on test_task."""
    thread = Thread(
        id=uuid.uuid4(),
        task_id=test_task.id,
        created_by_id=test_user.id,
        is_active=True,
        is_primary=False,
        model="claude-sonnet",
    )
    db.add(thread)
    await db.commit()
    await db.refresh(thread)
    return thread


@pytest_asyncio.fixture
async def test_artifact(db: AsyncSession, test_task: Task, test_user: User) -> Artifact:
    """Create an artifact on test_task."""
    artifact = Artifact(
        id=uuid.uuid4(),
        title="Test Artifact",
        description="A test artifact",
        artifact_type=ArtifactType.DOCUMENT,
        content={"text": "Test content"},
        task_id=test_task.id,
        created_by_id=test_user.id,
    )
    db.add(artifact)
    await db.commit()
    await db.refresh(artifact)
    return artifact


@pytest_asyncio.fixture
async def test_share(db: AsyncSession, test_plot: Plot, test_user: User) -> PlotShare:
    """Create a share link for test_plot."""
    share = PlotShare(
        id=uuid.uuid4(),
        plot_id=test_plot.id,
        token=str(uuid.uuid4()),
        is_active=True,
        is_listed=False,
        allowed_views=[],
        created_by_id=test_user.id,
    )
    db.add(share)
    await db.commit()
    await db.refresh(share)
    return share


@pytest_asyncio.fixture
async def third_user(db: AsyncSession) -> User:
    """Create a third user for multi-user access control tests."""
    user = User(
        id=uuid.uuid4(),
        email=f"third-{uuid.uuid4().hex[:8]}@example.com",
        username=f"thirduser-{uuid.uuid4().hex[:8]}",
        full_name="Third User",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return user
