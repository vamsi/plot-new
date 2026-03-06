#!/usr/bin/env python3
"""
Plot Backend Management CLI
============================
Django-style management commands for the Plot backend.

Usage:
    python manage.py runserver
    python manage.py db migrate
    python manage.py db makemigrations -m "add foo table"
    python manage.py db status
    python manage.py db history
    python manage.py db rollback -1
    python manage.py shell
    python manage.py show-config
    python manage.py grant-credits user@example.com 1000
    python manage.py reap-jobs
    python manage.py cleanup-previews
    python manage.py seed
    python manage.py create-user
"""

import typer

app = typer.Typer(
    name="manage",
    help="Plot backend management CLI.",
    no_args_is_help=True,
)

# ── Database subcommands ─────────────────────────────────────────────────────

db_app = typer.Typer(help="Database and migration operations.", no_args_is_help=True)
app.add_typer(db_app, name="db")


@db_app.command("migrate")
def db_migrate():
    """Run all pending migrations (alembic upgrade head)."""
    from alembic.config import Config
    from alembic import command

    alembic_cfg = Config("alembic.ini")
    command.upgrade(alembic_cfg, "head")
    typer.echo("Migrations applied.")


@db_app.command("makemigrations")
def db_makemigrations(
    message: str = typer.Option(..., "-m", "--message", help="Migration message"),
):
    """Auto-generate a new migration from model changes."""
    from alembic.config import Config
    from alembic import command

    alembic_cfg = Config("alembic.ini")
    command.revision(alembic_cfg, autogenerate=True, message=message)
    typer.echo("Migration created.")


@db_app.command("status")
def db_status():
    """Show current migration revision."""
    from alembic.config import Config
    from alembic import command

    alembic_cfg = Config("alembic.ini")
    command.current(alembic_cfg, verbose=True)


@db_app.command("history")
def db_history():
    """Show migration history with applied/pending markers."""
    from alembic.config import Config
    from alembic.script import ScriptDirectory
    from alembic.migration import MigrationContext
    from sqlalchemy import create_engine

    from app.core.config import settings

    alembic_cfg = Config("alembic.ini")
    script = ScriptDirectory.from_config(alembic_cfg)

    sync_url = settings.DATABASE_URL.replace("+asyncpg", "")
    engine = create_engine(sync_url)
    with engine.connect() as conn:
        ctx = MigrationContext.configure(conn)
        current_rev = ctx.get_current_revision()

    # Walk the revision chain from base to head
    revisions = list(script.walk_revisions("base", "heads"))
    revisions.reverse()  # oldest first

    # Find which revisions are applied (at or before current)
    applied = set()
    if current_rev:
        for rev in revisions:
            applied.add(rev.revision)
            if rev.revision == current_rev:
                break

    for rev in revisions:
        marker = "[X]" if rev.revision in applied else "[ ]"
        short_rev = rev.revision[:12]
        current_marker = "  <-- current" if rev.revision == current_rev else ""
        typer.echo(f"  {marker} {short_rev}  {rev.doc or '(no message)'}{current_marker}")

    engine.dispose()


@db_app.command("rollback")
def db_rollback(
    revision: str = typer.Argument("-1", help="Target revision or relative step (e.g. -1)"),
):
    """Rollback to a previous migration revision."""
    from alembic.config import Config
    from alembic import command

    alembic_cfg = Config("alembic.ini")

    confirm = typer.confirm(f"Rollback database to revision '{revision}'?")
    if not confirm:
        typer.echo("Aborted.")
        raise typer.Exit()

    command.downgrade(alembic_cfg, revision)
    typer.echo(f"Rolled back to: {revision}")


# ── Server ───────────────────────────────────────────────────────────────────

@app.command()
def runserver(
    host: str = typer.Option("0.0.0.0", help="Bind host"),
    port: int = typer.Option(8000, help="Bind port"),
    reload: bool = typer.Option(False, help="Enable auto-reload"),
    workers: int = typer.Option(1, help="Number of workers"),
):
    """Start the development server (uvicorn)."""
    import uvicorn

    uvicorn.run(
        "main:app",
        host=host,
        port=port,
        reload=reload,
        workers=workers,
    )


# ── Interactive shell ────────────────────────────────────────────────────────

