import argparse
import re
from datetime import UTC, datetime, timedelta

import jwt
import psycopg

from .config import JWT_AUDIENCE, database_url, jwt_secret


def main():
    parser = argparse.ArgumentParser(description="Provision ClueDesk API users and issue JWTs")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create-user")
    create.add_argument("username")
    create.add_argument("email")
    token = commands.add_parser("issue-token")
    token.add_argument("user_id", type=int)
    args = parser.parse_args()

    with psycopg.connect(database_url()) as conn:
        if args.command == "create-user":
            email = args.email.strip().lower()
            if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+", email):
                parser.error("Enter a valid email address")
            if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,63}", args.username):
                parser.error("Enter a valid username (1 to 64 letters, digits, dots, underscores or hyphens)")
            try:
                row = conn.execute(
                    """
                    INSERT INTO app_user (username, email, password_hash) VALUES (%s, %s, '!')
                    RETURNING user_id
                """,
                    (args.username, email),
                ).fetchone()
            except psycopg.errors.UniqueViolation:
                parser.error("Username or email already exists")
            print(row[0])
        else:
            secret = jwt_secret()
            row = conn.execute(
                "SELECT 1 FROM app_user WHERE user_id = %s AND user_status = 'active'", (args.user_id,)
            ).fetchone()
            if not row:
                parser.error("No active user with that ID")
            now = datetime.now(UTC)
            print(
                jwt.encode(
                    {
                        "sub": str(args.user_id),
                        "aud": JWT_AUDIENCE,
                        "iat": now,
                        "exp": now + timedelta(hours=12),
                    },
                    secret,
                    algorithm="HS256",
                )
            )


if __name__ == "__main__":
    main()
