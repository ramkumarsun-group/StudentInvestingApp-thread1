import { Request, Response } from 'express';
import { db } from '../config/db';
import { redis } from '../config/redis';

// ─── Class Leaderboard ─────────────────────────────────────────────────────────

export async function getClassLeaderboard(req: Request, res: Response) {
  const { classId } = req.params;
  const userId = req.user!.userId;

  // Fix #14: teachers own the class; students must be enrolled — accept either
  const role = req.user!.role;
  if (role === 'teacher' || role === 'admin') {
    const { rows: cls } = await db.query(
      'SELECT 1 FROM classes WHERE id=$1 AND teacher_id=$2',
      [classId, userId],
    );
    if (cls.length === 0) return res.status(403).json({ error: 'Forbidden' });
  } else {
    const { rows: enrollment } = await db.query(
      'SELECT id FROM class_enrollments WHERE class_id=$1 AND student_id=$2',
      [classId, userId],
    );
    if (enrollment.length === 0) {
      return res.status(403).json({ error: 'Not enrolled in this class' });
    }
  }

  // Try Redis class leaderboard (populated by cron every 5 min)
  const REDIS_KEY = `leaderboard:class:${classId}`;
  const members = await redis.zrevrange(REDIS_KEY, 0, 99, 'WITHSCORES');

  if (members.length > 0) {
    const entries = [];
    for (let i = 0; i < members.length; i += 2) {
      const memberId = members[i];
      const score = parseFloat(members[i + 1]) / 100;
      entries.push({ userId: memberId, returnPct: score, rank: Math.floor(i / 2) + 1 });
    }
    // Enrich with user data
    const enriched = await Promise.all(
      entries.map(async (e) => {
        const { rows } = await db.query(
          `SELECT u.username, u.avatar_url, ux.current_level, l.name AS level_name, p.total_value
           FROM users u
           JOIN user_xp ux ON ux.user_id=u.id
           JOIN levels l ON l.id=ux.current_level
           JOIN portfolios p ON p.id=(
             SELECT portfolio_id FROM class_enrollments WHERE class_id=$2 AND student_id=u.id LIMIT 1
           )
           WHERE u.id=$1`,
          [e.userId, classId],
        );
        return rows.length ? { ...e, ...rows[0] } : e;
      }),
    );
    return res.json({ data: enriched });
  }

  // Fallback: DB query
  const { rows } = await db.query(
    `SELECT u.id AS user_id, u.username, u.avatar_url,
       ux.current_level, l.name AS level_name,
       p.total_value, p.total_return_pct AS return_pct,
       ROW_NUMBER() OVER (ORDER BY p.total_return_pct DESC NULLS LAST) AS rank
     FROM class_enrollments ce
     JOIN users u ON u.id=ce.student_id
     JOIN portfolios p ON p.id=ce.portfolio_id
     JOIN user_xp ux ON ux.user_id=u.id
     JOIN levels l ON l.id=ux.current_level
     WHERE ce.class_id=$1
     ORDER BY p.total_return_pct DESC NULLS LAST`,
    [classId],
  );
  return res.json({ data: rows });
}

const LEADERBOARD_KEY = 'leaderboard:global';

export async function getGlobalLeaderboard(_req: Request, res: Response) {
  // Try Redis sorted set first (score = return_pct * 100 to avoid float issues)
  const members = await redis.zrevrange(LEADERBOARD_KEY, 0, 99, 'WITHSCORES');
  if (members.length > 0) {
    const entries = [];
    for (let i = 0; i < members.length; i += 2) {
      const userId = members[i];
      const score = parseFloat(members[i + 1]) / 100;
      entries.push({ userId, returnPct: score, rank: Math.floor(i / 2) + 1 });
    }
    // Enrich with user data
    const enriched = await Promise.all(
      entries.map(async (e) => {
        const { rows } = await db.query(
          `SELECT u.username, u.avatar_url, ux.current_level, l.name AS level_name, p.total_value
           FROM users u
           JOIN user_xp ux ON ux.user_id=u.id
           JOIN levels l ON l.id=ux.current_level
           JOIN portfolios p ON p.user_id=u.id AND p.is_active=true
           WHERE u.id=$1`,
          [e.userId],
        );
        return rows.length ? { ...e, ...rows[0] } : e;
      }),
    );
    return res.json({ data: enriched });
  }

  // Fallback to DB
  const { rows } = await db.query(
    `SELECT u.id AS user_id, u.username, u.avatar_url, ux.current_level,
       l.name AS level_name, p.total_value, p.total_return_pct AS return_pct,
       ROW_NUMBER() OVER (ORDER BY p.total_return_pct DESC) AS rank
     FROM users u
     JOIN portfolios p ON p.user_id=u.id AND p.is_active=true
     JOIN user_xp ux ON ux.user_id=u.id
     JOIN levels l ON l.id=ux.current_level
     ORDER BY p.total_return_pct DESC
     LIMIT 100`,
  );
  return res.json({ data: rows });
}

export async function getMyRank(req: Request, res: Response) {
  const userId = req.user!.userId;
  const rank = await redis.zrevrank(LEADERBOARD_KEY, userId);
  const score = await redis.zscore(LEADERBOARD_KEY, userId);

  if (rank !== null) {
    return res.json({ data: { rank: rank + 1, returnPct: score ? parseFloat(score) / 100 : 0 } });
  }

  const { rows } = await db.query(
    `SELECT COUNT(*) + 1 AS rank FROM portfolios
     WHERE total_return_pct > (SELECT total_return_pct FROM portfolios WHERE user_id=$1 AND is_active=true)
     AND is_active=true`,
    [userId],
  );
  return res.json({ data: { rank: parseInt(rows[0].rank), returnPct: 0 } });
}

export async function refreshLeaderboard() {
  const { rows } = await db.query(
    'SELECT user_id, total_return_pct FROM portfolios WHERE is_active=true',
  );
  const pipeline = redis.pipeline();
  pipeline.del(LEADERBOARD_KEY);
  for (const row of rows) {
    pipeline.zadd(LEADERBOARD_KEY, parseFloat(row.total_return_pct) * 100, row.user_id);
  }
  await pipeline.exec();
}

// T3.5: Refresh Redis class leaderboard keys for all active classes
export async function refreshClassLeaderboards() {
  const { rows: classes } = await db.query(
    'SELECT id FROM classes WHERE is_active=true',
  );
  for (const cls of classes) {
    const { rows } = await db.query(
      `SELECT ce.student_id, p.total_return_pct
       FROM class_enrollments ce
       JOIN portfolios p ON p.id=ce.portfolio_id
       WHERE ce.class_id=$1`,
      [cls.id],
    );
    const REDIS_KEY = `leaderboard:class:${cls.id}`;
    const pipeline = redis.pipeline();
    pipeline.del(REDIS_KEY);
    for (const row of rows) {
      // Guard against NULL total_return_pct (new portfolios with no trades)
      pipeline.zadd(REDIS_KEY, parseFloat(row.total_return_pct ?? 0) * 100, row.student_id);
    }
    await pipeline.exec();
  }
}
