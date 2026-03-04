#!/usr/bin/env python3
"""Grant credits to users from the command line.

Usage:
    # Grant 10,000 credits to a single user by email
    python scripts/grant_credits.py user@example.com 10000

    # Grant 10,000 credits to a single user by UUID
    python scripts/grant_credits.py 550e8400-e29b-41d4-a716-446655440000 10000

    # Grant 5,000 credits to ALL users (e.g. beta gift)
    python scripts/grant_credits.py --all 5000

    # Custom description
    python scripts/grant_credits.py user@example.com 10000 --desc "Beta tester bonus"

    # Dry run (show what would happen without committing)
    python scripts/grant_credits.py --all 5000 --dry-run
"""

import argparse
import asyncio
import sys
from pathlib import Path
from uuid import UUID

# Add backend root to path so `app` is importable
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))


def _is_uuid(value: str) -> bool:
    try:
        UUID(value)
        return True
    except ValueError:
        return False


async def main() -> None:
    parser = argparse.ArgumentParser(description="Grant credits to users")
    parser.add_argument("target", nargs="?", help="Email address or user UUID")
    parser.add_argument("amount", type=int, help="Number of credits to grant")
    parser.add_argument("--all", action="store_true", help="Grant to ALL users")
    parser.add_argument("--desc", default=None, help="Custom transaction description")
    parser.add_argument("--dry-run", action="store_true", help="Show plan without committing")
    args = parser.parse_args()

    if not args.all and not args.target:
        parser.error("Provide a user email/UUID, or use --all")

    if args.amount <= 0:
        parser.error("Amount must be positive")

    # Import app modules after path setup
    from sqlalchemy import select
    from app.core.database import async_session_maker
    from app.models.user.user import User
    from app.services.credits import grant_credits, get_or_create_account

    async with async_session_maker() as db:
        # Resolve target users
        if args.all:
            result = await db.execute(select(User.id, User.email))
            users = result.all()
        elif _is_uuid(args.target):
            result = await db.execute(
                select(User.id, User.email).where(User.id == UUID(args.target))
            )
            users = result.all()
        else:
            result = await db.execute(
                select(User.id, User.email).where(User.email == args.target.lower())
            )
            users = result.all()

        if not users:
            print(f"No users found matching '{args.target}'")
            sys.exit(1)

        description = args.desc or f"Manual grant ({args.amount:,} credits)"

        print(f"\n{'[DRY RUN] ' if args.dry_run else ''}Granting {args.amount:,} credits to {len(users)} user(s):\n")

        for user_id, email in users:
            account = await get_or_create_account(db, user_id)
            before = account.credit_balance
            after = before + args.amount
            print(f"  {email:<40} {before:>8,} -> {after:>8,}")

        if args.dry_run:
            print(f"\n[DRY RUN] No changes made. Remove --dry-run to commit.\n")
            return

        # Confirm
        if len(users) > 1:
            confirm = input(f"\nProceed with granting to {len(users)} users? [y/N] ")
            if confirm.lower() != "y":
                print("Aborted.")
                return

        # Execute grants
        for user_id, email in users:
            txn = await grant_credits(
                db,
                user_id=user_id,
                amount=args.amount,
                description=description,
                transaction_type="grant_free",
            )
            if txn:
                print(f"  Granted {args.amount:,} to {email} (balance: {txn.balance_after:,})")
            else:
                print(f"  Skipped {email} (duplicate)")

        await db.commit()
        print(f"\nDone. {len(users)} user(s) credited.\n")


if __name__ == "__main__":
    asyncio.run(main())
