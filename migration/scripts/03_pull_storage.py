#!/usr/bin/env python3
"""Copy Supabase Storage objects onto the VPS disk. Read-only on Supabase."""
import urllib.parse
import urllib.request
from pathlib import Path

import psycopg2

ROOT = Path("/var/www/marketplace-reporting")
DEST = Path("/var/lib/marketplace-reporting/storage")


def load_env():
    env = {}
    for line in (ROOT / ".env").read_text().splitlines():
        if not line.strip() or line.strip().startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip().strip('"').strip("'")
    return env


def main():
    env = load_env()
    base = env["SUPABASE_CLOUD_URL"].rstrip("/")
    key = env["SUPABASE_CLOUD_SERVICE_ROLE_KEY"]
    conn = psycopg2.connect(env["SUPABASE_DB_URL"])
    conn.set_session(readonly=True, autocommit=True)
    with conn.cursor() as cur:
        cur.execute("SELECT bucket_id, name FROM storage.objects ORDER BY 1, 2")
        rows = cur.fetchall()
    conn.close()
    saved = 0
    failed = 0
    for bucket, name in rows:
        target = DEST / bucket / name
        if target.exists():
            saved += 1
            continue
        quoted = "/".join(urllib.parse.quote(part) for part in name.split("/"))
        url = f"{base}/storage/v1/object/{urllib.parse.quote(bucket)}/{quoted}"
        req = urllib.request.Request(url, headers={
            "apikey": key,
            "Authorization": "Bearer " + key,
        })
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                data = res.read()
        except Exception as exc:
            failed += 1
            code = getattr(exc, "code", type(exc).__name__)
            print(f"fail {code} {bucket} remaining {len(rows) - saved - failed}")
            if code == 402:
                print("stopped_quota")
                break
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        saved += 1
    print(f"saved {saved} failed {failed} listed {len(rows)}")


if __name__ == "__main__":
    main()
