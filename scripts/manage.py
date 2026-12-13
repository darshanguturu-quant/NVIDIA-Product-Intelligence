"""Operator commands for organizations and users. Passwords are prompted for (or read from MANAGE_PASSWORD).

    python scripts/manage.py create-org acme "Acme Robotics"
    python scripts/manage.py create-user acme admin@acme.example --role admin
"""
import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.services import accounts  # noqa: E402

ap = argparse.ArgumentParser()
sub = ap.add_subparsers(dest="cmd", required=True)
o = sub.add_parser("create-org")
o.add_argument("org_id")
o.add_argument("name")
u = sub.add_parser("create-user")
u.add_argument("org_id")
u.add_argument("email")
u.add_argument("--role", choices=accounts.ROLES, default="customer")
a = ap.parse_args()
try:
    accounts.ensure_default_organization()
    if a.cmd == "create-org":
        accounts.create_organization(a.org_id, a.name)
        print(f"Created organization {a.org_id}")
    else:
        password = os.environ.get("MANAGE_PASSWORD") or getpass.getpass("Password (10+ characters): ")
        accounts.create_user(a.org_id, a.email, password, a.role)
        print(f"Created {a.role} {a.email} in {a.org_id}")
except ValueError as e:
    sys.exit(f"Error: {e}")
