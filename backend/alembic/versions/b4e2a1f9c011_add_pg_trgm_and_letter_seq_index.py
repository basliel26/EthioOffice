"""add_pg_trgm_and_letter_seq_index

Revision ID: b4e2a1f9c011
Revises: 99754d69c012
Create Date: 2026-12-05 18:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4e2a1f9c011'
down_revision: Union[str, Sequence[str], None] = '99754d69c012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Enable pg_trgm extension and ensure letter_sequences & trigram indexes exist."""
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.create_index(
        "uq_letter_seq_org_dept_year_type",
        "letter_sequences",
        [
            "organization_id",
            sa.text("COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            "fiscal_year",
            "counter_type",
        ],
        unique=True,
        if_not_exists=True,
    )
    op.create_index(
        "ix_file_search_name_trgm",
        "file_search_index",
        ["file_name"],
        unique=False,
        postgresql_using="gin",
        postgresql_ops={"file_name": "gin_trgm_ops"},
        if_not_exists=True,
    )


def downgrade() -> None:
    """Drop trigram and letter sequence functional unique indexes."""
    op.drop_index("ix_file_search_name_trgm", table_name="file_search_index", if_exists=True)
    op.drop_index("uq_letter_seq_org_dept_year_type", table_name="letter_sequences", if_exists=True)
