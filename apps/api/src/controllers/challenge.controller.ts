import { Request, Response } from 'express';
import { db } from '../config/db';

export async function getChallenges(req: Request, res: Response) {
  const userId = req.user!.userId;
  // T3.7: include scheduled (upcoming) challenges and completed challenges from last 7 days
  const { rows } = await db.query(
    `SELECT c.*,
       cp.is_completed, cp.current_value, cp.rank AS my_rank,
       COUNT(cp2.id) AS participant_count
     FROM challenges c
     LEFT JOIN challenge_participants cp ON cp.challenge_id=c.id AND cp.user_id=$1
     LEFT JOIN challenge_participants cp2 ON cp2.challenge_id=c.id
     WHERE (
       c.status IN ('active','scheduled')
       OR (c.status='completed' AND c.ends_at >= NOW() - INTERVAL '7 days')
     )
     AND (c.class_id IS NULL OR c.class_id IN (
       SELECT class_id FROM class_enrollments WHERE student_id=$1
     ))
     GROUP BY c.id, cp.is_completed, cp.current_value, cp.rank
     ORDER BY CASE c.status WHEN 'active' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END, c.ends_at ASC
     LIMIT 50`,
    [userId],
  );
  return res.json({ data: rows });
}

export async function joinChallenge(req: Request, res: Response) {
  const { id } = req.params;
  const userId = req.user!.userId;

  const { rows: ch } = await db.query('SELECT * FROM challenges WHERE id=$1 AND status=$2', [id, 'active']);
  if (ch.length === 0) return res.status(404).json({ error: 'Challenge not found or not active' });

  await db.query(
    'INSERT INTO challenge_participants(challenge_id, user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',
    [id, userId],
  );
  return res.status(201).json({ data: { joined: true } });
}

export async function getChallengeDetail(req: Request, res: Response) {
  const { id } = req.params;
  const userId = req.user!.userId;

  const { rows: ch } = await db.query('SELECT * FROM challenges WHERE id=$1', [id]);
  if (ch.length === 0) return res.status(404).json({ error: 'Challenge not found' });

  const { rows: participants } = await db.query(
    `SELECT u.username, u.avatar_url, cp.current_value, cp.rank, cp.is_completed
     FROM challenge_participants cp
     JOIN users u ON u.id=cp.user_id
     WHERE cp.challenge_id=$1
     ORDER BY cp.rank ASC NULLS LAST
     LIMIT 50`,
    [id],
  );

  const { rows: me } = await db.query(
    'SELECT * FROM challenge_participants WHERE challenge_id=$1 AND user_id=$2',
    [id, userId],
  );

  return res.json({ data: { ...ch[0], participants, myProgress: me[0] ?? null } });
}

export async function createChallenge(req: Request, res: Response) {
  // T3.6: classId comes from URL param (:classId) — fall back to body for backwards compat
  const classId = req.params.classId ?? req.body.classId ?? null;
  const teacherId = req.user!.userId;
  const { title, description, challengeType, targetValue, xpReward, startsAt, endsAt } = req.body;

  // Fix #10: verify teacher owns the class before creating a challenge for it
  if (classId) {
    const { rows: cls } = await db.query(
      'SELECT 1 FROM classes WHERE id=$1 AND teacher_id=$2',
      [classId, teacherId],
    );
    if (cls.length === 0) return res.status(403).json({ error: 'Forbidden' });
  }

  const { rows } = await db.query(
    `INSERT INTO challenges(class_id, created_by, title, description, challenge_type, target_value, xp_reward, starts_at, ends_at, status)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'scheduled') RETURNING *`,
    [classId, teacherId, title, description, challengeType, targetValue, xpReward || 200, startsAt, endsAt],
  );
  return res.status(201).json({ data: rows[0] });
}

export async function getClassChallenges(req: Request, res: Response) {
  const { classId } = req.params;
  const teacherId = req.user!.userId;

  // Fix #10: verify teacher owns the class before exposing its challenge list
  const { rows: cls } = await db.query(
    'SELECT 1 FROM classes WHERE id=$1 AND teacher_id=$2',
    [classId, teacherId],
  );
  if (cls.length === 0) return res.status(403).json({ error: 'Forbidden' });

  const { rows } = await db.query(
    `SELECT c.*,
       COUNT(cp.id) AS participant_count
     FROM challenges c
     LEFT JOIN challenge_participants cp ON cp.challenge_id=c.id
     WHERE c.class_id=$1
     GROUP BY c.id
     ORDER BY c.starts_at DESC`,
    [classId],
  );
  return res.json({ data: rows });
}
