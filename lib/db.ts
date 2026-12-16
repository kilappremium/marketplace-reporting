import 'server-only'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

const DIR = process.env.AI_DATA_DIR ?? path.join(process.cwd(), 'data')
fs.mkdirSync(DIR, { recursive: true })

const g = globalThis as unknown as { __aiDb?: Database.Database }

export const db =
  g.__aiDb ??
  (() => {
    const conn = new Database(path.join(DIR, 'ai-analyses.db'))
    conn.pragma('journal_mode = WAL')
    conn.exec(`
      create table if not exists ai_analyses (
        id integer primary key autoincrement,
        user_id text not null,
        cur_start text not null, cur_end text not null,
        prev_start text not null, prev_end text not null,
        model text, input_tokens integer, output_tokens integer,
        result text not null,
        created_at text not null default (datetime('now'))
      );
      create index if not exists idx_ai_period
        on ai_analyses (cur_start, cur_end, prev_start, prev_end);
      create index if not exists idx_ai_user_time
        on ai_analyses (user_id, created_at);
    `)
    try {
      conn.exec(`alter table ai_analyses add column kind text not null default 'weekly'`)
    } catch (err) {
      if (!String(err).includes('duplicate column')) throw err
    }
    try {
      conn.exec(`alter table ai_analyses add column role text not null default 'website'`)
    } catch (err) {
      if (!String(err).includes('duplicate column')) throw err
    }
    conn.exec(`
      create index if not exists idx_ai_kind_period
        on ai_analyses (kind, cur_start, cur_end, prev_start, prev_end);
      create index if not exists idx_ai_kind_role_period
        on ai_analyses (kind, role, cur_start, cur_end, prev_start, prev_end);
    `)
    return conn
  })()

if (process.env.NODE_ENV !== 'production') g.__aiDb = db