@app.command()
def shell():
    """Open an async Python shell with DB session and models loaded."""
    import asyncio
    import code

    async def _shell():
        from app.core.database import async_session_maker
        # Import all models so they're available in the shell namespace
        from app.models.plot import Plot
        from app.models.task import Task
        from app.models.artifact import Artifact
        from app.models.thread import Thread, Message
        from app.models.user.user import User
        from app.models.property_definition import PropertyDefinition
        from app.models.property_value import PropertyValue
        from app.models.generation_job import GenerationJob

        async with async_session_maker() as db:
            local_ns = {
                "db": db,
                "Plot": Plot,
                "Task": Task,
                "Artifact": Artifact,
                "Thread": Thread,
                "Message": Message,
                "User": User,
                "PropertyDefinition": PropertyDefinition,
                "PropertyValue": PropertyValue,
                "GenerationJob": GenerationJob,
                "asyncio": asyncio,
            }
            banner = (
                "Plot interactive shell\n"
                "──────────────────────\n"
                "Available: db (AsyncSession), Plot, Task, Artifact,\n"
                "           Thread, Message, User, PropertyDefinition,\n"
                "           PropertyValue, GenerationJob, asyncio\n"
                "\n"
                "Tip: use asyncio.run(db.execute(...)) for queries,\n"
                "     or await expressions in Python 3.13+ REPL."
            )
            code.interact(banner=banner, local=local_ns)

    asyncio.run(_shell())


# ── Utility commands ─────────────────────────────────────────────────────────

@app.command("show-config")
def show_config():
    """Print current settings with secrets masked."""
    from app.core.config import settings

    SECRET_FIELDS = {
        "SECRET_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY",
        "RESEND_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET",
        "AWS_SECRET_ACCESS_KEY", "ENCRYPTION_KEY", "INTEGRATION_ENCRYPTION_KEY",
    }

    typer.echo("Plot Configuration")
    typer.echo("=" * 50)

    for field_name in sorted(settings.__class__.model_fields):
        value = getattr(settings, field_name)
        if field_name in SECRET_FIELDS and value:
            display = f"{str(value)[:4]}****" if len(str(value)) > 4 else "****"
        else:
            display = repr(value)
        typer.echo(f"  {field_name:<40} {display}")


@app.command("seed")
def seed():
    """Seed integration providers."""
    import asyncio

    async def _seed():
        from app.core.database import async_session_maker
        from app.fixtures.integration_providers import seed_providers

        async with async_session_maker() as db:
            await seed_providers(db)

    asyncio.run(_seed())
    typer.echo("Seed data applied.")


@app.command("grant-credits")
def grant_credits(
    target: str = typer.Argument(None, help="User email or UUID"),
    amount: int = typer.Argument(..., help="Number of credits to grant"),
    all_users: bool = typer.Option(False, "--all", help="Grant to ALL users"),
    desc: str = typer.Option(None, "--desc", help="Custom transaction description"),
    dry_run: bool = typer.Option(False, "--dry-run", help="Show plan without committing"),
):
    """Grant credits to users."""
    import asyncio
    from uuid import UUID as _UUID

    if not all_users and not target:
        typer.echo("Error: provide a user email/UUID, or use --all", err=True)
        raise typer.Exit(1)

    if amount <= 0:
        typer.echo("Error: amount must be positive", err=True)
        raise typer.Exit(1)

    def _is_uuid(value: str) -> bool:
        try:
            _UUID(value)
            return True
        except ValueError:
            return False

    async def _grant():
        from sqlalchemy import select as sa_select
        from app.core.database import async_session_maker
        from app.models.user.user import User
        from app.services.credits import grant_credits as do_grant, get_or_create_account

        async with async_session_maker() as db:
            if all_users:
                result = await db.execute(sa_select(User.id, User.email))
            elif _is_uuid(target):
                result = await db.execute(
                    sa_select(User.id, User.email).where(User.id == _UUID(target))
                )
            else:
                result = await db.execute(
                    sa_select(User.id, User.email).where(User.email == target.lower())
                )
            users = result.all()

            if not users:
                typer.echo(f"No users found matching '{target}'")
                raise typer.Exit(1)

            description = desc or f"Manual grant ({amount:,} credits)"
            label = "[DRY RUN] " if dry_run else ""
            typer.echo(f"\n{label}Granting {amount:,} credits to {len(users)} user(s):\n")

            for user_id, email in users:
                account = await get_or_create_account(db, user_id)
                before = account.credit_balance
                after = before + amount
                typer.echo(f"  {email:<40} {before:>8,} -> {after:>8,}")

            if dry_run:
                typer.echo(f"\n[DRY RUN] No changes made. Remove --dry-run to commit.\n")
                return

            if len(users) > 1:
                confirm = typer.confirm(f"\nProceed with granting to {len(users)} users?")
                if not confirm:
                    typer.echo("Aborted.")
                    return

            for user_id, email in users:
                txn = await do_grant(
                    db,
                    user_id=user_id,
                    amount=amount,
                    description=description,
                    transaction_type="grant_free",
                )
                if txn:
                    typer.echo(f"  Granted {amount:,} to {email} (balance: {txn.balance_after:,})")
                else:
                    typer.echo(f"  Skipped {email} (duplicate)")

            await db.commit()
            typer.echo(f"\nDone. {len(users)} user(s) credited.\n")

    asyncio.run(_grant())


