import { Request, Response } from 'express';
import { db } from '../config/db';
import { v4 as uuidv4 } from 'uuid';

function generateJoinCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

export async function createClass(req: Request, res: Response) {
  const { name, semester, academicYear, startingCash } = req.body;
  const teacherId = req.user!.userId;

  const { rows: teacher } = await db.query('SELECT school_id FROM users WHERE id=$1', [teacherId]);
  const schoolId = teacher[0]?.school_id;

  let joinCode = generateJoinCode();
  // Ensure uniqueness
  while ((await db.query('SELECT 1 FROM classes WHERE join_code=$1', [joinCode])).rows.length > 0) {
    joinCode = generateJoinCode();
  }

  const { rows } = await db.query(
    `INSERT INTO classes(school_id, teacher_id, name, join_code, semester, academic_year, starting_cash)
     VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [schoolId, teacherId, name, joinCode, semester || null, academicYear || null, startingCash || 100000],
  );
  return res.status(201).json({ data: rows[0] });
}

export async function getTeacherClasses(req: Request, res: Response) {
  const { rows } = await db.query(
    `SELECT c.*, COUNT(ce.id) AS student_count
     FROM classes c
     LEFT JOIN class_enrollments ce ON ce.class_id=c.id
     WHERE c.teacher_id=$1
     GROUP BY c.id
     ORDER BY c.created_at DESC`,
    [req.user!.userId],
  );
  return res.json({ data: rows });
}

export async function getClassDetail(req: Request, res: Response) {
  const { classId } = req.params;
  const { rows: cls } = await db.query('SELECT * FROM classes WHERE id=$1 AND teacher_id=$2', [classId, req.user!.userId]);
  if (cls.length === 0) return res.status(404).json({ error: 'Class not found' });

  // T3.4: extended with trades_placed and last_active (GREATEST of last trade / last lesson)
  // user_lesson_progress has completed_at (no updated_at column) — use completed_at for activity
  const { rows: students } = await db.query(
    `SELECT u.id, u.username, u.avatar_url,
       p.total_value, p.total_return_pct,
       ux.total_xp, ux.current_level, l.name AS level_name,
       COUNT(DISTINCT CASE WHEN ulp.status='completed' THEN ulp.id END) AS lessons_completed,
       COUNT(DISTINCT o.id) AS trades_placed,
       GREATEST(MAX(o.created_at), MAX(ulp.completed_at)) AS last_active
     FROM class_enrollments ce
     JOIN users u ON u.id=ce.student_id
     LEFT JOIN portfolios p ON p.id=ce.portfolio_id
     LEFT JOIN user_xp ux ON ux.user_id=u.id
     LEFT JOIN levels l ON l.id=ux.current_level
     LEFT JOIN user_lesson_progress ulp ON ulp.user_id=u.id
     -- Fix #5: join orders on class portfolio_id, not user_id, so trades_placed
     -- counts only trades within this class portfolio, not global history
     LEFT JOIN orders o ON o.portfolio_id=ce.portfolio_id
     WHERE ce.class_id=$1
     GROUP BY u.id, p.id, ux.total_xp, ux.current_level, l.name
     ORDER BY p.total_return_pct DESC NULLS LAST`,
    [classId],
  );
  return res.json({ data: { ...cls[0], students } });
}

export async function getClassProgress(req: Request, res: Response) {
  const { classId } = req.params;
  // Fix #1: ownership check prevents teacher from reading another teacher's class data
  const { rows: cls } = await db.query(
    'SELECT id FROM classes WHERE id=$1 AND teacher_id=$2',
    [classId, req.user!.userId],
  );
  if (cls.length === 0) return res.status(404).json({ error: 'Class not found' });

  const { rows } = await db.query(
    `SELECT u.id, u.username,
       COUNT(CASE WHEN ulp.status='completed' THEN 1 END) AS lessons_completed,
       ux.total_xp, s.current_streak
     FROM class_enrollments ce
     JOIN users u ON u.id=ce.student_id
     LEFT JOIN user_lesson_progress ulp ON ulp.user_id=u.id
     LEFT JOIN user_xp ux ON ux.user_id=u.id
     LEFT JOIN streaks s ON s.user_id=u.id
     WHERE ce.class_id=$1
     GROUP BY u.id, ux.total_xp, s.current_streak
     ORDER BY lessons_completed DESC`,
    [classId],
  );
  return res.json({ data: rows });
}

export async function joinClass(req: Request, res: Response) {
  const { joinCode } = req.body;
  const studentId = req.user!.userId;

  const { rows: cls } = await db.query(
    'SELECT * FROM classes WHERE join_code=$1 AND is_active=true',
    [joinCode.toUpperCase()],
  );
  if (cls.length === 0) return res.status(404).json({ error: 'Class not found' });

  const classObj = cls[0];
  // Fix #3: use INSERT ... ON CONFLICT DO NOTHING to eliminate the SELECT-then-INSERT
  // race condition that could create duplicate enrollments under concurrent requests.
  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // Create class-specific portfolio — is_active=false so it does NOT interfere
    // with the student's global portfolio (getPortfolio / getHoldings filter on is_active=true)
    const { rows: port } = await client.query(
      `INSERT INTO portfolios(user_id, name, virtual_cash, total_value, is_active)
       VALUES($1,$2,$3,$3,false) RETURNING id`,
      [studentId, `${classObj.name} Portfolio`, classObj.starting_cash],
    );

    const { rowCount } = await client.query(
      `INSERT INTO class_enrollments(class_id, student_id, portfolio_id)
       VALUES($1,$2,$3) ON CONFLICT (class_id, student_id) DO NOTHING`,
      [classObj.id, studentId, port[0].id],
    );

    if (rowCount === 0) {
      // Already enrolled — roll back the portfolio we just created
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Already enrolled' });
    }

    await client.query('COMMIT');
    return res.status(201).json({ data: { classId: classObj.id, portfolioId: port[0].id } });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getTeacherDashboard(req: Request, res: Response) {
  const teacherId = req.user!.userId;
  // T3.1: class_enrollments has no is_active column — filter on classes.is_active only
  const { rows } = await db.query(
    `SELECT
       COUNT(DISTINCT c.id)::int AS class_count,
       COUNT(DISTINCT ce.student_id)::int AS student_count
     FROM classes c
     LEFT JOIN class_enrollments ce ON ce.class_id = c.id
     WHERE c.teacher_id = $1 AND c.is_active = true`,
    [teacherId],
  );
  return res.json({ data: rows[0] });
}

export async function exportClassReport(req: Request, res: Response) {
  const { classId } = req.params;
  const teacherId = req.user!.userId;

  // Verify ownership
  const { rows: cls } = await db.query(
    'SELECT name FROM classes WHERE id=$1 AND teacher_id=$2',
    [classId, teacherId],
  );
  if (cls.length === 0) return res.status(404).json({ error: 'Class not found' });

  // user_lesson_progress has completed_at (no updated_at) — use completed_at for activity
  // Fix #5/#35: join orders on ce.portfolio_id (class portfolio only); join levels for name
  const { rows } = await db.query(
    `SELECT
       u.username AS "Display Name",
       ROUND(COALESCE(p.total_return_pct, 0)::numeric, 2) AS "Portfolio Return %",
       COALESCE(ux.total_xp, 0) AS "XP Total",
       COALESCE(lv.name, 'Rookie') AS "Current Level",
       COUNT(DISTINCT lsn.module_id) FILTER (WHERE ulp.status='completed') AS "Modules Completed",
       COUNT(DISTINCT ulp.id) FILTER (WHERE ulp.status='completed') AS "Lessons Completed",
       COUNT(DISTINCT o.id) AS "Trades Placed",
       COALESCE(s.current_streak, 0) AS "Streak Days",
       TO_CHAR(GREATEST(MAX(o.created_at), MAX(ulp.completed_at)), 'YYYY-MM-DD') AS "Last Active"
     FROM class_enrollments ce
     JOIN users u ON u.id=ce.student_id
     LEFT JOIN portfolios p ON p.id=ce.portfolio_id
     LEFT JOIN user_xp ux ON ux.user_id=u.id
     LEFT JOIN levels lv ON lv.id=ux.current_level
     LEFT JOIN user_lesson_progress ulp ON ulp.user_id=u.id
     LEFT JOIN lessons lsn ON lsn.id=ulp.lesson_id
     LEFT JOIN orders o ON o.portfolio_id=ce.portfolio_id
     LEFT JOIN streaks s ON s.user_id=u.id
     WHERE ce.class_id=$1
     GROUP BY u.username, p.total_return_pct, ux.total_xp, lv.name, s.current_streak
     ORDER BY p.total_return_pct DESC NULLS LAST`,
    [classId],
  );

  // Build CSV manually — JSON.stringify handles values with commas and quotes
  const headers = [
    'Display Name', 'Portfolio Return %', 'XP Total', 'Current Level',
    'Modules Completed', 'Lessons Completed', 'Trades Placed', 'Streak Days', 'Last Active',
  ];
  const csvRows = [headers.join(',')];
  for (const row of rows) {
    csvRows.push(headers.map((h) => JSON.stringify(row[h] ?? '')).join(','));
  }
  const csv = csvRows.join('\n');

  const date = new Date().toISOString().slice(0, 10);
  const filename = `${cls[0].name.replace(/[^a-z0-9]/gi, '-')}-report-${date}.csv`;

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
}

export async function getMyClasses(req: Request, res: Response) {
  // Fix #6: omit join_code — students must not be able to re-share class join codes
  const { rows } = await db.query(
    `SELECT c.id, c.name, c.semester, u.username AS teacher_name,
       COUNT(ce2.id) AS student_count,
       ce.enrolled_at
     FROM class_enrollments ce
     JOIN classes c ON c.id=ce.class_id
     JOIN users u ON u.id=c.teacher_id
     LEFT JOIN class_enrollments ce2 ON ce2.class_id=c.id
     WHERE ce.student_id=$1
     GROUP BY c.id, u.username, ce.enrolled_at`,
    [req.user!.userId],
  );
  return res.json({ data: rows });
}
