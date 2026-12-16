import 'server-only'
import { db } from '../db'

export function findCachedAnalysis({ kind, role, curStart, curEnd, prevStart, prevEnd }) {
  return db.prepare(`
    select result, model, created_at
    from ai_analyses
    where kind = ?
      and coalesce(role, 'website') = ?
      and cur_start = ? and cur_end = ? and prev_start = ? and prev_end = ?
    order by created_at desc
    limit 1
  `).get(kind || 'weekly', role || 'website', curStart, curEnd, prevStart, prevEnd)
}

export function countUserAnalysesSince(userId, sinceIso) {
  const row = db.prepare(`
    select count(*) as n from ai_analyses
    where user_id = ? and created_at >= ?
  `).get(userId, sinceIso)
  return Number(row?.n) || 0
}

export function usageByModelSince(sinceIso) {
  return db.prepare(`
    select coalesce(model, '') as model,
           coalesce(sum(input_tokens), 0) as i,
           coalesce(sum(output_tokens), 0) as o
    from ai_analyses
    where created_at >= ?
    group by model
  `).all(sinceIso)
}

export function countByUserSince(sinceIso) {
  return db.prepare(`
    select user_id, count(*) as n
    from ai_analyses
    where created_at >= ?
    group by user_id
    order by n desc
  `).all(sinceIso)
}

export function listHistory(limit = 20) {
  return db.prepare(`
    select id, user_id, kind, role, cur_start, cur_end, prev_start, prev_end, model, created_at
    from ai_analyses
    where kind in ('weekly', 'monthly')
    order by created_at desc
    limit ?
  `).all(limit)
}

export function insertAnalysis({
  userId, kind, role, curStart, curEnd, prevStart, prevEnd, model, inputTokens, outputTokens, result, createdAt,
}) {
  db.prepare(`
    insert into ai_analyses
    (user_id, kind, role, cur_start, cur_end, prev_start, prev_end, model, input_tokens, output_tokens, result, created_at)
    values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    kind || 'weekly',
    role || 'website',
    curStart,
    curEnd,
    prevStart,
    prevEnd,
    model,
    inputTokens,
    outputTokens,
    result,
    createdAt,
  )
}
