#!/usr/bin/env python3
"""Copy auth users into local Postgres and grant the local API roles.

Reads Supabase. Does not write to it.
"""
import json
import secrets
import time
from pathlib import Path

import psycopg2
import psycopg2.extras

ROOT = Path("/var/www/marketplace-reporting")
ENV_PATH = ROOT / ".env"
BROWSER_TABLES = (
    "penjualan",
    "affiliate",
    "livestream",
    "ads_shopee",
    "ads_tiktok",
    "ads_meta",
    "affiliate_paid",
)


def load_env():
    env = {}
    for line in ENV_PATH.read_text().splitlines():
        if not line.strip() or line.strip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def save_env(env):
    lines = [f"{key}={value}" for key, value in env.items()]
    ENV_PATH.write_text("\n".join(lines) + "\n")
    ENV_PATH.chmod(0o600)


def b64url(data):
    import base64
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def sign_jwt(payload, secret):
    import hashlib
    import hmac
    header = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    body = b64url(json.dumps(payload, separators=(",", ":")).encode())
    sig = b64url(hmac.new(secret.encode(), header + b"." + body, hashlib.sha256).digest())
    return (header + b"." + body + b"." + sig).decode()


def counts(conn):
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT n.nspname || '.' || c.relname
            FROM pg_class c
            JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE c.relkind = 'r' AND n.nspname = 'public'
            ORDER BY 1
            """
        )
        names = [row[0] for row in cur.fetchall()]
        out = {}
        for name in names:
            schema, table = name.split(".", 1)
            cur.execute(f'SELECT count(*) FROM {schema}."{table}"')
            out[name] = cur.fetchone()[0]
    return out


def main():
    env = load_env()
    source = psycopg2.connect(env["SUPABASE_DB_URL"])
    target = psycopg2.connect(env["TARGET_DB_URL"])
    source.set_session(readonly=True, autocommit=True)
    try:
        src_counts = counts(source)
        dst_counts = counts(target)
        print("table_count_source", len(src_counts), "table_count_local", len(dst_counts))
        mismatched = [name for name in sorted(set(src_counts) | set(dst_counts)) if src_counts.get(name) != dst_counts.get(name)]
        if mismatched:
            print("MISMATCH")
            for name in mismatched:
                print(f"{name}\t{src_counts.get(name)}\t{dst_counts.get(name)}")
            raise SystemExit(1)
        print("ROW_COUNTS_MATCH", sum(src_counts.values()))

        with source.cursor() as cur:
            cur.execute("SELECT left(encrypted_password, 4), count(*) FROM auth.users GROUP BY 1 ORDER BY 1")
            print("password_prefixes", cur.fetchall())
            cur.execute(
                """
                SELECT id, email, encrypted_password, email_confirmed_at,
                       raw_app_meta_data, raw_user_meta_data,
                       created_at, updated_at, last_sign_in_at, banned_until
                FROM auth.users
                """
            )
            users = cur.fetchall()
            cur.execute("SELECT id, name, public FROM storage.buckets ORDER BY name")
            buckets = cur.fetchall()
            cur.execute("SELECT bucket_id, count(*) FROM storage.objects GROUP BY 1 ORDER BY 1")
            print("storage_objects", cur.fetchall())
        print("users", len(users), "buckets", len(buckets))

        with target.cursor() as cur:
            cur.execute(
                """
                CREATE SCHEMA IF NOT EXISTS app_auth;
                CREATE TABLE IF NOT EXISTS app_auth.users (
                  id uuid PRIMARY KEY,
                  email text UNIQUE,
                  encrypted_password text,
                  email_confirmed_at timestamptz,
                  raw_app_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
                  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
                  created_at timestamptz,
                  updated_at timestamptz,
                  last_sign_in_at timestamptz,
                  banned_until timestamptz
                );
                CREATE TABLE IF NOT EXISTS app_auth.refresh_tokens (
                  token text PRIMARY KEY,
                  user_id uuid NOT NULL REFERENCES app_auth.users(id) ON DELETE CASCADE,
                  created_at timestamptz NOT NULL DEFAULT now()
                );
                CREATE TABLE IF NOT EXISTS app_auth.buckets (
                  id text PRIMARY KEY,
                  name text NOT NULL,
                  public boolean NOT NULL DEFAULT false
                );
                REVOKE ALL ON SCHEMA app_auth FROM PUBLIC, anon, authenticated;
                """
            )
            def as_json(value):
                if value is None:
                    return "{}"
                if isinstance(value, str):
                    return value
                return json.dumps(value)

            for row in users:
                cur.execute(
                    """
                    INSERT INTO app_auth.users (
                      id, email, encrypted_password, email_confirmed_at,
                      raw_app_meta_data, raw_user_meta_data,
                      created_at, updated_at, last_sign_in_at, banned_until
                    )
                    VALUES (%s,%s,%s,%s,%s::jsonb,%s::jsonb,%s,%s,%s,%s)
                    ON CONFLICT (id) DO UPDATE SET
                      email = EXCLUDED.email,
                      encrypted_password = EXCLUDED.encrypted_password,
                      email_confirmed_at = EXCLUDED.email_confirmed_at,
                      raw_app_meta_data = EXCLUDED.raw_app_meta_data,
                      raw_user_meta_data = EXCLUDED.raw_user_meta_data,
                      banned_until = EXCLUDED.banned_until
                    """,
                    (
                        row[0], row[1], row[2], row[3],
                        as_json(row[4]), as_json(row[5]),
                        row[6], row[7], row[8], row[9],
                    ),
                )
            for bucket in buckets:
                cur.execute(
                    """
                    INSERT INTO app_auth.buckets (id, name, public)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public
                    """,
                    bucket,
                )
            cur.execute(
                """
                INSERT INTO app_auth.buckets (id, name, public)
                VALUES ('screenshots', 'screenshots', true)
                ON CONFLICT (id) DO NOTHING
                """
            )
            cur.execute(
                """
                SELECT encrypted_password = crypt(%s, encrypted_password)
                FROM app_auth.users
                WHERE encrypted_password IS NOT NULL
                LIMIT 1
                """,
                ("definitely-wrong-password",),
            )
            check = cur.fetchone()
            print("wrong_password_rejected", bool(check and check[0] is False))
            cur.execute("SELECT count(*) FROM app_auth.users")
            print("local_users", cur.fetchone()[0])

            cur.execute("GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role")
            cur.execute("GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role")
            cur.execute("GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role")
            cur.execute("GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO service_role")
            existing = []
            for table in BROWSER_TABLES:
                cur.execute("SELECT to_regclass(%s)", (f"public.{table}",))
                if cur.fetchone()[0]:
                    existing.append(table)
            if existing:
                names = ", ".join(f"public.{table}" for table in existing)
                cur.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON {names} TO anon, authenticated")
            cur.execute(
                """
                SELECT c.relname, c.relrowsecurity
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity
                ORDER BY 1
                """
            )
            print("rls_tables", [row[0] for row in cur.fetchall()])
        target.commit()
    finally:
        source.close()
        target.close()

    now = int(time.time())
    exp = now + 60 * 60 * 24 * 365 * 10
    secret = env.get("LOCAL_JWT_SECRET") or secrets.token_urlsafe(48)
    env["LOCAL_JWT_SECRET"] = secret
    if "SUPABASE_CLOUD_URL" not in env:
        env["SUPABASE_CLOUD_URL"] = env.get("NEXT_PUBLIC_SUPABASE_URL", "")
    if "SUPABASE_CLOUD_ANON_KEY" not in env and not env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "").startswith("ey"):
        pass
    if "SUPABASE_CLOUD_ANON_KEY" not in env:
        env["SUPABASE_CLOUD_ANON_KEY"] = env.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")
    if "SUPABASE_CLOUD_SERVICE_ROLE_KEY" not in env:
        env["SUPABASE_CLOUD_SERVICE_ROLE_KEY"] = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    env["NEXT_PUBLIC_SUPABASE_URL"] = "https://reporting.kilappremium.com"
    env["NEXT_PUBLIC_SUPABASE_ANON_KEY"] = sign_jwt(
        {"role": "anon", "iss": "marketplace-reporting", "iat": now, "exp": exp},
        secret,
    )
    env["SUPABASE_SERVICE_ROLE_KEY"] = sign_jwt(
        {"role": "service_role", "iss": "marketplace-reporting", "iat": now, "exp": exp},
        secret,
    )
    save_env(env)

    conf = Path("/etc/marketplace-reporting/postgrest.conf")
    conf.write_text(
        "\n".join([
            f'db-uri = "{env["TARGET_DB_URL"]}"',
            'db-schemas = "public"',
            'db-anon-role = "anon"',
            f'jwt-secret = "{secret}"',
            'server-host = "127.0.0.1"',
            "server-port = 3001",
            "db-pool = 10",
            "",
        ])
    )
    conf.chmod(0o600)
    print("local_api_config_ready")


if __name__ == "__main__":
    main()
