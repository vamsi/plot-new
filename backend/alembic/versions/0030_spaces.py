"""Spaces: collections of plots with optional sections.

Revision ID: 0030
Revises: 0029
Create Date: 2026-03-08
"""
from alembic import op
from sqlalchemy import inspect, text

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None


def _table_exists(conn, name: str) -> bool:
    return name in inspect(conn).get_table_names()


def upgrade() -> None:
    conn = op.get_bind()

    # ── spaces ──
    if not _table_exists(conn, "spaces"):
        conn.execute(text("""
            CREATE TABLE spaces (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name VARCHAR(255) NOT NULL,
                slug VARCHAR(100) NOT NULL,
                description TEXT,
                icon VARCHAR(10),
                cover_image_url VARCHAR(500),
                settings JSONB,
                created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                CONSTRAINT uq_space_slug_owner UNIQUE (slug, created_by_id)
            )
        """))
        conn.execute(text("CREATE INDEX ix_spaces_created_by_id ON spaces(created_by_id)"))
        conn.execute(text("CREATE INDEX ix_spaces_slug ON spaces(slug)"))

    # ── space_sections ──
    if not _table_exists(conn, "space_sections"):
        conn.execute(text("""
            CREATE TABLE space_sections (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                name VARCHAR(255) NOT NULL,
                position INTEGER NOT NULL DEFAULT 0,
                space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_space_sections_space_id ON space_sections(space_id)"))

    # ── space_plots ──
    if not _table_exists(conn, "space_plots"):
        conn.execute(text("""
            CREATE TABLE space_plots (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
                plot_id UUID NOT NULL REFERENCES plots(id) ON DELETE CASCADE,
                section_id UUID REFERENCES space_sections(id) ON DELETE SET NULL,
                position INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                CONSTRAINT uq_space_plot UNIQUE (space_id, plot_id)
            )
        """))
        conn.execute(text("CREATE INDEX ix_space_plots_space_id ON space_plots(space_id)"))
        conn.execute(text("CREATE INDEX ix_space_plots_plot_id ON space_plots(plot_id)"))
        conn.execute(text("CREATE INDEX ix_space_plots_section_id ON space_plots(section_id)"))

    # ── space_collaborators ──
    if not _table_exists(conn, "space_collaborators"):
        conn.execute(text("""
            CREATE TABLE space_collaborators (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
                user_id UUID REFERENCES users(id) ON DELETE CASCADE,
                added_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
                email VARCHAR(255),
                role collaboratorrole NOT NULL DEFAULT 'editor',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            )
        """))
        conn.execute(text("CREATE INDEX ix_space_collaborators_space_id ON space_collaborators(space_id)"))
        conn.execute(text("CREATE INDEX ix_space_collaborators_user_id ON space_collaborators(user_id)"))
        conn.execute(text("""
            CREATE UNIQUE INDEX uq_space_collaborator_user
            ON space_collaborators(space_id, user_id)
            WHERE user_id IS NOT NULL
        """))
        conn.execute(text("""
            CREATE UNIQUE INDEX uq_space_collaborator_email
            ON space_collaborators(space_id, email)
            WHERE email IS NOT NULL AND user_id IS NULL
        """))

    # ── space_favorites ──
    if not _table_exists(conn, "space_favorites"):
        conn.execute(text("""
            CREATE TABLE space_favorites (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                space_id UUID NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
                user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                CONSTRAINT uq_space_favorite UNIQUE (space_id, user_id)
            )
        """))
        conn.execute(text("CREATE INDEX ix_space_favorites_space_id ON space_favorites(space_id)"))
        conn.execute(text("CREATE INDEX ix_space_favorites_user_id ON space_favorites(user_id)"))


def downgrade() -> None:
    conn = op.get_bind()
    for table in ("space_favorites", "space_collaborators", "space_plots", "space_sections", "spaces"):
        if _table_exists(conn, table):
            op.drop_table(table)