@app.command("reap-jobs")
def reap_jobs():
    """One-shot: find and fail stale generation jobs."""
    import asyncio

    async def _reap():
        from datetime import timedelta
        from sqlalchemy import select as sa_select, update, or_, and_
        from app.core.database import async_session_maker
        from app.models.generation_job import GenerationJob
        from app.models.artifact import Artifact
        from app.models.base import utcnow

        cutoff = utcnow() - timedelta(minutes=5)
        async with async_session_maker() as db:
            result = await db.execute(
                sa_select(GenerationJob).where(
                    GenerationJob.status == "running",
                    or_(
                        GenerationJob.last_heartbeat_at < cutoff,
                        and_(
                            GenerationJob.last_heartbeat_at.is_(None),
                            GenerationJob.started_at < cutoff,
                        ),
                    ),
                )
            )
            stale = result.scalars().all()
            for job in stale:
                job.status = "failed"
                job.error = "Worker stopped responding (reaped manually)"
                job.finished_at = utcnow()
                await db.execute(
                    update(Artifact)
                    .where(
                        Artifact.generation_job_id == job.id,
                        Artifact.generation_status.in_(["pending", "generating"]),
                    )
                    .values(generation_status="failed", generation_error="Worker stopped responding")
                )
            if stale:
                await db.commit()
                typer.echo(f"Reaped {len(stale)} stale generation jobs.")
            else:
                typer.echo("No stale generation jobs found.")

    asyncio.run(_reap())


@app.command("cleanup-previews")
def cleanup_previews():
    """One-shot: delete expired preview plots."""
    import asyncio

    async def _cleanup():
        from sqlalchemy import delete
        from app.core.database import async_session_maker
        from app.models.plot import Plot
        from app.models.base import utcnow

        async with async_session_maker() as db:
            result = await db.execute(
                delete(Plot).where(
                    Plot.preview_token.isnot(None),
                    Plot.preview_expires_at < utcnow(),
                )
            )
            if result.rowcount > 0:
                await db.commit()
                typer.echo(f"Cleaned up {result.rowcount} expired preview plots.")
            else:
                typer.echo("No expired preview plots found.")

    asyncio.run(_cleanup())


@app.command("create-user")
def create_user(
    email: str = typer.Option(..., prompt=True, help="User email"),
    name: str = typer.Option(..., prompt=True, help="Display name"),
):
    """Create a new user interactively."""
    import asyncio

    async def _create():
        from sqlalchemy import select as sa_select
        from app.core.database import async_session_maker
        from app.models.user.user import User

        async with async_session_maker() as db:
            existing = await db.execute(
                sa_select(User).where(User.email == email.lower())
            )
            if existing.scalar_one_or_none():
                typer.echo(f"User with email '{email}' already exists.")
                raise typer.Exit(1)

            user = User(email=email.lower(), name=name)
            db.add(user)
            await db.commit()
            await db.refresh(user)
            typer.echo(f"Created user: {user.email} (id: {user.id})")

    asyncio.run(_create())


if __name__ == "__main__":
    app()
