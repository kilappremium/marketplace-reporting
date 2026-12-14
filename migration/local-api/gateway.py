#!/usr/bin/env python3
"""Auth and storage endpoints that supabase-js already calls.

PostgREST serves /rest/v1. This process serves /auth/v1 and /storage/v1.
It reads only the local database. Supabase is not contacted.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

import psycopg2
import psycopg2.extras

ROOT = Path("/var/www/marketplace-reporting")
STORAGE_ROOT = Path("/var/lib/marketplace-reporting/storage")
HOST = "127.0.0.1"
PORT = 3010


def load_env():
    env = {}
    for line in (ROOT / ".env").read_text().splitlines():
        if not line.strip() or line.strip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


ENV = load_env()
DB_URL = ENV["TARGET_DB_URL"]
JWT_SECRET = ENV["LOCAL_JWT_SECRET"].encode()
SERVICE_KEY = ENV["SUPABASE_SERVICE_ROLE_KEY"]
ANON_KEY = ENV["NEXT_PUBLIC_SUPABASE_ANON_KEY"]


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def sign_jwt(payload):
    header = b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    body = b64url(json.dumps(payload, separators=(",", ":")).encode())
    sig = b64url(hmac.new(JWT_SECRET, header + b"." + body, hashlib.sha256).digest())
    return (header + b"." + body + b"." + sig).decode()


def read_jwt(token):
    try:
        header, body, sig = token.split(".")
        pad = lambda s: s + "=" * (-len(s) % 4)
        expected = b64url(hmac.new(JWT_SECRET, f"{header}.{body}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(expected, sig.encode()):
            return None
        payload = json.loads(base64.urlsafe_b64decode(pad(body)))
        if int(payload.get("exp") or 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def connect():
    return psycopg2.connect(DB_URL)


@contextmanager
def db():
    conn = connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def iso(value):
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).isoformat()
    return str(value)


def as_obj(value):
    if value is None:
        return {}
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except json.JSONDecodeError:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    return value if isinstance(value, dict) else {}


def user_json(row):
    user_id = str(row["id"])
    return {
        "id": user_id,
        "aud": "authenticated",
        "role": "authenticated",
        "email": row["email"] or "",
        "email_confirmed_at": iso(row["email_confirmed_at"]),
        "phone": "",
        "confirmed_at": iso(row["email_confirmed_at"]),
        "last_sign_in_at": iso(row["last_sign_in_at"]),
        "app_metadata": as_obj(row["raw_app_meta_data"]),
        "user_metadata": as_obj(row["raw_user_meta_data"]),
        "created_at": iso(row["created_at"]),
        "updated_at": iso(row["updated_at"]),
        "is_anonymous": False,
        "banned_until": iso(row["banned_until"]),
        "identities": [{
            "identity_id": user_id,
            "id": user_id,
            "user_id": user_id,
            "identity_data": {"email": row["email"] or "", "email_verified": True, "sub": user_id},
            "provider": "email",
            "created_at": iso(row["created_at"]),
            "updated_at": iso(row["updated_at"]),
            "last_sign_in_at": iso(row["last_sign_in_at"]),
            "email": row["email"] or "",
        }],
    }


def is_banned(row):
    until = row["banned_until"]
    if until is None:
        return False
    if isinstance(until, datetime):
        if until.tzinfo is None:
            until = until.replace(tzinfo=timezone.utc)
        return until > datetime.now(timezone.utc)
    return False


def fetch_user(cur, user_id):
    cur.execute(
        """
        SELECT id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
               created_at, updated_at, last_sign_in_at, banned_until
        FROM app_auth.users WHERE id = %s
        """,
        (user_id,),
    )
    return cur.fetchone()


def session_for(cur, row):
    now = int(time.time())
    user = user_json(row)
    token = sign_jwt({
        "aud": "authenticated",
        "exp": now + 3600,
        "iat": now,
        "sub": user["id"],
        "email": user["email"],
        "role": "authenticated",
        "app_metadata": user["app_metadata"],
        "user_metadata": user["user_metadata"],
    })
    refresh = secrets.token_urlsafe(32)
    cur.execute(
        "INSERT INTO app_auth.refresh_tokens (token, user_id) VALUES (%s, %s)",
        (refresh, row["id"]),
    )
    cur.execute("UPDATE app_auth.users SET last_sign_in_at = now(), updated_at = now() WHERE id = %s", (row["id"],))
    return {
        "access_token": token,
        "token_type": "bearer",
        "expires_in": 3600,
        "expires_at": now + 3600,
        "refresh_token": refresh,
        "user": user,
    }


def bearer(header):
    if not header:
        return ""
    parts = header.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return header.strip()


def is_service(token):
    if token and hmac.compare_digest(token, SERVICE_KEY):
        return True
    payload = read_jwt(token) if token else None
    return bool(payload and payload.get("role") == "service_role")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        return

    def send_json(self, status, payload, extra_headers=None):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        for key, value in (extra_headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def send_bytes(self, status, data, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        self.route("GET")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")

    def route(self, method):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        try:
            if path.startswith("/auth/v1"):
                self.auth(method, path[len("/auth/v1"):] or "/", parsed.query)
            elif path.startswith("/storage/v1"):
                self.storage(method, path[len("/storage/v1"):] or "/")
            else:
                self.send_json(404, {"msg": "Not found"})
        except Exception:
            self.send_json(500, {"msg": "Gateway error"})

    def auth(self, method, path, query):
        if path == "/health" and method == "GET":
            self.send_json(200, {"ok": True})
            return
        if path == "/token" and method == "POST":
            grant = "password"
            for part in query.split("&"):
                if part.startswith("grant_type="):
                    grant = part.split("=", 1)[1]
            body = json.loads(self.read_body() or b"{}")
            if grant == "refresh_token":
                self.refresh(body)
            else:
                self.login(body)
            return
        if path == "/user" and method == "GET":
            self.current_user()
            return
        if path == "/logout" and method == "POST":
            self.send_json(204, {})
            return
        if path == "/admin/users" and method == "GET":
            self.list_users()
            return
        if path == "/admin/users" and method == "POST":
            self.create_user(json.loads(self.read_body() or b"{}"))
            return
        if path.startswith("/admin/users/"):
            user_id = path.split("/")[3]
            if method == "GET":
                self.get_user(user_id)
            elif method == "PUT":
                self.update_user(user_id, json.loads(self.read_body() or b"{}"))
            else:
                self.send_json(404, {"msg": "Not found"})
            return
        self.send_json(404, {"msg": "Not found"})

    def require_service(self):
        token = bearer(self.headers.get("Authorization"))
        if not is_service(token):
            self.send_json(401, {"msg": "not allowed"})
            return False
        return True

    def login(self, body):
        email = str(body.get("email") or "").strip().lower()
        password = str(body.get("password") or "")
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                           created_at, updated_at, last_sign_in_at, banned_until
                    FROM app_auth.users
                    WHERE lower(email) = %s
                      AND encrypted_password = crypt(%s, encrypted_password)
                    """,
                    (email, password),
                )
                row = cur.fetchone()
                if not row or is_banned(row):
                    self.send_json(400, {"msg": "Invalid login credentials", "error_code": "invalid_credentials"})
                    return
                payload = session_for(cur, row)
        self.send_json(200, payload)

    def refresh(self, body):
        token = str(body.get("refresh_token") or "")
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT u.id, u.email, u.email_confirmed_at, u.raw_app_meta_data, u.raw_user_meta_data,
                           u.created_at, u.updated_at, u.last_sign_in_at, u.banned_until
                    FROM app_auth.refresh_tokens t
                    JOIN app_auth.users u ON u.id = t.user_id
                    WHERE t.token = %s
                    """,
                    (token,),
                )
                row = cur.fetchone()
                if not row or is_banned(row):
                    self.send_json(400, {"msg": "Invalid refresh token", "error_code": "session_not_found"})
                    return
                cur.execute("DELETE FROM app_auth.refresh_tokens WHERE token = %s", (token,))
                payload = session_for(cur, row)
        self.send_json(200, payload)

    def current_user(self):
        payload = read_jwt(bearer(self.headers.get("Authorization")))
        if not payload or not payload.get("sub"):
            self.send_json(401, {"msg": "Invalid token"})
            return
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                row = fetch_user(cur, payload["sub"])
        if not row or is_banned(row):
            self.send_json(401, {"msg": "Invalid token"})
            return
        self.send_json(200, user_json(row))

    def list_users(self):
        if not self.require_service():
            return
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(
                    """
                    SELECT id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                           created_at, updated_at, last_sign_in_at, banned_until
                    FROM app_auth.users ORDER BY created_at
                    """
                )
                rows = cur.fetchall()
        users = [user_json(row) for row in rows]
        self.send_json(200, {"users": users}, {"x-total-count": str(len(users))})

    def get_user(self, user_id):
        if not self.require_service():
            return
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                row = fetch_user(cur, user_id)
        if not row:
            self.send_json(404, {"msg": "User not found"})
            return
        self.send_json(200, {"user": user_json(row)})

    def create_user(self, body):
        if not self.require_service():
            return
        email = str(body.get("email") or "").strip().lower()
        password = str(body.get("password") or "")
        if not email or len(password) < 8:
            self.send_json(400, {"msg": "Email and password are required"})
            return
        meta = body.get("user_metadata") if isinstance(body.get("user_metadata"), dict) else {}
        app_meta = body.get("app_metadata") if isinstance(body.get("app_metadata"), dict) else {}
        try:
            with db() as conn:
                with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                    cur.execute(
                        """
                        INSERT INTO app_auth.users (
                          id, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at
                        )
                        VALUES (
                          gen_random_uuid(), %s, crypt(%s, gen_salt('bf')), now(),
                          %s::jsonb, %s::jsonb, now(), now()
                        )
                        RETURNING id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                                  created_at, updated_at, last_sign_in_at, banned_until
                        """,
                        (email, password, json.dumps(app_meta), json.dumps(meta)),
                    )
                    row = cur.fetchone()
                conn.commit()
        except psycopg2.Error as exc:
            if getattr(exc, "pgcode", "") == "23505":
                self.send_json(422, {"msg": "A user with this email already exists"})
                return
            raise
        self.send_json(200, {"user": user_json(row)})

    def update_user(self, user_id, body):
        if not self.require_service():
            return
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                row = fetch_user(cur, user_id)
                if not row:
                    self.send_json(404, {"msg": "User not found"})
                    return
                app_meta = as_obj(row["raw_app_meta_data"])
                user_meta = as_obj(row["raw_user_meta_data"])
                if isinstance(body.get("app_metadata"), dict):
                    app_meta.update(body["app_metadata"])
                if isinstance(body.get("user_metadata"), dict):
                    user_meta.update(body["user_metadata"])
                banned = row["banned_until"]
                duration = body.get("ban_duration")
                if duration == "none":
                    banned = None
                elif isinstance(duration, str) and duration.endswith("h"):
                    try:
                        hours = int(duration[:-1])
                    except ValueError:
                        hours = 0
                    if hours > 0:
                        banned = datetime.now(timezone.utc) + timedelta(hours=hours)
                password = body.get("password")
                if isinstance(password, str) and password:
                    cur.execute(
                        """
                        UPDATE app_auth.users
                        SET encrypted_password = crypt(%s, gen_salt('bf')),
                            raw_app_meta_data = %s::jsonb,
                            raw_user_meta_data = %s::jsonb,
                            banned_until = %s,
                            updated_at = now()
                        WHERE id = %s
                        """,
                        (password, json.dumps(app_meta), json.dumps(user_meta), banned, user_id),
                    )
                else:
                    cur.execute(
                        """
                        UPDATE app_auth.users
                        SET raw_app_meta_data = %s::jsonb,
                            raw_user_meta_data = %s::jsonb,
                            banned_until = %s,
                            updated_at = now()
                        WHERE id = %s
                        """,
                        (json.dumps(app_meta), json.dumps(user_meta), banned, user_id),
                    )
                row = fetch_user(cur, user_id)
            conn.commit()
        self.send_json(200, {"user": user_json(row)})

    def storage(self, method, path):
        if path == "/bucket" and method == "GET":
            self.list_buckets()
            return
        if path == "/bucket" and method == "POST":
            self.create_bucket(json.loads(self.read_body() or b"{}"))
            return
        if path.startswith("/object/list/") and method == "POST":
            bucket = path[len("/object/list/"):].split("/")[0]
            self.list_objects(bucket, json.loads(self.read_body() or b"{}"))
            return
        if path.startswith("/object/public/") and method == "GET":
            rest = path[len("/object/public/"):]
            bucket, _, name = rest.partition("/")
            self.read_object(bucket, name, public=True)
            return
        if path.startswith("/object/") and method == "GET":
            rest = path[len("/object/"):]
            bucket, _, name = rest.partition("/")
            self.read_object(bucket, name, public=False)
            return
        if path.startswith("/object/") and method == "POST":
            rest = path[len("/object/"):]
            bucket, _, name = rest.partition("/")
            self.write_object(bucket, name, self.read_body())
            return
        if path.startswith("/object/") and method == "DELETE":
            bucket = path[len("/object/"):].split("/")[0]
            body = json.loads(self.read_body() or b"{}")
            self.remove_objects(bucket, body.get("prefixes") or [])
            return
        self.send_json(404, {"message": "Not found", "statusCode": "404"})

    def bucket_dir(self, bucket):
        safe = bucket.replace("..", "").strip("/").replace("\\", "")
        path = STORAGE_ROOT / safe
        path.mkdir(parents=True, exist_ok=True)
        return path

    def list_buckets(self):
        with db() as conn:
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute("SELECT id, name, public FROM app_auth.buckets ORDER BY name")
                rows = cur.fetchall()
        self.send_json(200, [{"id": r["id"], "name": r["name"], "public": r["public"]} for r in rows])

    def create_bucket(self, body):
        bucket_id = str(body.get("id") or body.get("name") or "").strip()
        if not bucket_id:
            self.send_json(400, {"message": "Bucket name required", "statusCode": "400"})
            return
        public = bool(body.get("public"))
        with db() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO app_auth.buckets (id, name, public)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public
                    """,
                    (bucket_id, bucket_id, public),
                )
            conn.commit()
        self.bucket_dir(bucket_id)
        self.send_json(200, {"name": bucket_id})

    def object_path(self, bucket, name):
        cleaned = name.replace("..", "").lstrip("/")
        return self.bucket_dir(bucket) / cleaned

    def write_object(self, bucket, name, data):
        if not name:
            self.send_json(400, {"message": "Object name required", "statusCode": "400"})
            return
        path = self.object_path(bucket, name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        self.send_json(200, {"Key": f"{bucket}/{name}"})

    def read_object(self, bucket, name, public):
        path = self.object_path(bucket, name)
        if not path.is_file():
            self.send_json(404, {"message": "Object not found", "statusCode": "404"})
            return
        if not public:
            token = bearer(self.headers.get("Authorization"))
            payload = read_jwt(token) if token else None
            if not is_service(token) and not (payload and payload.get("role") == "authenticated"):
                self.send_json(400, {"message": "Unauthorized", "statusCode": "403"})
                return
        content_type = "application/octet-stream"
        if name.endswith(".json"):
            content_type = "application/json"
        elif name.endswith(".png"):
            content_type = "image/png"
        elif name.endswith(".jpg") or name.endswith(".jpeg"):
            content_type = "image/jpeg"
        elif name.endswith(".xlsx"):
            content_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        self.send_bytes(200, path.read_bytes(), content_type)

    def remove_objects(self, bucket, prefixes):
        removed = []
        for name in prefixes:
            path = self.object_path(bucket, str(name))
            if path.is_file():
                path.unlink()
                removed.append(str(name))
        self.send_json(200, removed)

    def list_objects(self, bucket, body):
        prefix = str(body.get("prefix") or "").strip("/")
        base = self.bucket_dir(bucket)
        folder = (base / prefix) if prefix else base
        if not folder.exists():
            self.send_json(200, [])
            return
        items = []
        if folder.is_dir():
            for child in sorted(folder.iterdir()):
                stat = child.stat()
                stamp = datetime.fromtimestamp(stat.st_mtime, timezone.utc).isoformat()
                items.append({
                    "name": child.name,
                    "id": child.name,
                    "updated_at": stamp,
                    "created_at": stamp,
                    "last_accessed_at": stamp,
                    "metadata": {"size": stat.st_size} if child.is_file() else None,
                })
        self.send_json(200, items)


if __name__ == "__main__":
    STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
