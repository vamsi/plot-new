"""Database configuration and session management."""
import logging
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine, async_sessionmaker
from sqlalchemy.pool import NullPool, StaticPool

from app.core.config import settings
from app.models.base import Base

logger = logging.getLogger(__name__)

# Determine if using SQLite
is_sqlite = settings.DATABASE_URL.startswith("sqlite")

# Engine configuration differs between SQLite and PostgreSQL
if is_sqlite:
    # SQLite configuration
    engine = create_async_engine(
        settings.DATABASE_URL,
        echo=settings.DEBUG,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
else:
    # PostgreSQL configuration
    engine = create_async_engine(
        settings.DATABASE_URL,
        echo=settings.DEBUG,
        poolclass=NullPool if settings.ENVIRONMENT == "testing" else None,
        pool_size=settings.DATABASE_POOL_SIZE if settings.ENVIRONMENT != "testing" else None,
        max_overflow=settings.DATABASE_MAX_OVERFLOW if settings.ENVIRONMENT != "testing" else None,
    )

# Create async session factory
async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency to get database session."""
    async with async_session_maker() as session:
        try:
            yield session
        finally:
            await session.close()


async def init_db() -> None:
    """Initialize database — run Alembic migrations to latest revision.

    Works like Django's auto-migrate: on every startup, any pending
    migrations are applied automatically so you never have to run
    a separate migration command.

    Uses Alembic's migration API directly on our existing async connection,
    bypassing env.py (which would try to start a second event loop).
    """
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    from alembic.migration import MigrationContext
    from alembic.runtime.environment import EnvironmentContext

    alembic_cfg = Config("alembic.ini")
    script = ScriptDirectory.from_config(alembic_cfg)

    def _run_migrations(connection):
        # Check current revision
        ctx = MigrationContext.configure(connection)
        current_rev = ctx.get_current_revision()
        head_rev = script.get_current_head()

        if current_rev == head_rev:
            logger.info("Database is up to date (rev %s)", current_rev)
            return

        if current_rev is None:
            # Fresh database — create all tables, then stamp head
            logger.info("Fresh database — creating tables and stamping to head")
            Base.metadata.create_all(bind=connection)
            ctx = MigrationContext.configure(connection)
            ctx.stamp(script, head_rev)
        else:
            # Run pending migrations using EnvironmentContext directly
            logger.info("Migrating database from %s -> %s", current_rev, head_rev)

            def upgrade(rev, context):
                return script._upgrade_revs(head_rev, rev)

            with EnvironmentContext(
                alembic_cfg,
                script,
                fn=upgrade,
                destination_rev=head_rev,
            ) as env_ctx:
                env_ctx.configure(connection=connection, target_metadata=Base.metadata)
                with env_ctx.begin_transaction():
                    env_ctx.run_migrations()

    async with engine.begin() as conn:
        await conn.run_sync(_run_migrations)


async def close_db() -> None:
    """Close database connections."""
    await engine.dispose()
