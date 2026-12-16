"""Secure local CLI script to provision an AgriPulse AI administrator account.

Usage:
  python provision_admin.py --username <admin_user> --name "Admin Name" --role admin
  (Prompts securely for password if AGRIPULSE_ADMIN_PASSWORD is not set in environment.)
"""

from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from services.auth_service import AuthError, provision_admin_user  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser(description="Provision an AgriPulse AI administrator account.")
    parser.add_argument("--username", required=True, help="Unique admin username")
    parser.add_argument("--name", default="Platform Administrator", help="Full display name")
    parser.add_argument("--role", default="admin", choices=["admin", "moderator", "dispute_reviewer"])
    args = parser.parse_args()

    password = os.getenv("AGRIPULSE_ADMIN_PASSWORD", "").strip()
    if not password:
        password = getpass.getpass("Enter administrator password (min 8 chars): ").strip()
    if len(password) < 8:
        print("Error: Password must be at least 8 characters.", file=sys.stderr)
        sys.exit(1)

    try:
        user = provision_admin_user(args.name, args.username, password, admin_role=args.role)
        print(f"Provisioned {user['admin_role']} account '{user['username']}' (user_id={user['user_id']}).")
    except AuthError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
