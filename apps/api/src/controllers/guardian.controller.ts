import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { db } from '../config/db';

// ── T3.10: Guardian / Parent read-only access ─────────────────────────────────

/**
 * POST /guardian/invite
 * Minor students send a guardian invite to a guardian's email address.
 * Limit: one active (pending, non-expired) invite per student.
 */
export async function sendGuardianInvite(req: Request, res: Response) {
  const studentId = req.user!.userId;
  const { guardianEmail } = req.body;

  if (!guardianEmail || typeof guardianEmail !== 'string') {
    return res.status(400).json({ error: 'guardianEmail is required' });
  }

  // Only minor students can send guardian invites
  const { rows: student } = await db.query(
    'SELECT is_minor FROM users WHERE id=$1',
    [studentId],
  );
  if (!student[0]?.is_minor) {
    return res.status(403).json({ error: 'Only minor accounts can send guardian invites' });
  }

  // Limit: one active invite per student
  const { rows: existing } = await db.query(
    `SELECT id FROM guardian_links
     WHERE student_id=$1 AND status='pending' AND expires_at > NOW()`,
    [studentId],
  );
  if (existing.length > 0) {
    return res.status(409).json({ error: 'A pending invite already exists. Cancel it first.' });
  }

  const token = crypto.randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO guardian_links(student_id, invite_token, invite_email)
     VALUES($1, $2, $3)`,
    [studentId, token, guardianEmail.toLowerCase().trim()],
  );

  // MVP: log URL to stdout; replace with email service in production
  // Fix #36: only log in development — avoid leaking invite tokens in production logs
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000';
  const inviteUrl = `${appUrl}/guardian-accept?token=${token}`;
  if (process.env.NODE_ENV === 'development') {
    console.log(`[T3.10] Guardian invite URL: ${inviteUrl}`);
  }

  return res.status(201).json({ data: { inviteUrl, message: 'Invite sent' } });
}

/**
 * GET /guardian/pending-invite
 * Returns the current pending (non-expired) invite for the authenticated student.
 */
export async function getPendingInvite(req: Request, res: Response) {
  const studentId = req.user!.userId;

  const { rows } = await db.query(
    `SELECT id, invite_email, status, expires_at, created_at
     FROM guardian_links
     WHERE student_id=$1 AND status='pending' AND expires_at > NOW()
     ORDER BY created_at DESC
     LIMIT 1`,
    [studentId],
  );

  return res.json({ data: rows[0] ?? null });
}

/**
 * POST /guardian/accept  (no auth required — token-based)
 * Guardian clicks the invite link, sets a password, and their account is linked.
 */
export async function acceptGuardianInvite(req: Request, res: Response) {
  const { token, password } = req.body;

  if (!token || !password) {
    return res.status(400).json({ error: 'token and password are required' });
  }

  // Fix #28: enforce minimum password length server-side
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }

  // Validate invite: must be pending and not expired
  const { rows: link } = await db.query(
    `SELECT * FROM guardian_links
     WHERE invite_token=$1 AND status='pending' AND expires_at > NOW()`,
    [token],
  );
  if (link.length === 0) {
    return res.status(404).json({ error: 'Invite not found or expired' });
  }

  const guardianEmail = link[0].invite_email as string;

  // Fix #27: reject if the email belongs to an existing student — cannot demote to guardian
  // Fix #29: wrap the entire account-creation + link acceptance in a transaction
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // Check if a user with this email already exists
    const { rows: existing } = await client.query(
      'SELECT id, role FROM users WHERE email=$1',
      [guardianEmail],
    );

    let guardianId: string;
    if (existing.length > 0) {
      const existingRole = existing[0].role as string;

      // Fix #27: never overwrite an existing student/teacher account with guardian role
      if (existingRole === 'student' || existingRole === 'teacher') {
        await client.query('ROLLBACK');
        return res.status(409).json({
          error: `An active ${existingRole} account already exists for this email. Use a different email address.`,
        });
      }

      guardianId = existing[0].id as string;
      // Upgrade role to guardian if not already (e.g. former guardian re-accepting an invite)
      await client.query(`UPDATE users SET role='guardian' WHERE id=$1`, [guardianId]);
    } else {
      // Create a new guardian user (no date_of_birth required — use sentinel value)
      const username = `guardian_${crypto.randomBytes(4).toString('hex')}`;
      const hash = await bcrypt.hash(password as string, 12);
      const { rows: newUser } = await client.query(
        `INSERT INTO users(email, username, password_hash, role, date_of_birth, is_minor)
         VALUES($1,$2,$3,'guardian','1970-01-01',false) RETURNING id`,
        [guardianEmail, username, hash],
      );
      guardianId = newUser[0].id as string;
    }

    // Link the guardian to the student
    await client.query(
      `UPDATE guardian_links SET guardian_id=$1, status='accepted' WHERE id=$2`,
      [guardianId, link[0].id],
    );

    await client.query('COMMIT');
    return res.status(200).json({ data: { guardianId, message: 'Account linked' } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * GET /guardian/dashboard
 * Guardian-only: returns a read-only summary of the linked student's activity.
 * No holdings detail — aggregate totals only.
 */
export async function getGuardianDashboard(req: Request, res: Response) {
  const guardianId = req.user!.userId;

  // Find linked student
  const { rows: links } = await db.query(
    `SELECT gl.student_id, u.username, u.avatar_url
     FROM guardian_links gl
     JOIN users u ON u.id=gl.student_id
     WHERE gl.guardian_id=$1 AND gl.status='accepted'`,
    [guardianId],
  );
  if (links.length === 0) {
    return res.status(404).json({ error: 'No linked student found' });
  }

  const studentId = links[0].student_id as string;

  // Fetch read-only aggregate data — no holdings detail
  // Fix #32: also count distinct modules completed
  const [portfolioRes, xpRes, streakRes, badgeRes, progressRes, modulesRes] = await Promise.all([
    db.query('SELECT total_value FROM portfolios WHERE user_id=$1 AND is_active=true', [studentId]),
    db.query('SELECT total_xp, current_level FROM user_xp WHERE user_id=$1', [studentId]),
    db.query('SELECT current_streak, longest_streak FROM streaks WHERE user_id=$1', [studentId]),
    db.query('SELECT COUNT(*) AS badge_count FROM user_badges WHERE user_id=$1', [studentId]),
    db.query(
      `SELECT COUNT(*) AS lessons_completed FROM user_lesson_progress
       WHERE user_id=$1 AND status='completed'`,
      [studentId],
    ),
    db.query(
      `SELECT COUNT(DISTINCT l.module_id) AS modules_completed
       FROM user_lesson_progress ulp
       JOIN lessons l ON l.id=ulp.lesson_id
       WHERE ulp.user_id=$1 AND ulp.status='completed'`,
      [studentId],
    ),
  ]);

  return res.json({
    data: {
      student: {
        username: links[0].username as string,
        avatarUrl: links[0].avatar_url as string | null,
      },
      portfolioValue: portfolioRes.rows[0]?.total_value ?? 0,
      xp: xpRes.rows[0] ?? { total_xp: 0, current_level: 1 },
      streak: streakRes.rows[0] ?? { current_streak: 0, longest_streak: 0 },
      badgeCount: parseInt(badgeRes.rows[0]?.badge_count ?? '0', 10),
      lessonsCompleted: parseInt(progressRes.rows[0]?.lessons_completed ?? '0', 10),
      modulesCompleted: parseInt(modulesRes.rows[0]?.modules_completed ?? '0', 10),
    },
  });
}
