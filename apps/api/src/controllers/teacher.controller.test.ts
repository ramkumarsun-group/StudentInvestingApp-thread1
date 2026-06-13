import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../config/db', () => ({
  db: { query: vi.fn() },
}));

import { getTeacherDashboard, createClass, getTeacherClasses, joinClass, getMyClasses, getClassDetail, exportClassReport } from './teacher.controller';
import { db } from '../config/db';

// ── Helpers ─────────────────────────────────────────────────────────────────

function mockRes() {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
  return res;
}

function teacherReq(userId = 'teacher-uuid-1'): Request {
  return {
    user: { userId, role: 'teacher', isPro: false },
    params: {},
    body: {},
  } as unknown as Request;
}

function studentReq(userId = 'student-uuid-1'): Request {
  return {
    user: { userId, role: 'student', isPro: false },
    params: {},
    body: {},
  } as unknown as Request;
}

// ── getTeacherDashboard() — T3.1 ──────────────────────────────────────────────

describe('getTeacherDashboard() — T3.1', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('T3.1 — returns 200 with class_count and student_count for teacher', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ class_count: 3, student_count: 72 }],
      rowCount: 1,
    } as never);

    const req = teacherReq();
    const res = mockRes();

    await getTeacherDashboard(req, res);

    expect(res.json).toHaveBeenCalledWith({
      data: { class_count: 3, student_count: 72 },
    });
    expect(vi.mocked(db.query)).toHaveBeenCalledWith(
      expect.stringContaining('c.teacher_id = $1'),
      ['teacher-uuid-1'],
    );
  });

  it('T3.1 — returns zeros when teacher has no active classes', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ class_count: 0, student_count: 0 }],
      rowCount: 1,
    } as never);

    const req = teacherReq('teacher-no-classes');
    const res = mockRes();

    await getTeacherDashboard(req, res);

    expect(res.json).toHaveBeenCalledWith({
      data: { class_count: 0, student_count: 0 },
    });
  });

  it('T3.1 — query filters only active classes (c.is_active = true)', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ class_count: 1, student_count: 5 }],
      rowCount: 1,
    } as never);

    const req = teacherReq();
    const res = mockRes();

    await getTeacherDashboard(req, res);

    const queryArg = vi.mocked(db.query).mock.calls[0][0] as string;
    expect(queryArg).toContain('c.is_active = true');
    // Must NOT reference ce.is_active (that column doesn't exist on class_enrollments)
    expect(queryArg).not.toContain('ce.is_active');
  });
});

// ── requireRole middleware — 403 for students (T3.1) ─────────────────────────
// Note: requireRole is tested via integration in the middleware layer.
// This test validates the controller itself is never reached with a wrong role,
// by simulating what happens if the middleware were bypassed (defence in depth).

describe('getTeacherDashboard() — role guard (T3.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('T3.1 — still returns data if called directly with student user (middleware is the true guard)', async () => {
    // The controller itself does not check role — requireRole middleware does.
    // This test documents that behaviour and confirms the DB query uses req.user.userId.
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ class_count: 0, student_count: 0 }],
      rowCount: 1,
    } as never);

    const req = studentReq();
    const res = mockRes();

    await getTeacherDashboard(req, res);

    // Controller itself doesn't 403 — that's requireRole's job
    expect(res.json).toHaveBeenCalledWith({ data: { class_count: 0, student_count: 0 } });
    expect(vi.mocked(db.query)).toHaveBeenCalledWith(
      expect.any(String),
      ['student-uuid-1'],
    );
  });
});

// ── createClass() — T3.2 ─────────────────────────────────────────────────────

describe('createClass() — T3.2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createClassReq(body = {}, userId = 'teacher-uuid-1'): Request {
    return {
      user: { userId, role: 'teacher', isPro: false },
      body: { name: 'AP Finance Period 1', semester: 'Fall 2025', academicYear: '2025-2026', ...body },
      params: {},
    } as unknown as Request;
  }

  it('T3.2-AC1 — returns 201 with join_code (6-char uppercase alphanumeric)', async () => {
    const dbMock = vi.mocked(db.query);
    // teacher school lookup
    dbMock.mockResolvedValueOnce({ rows: [{ school_id: null }], rowCount: 1 } as never);
    // join_code uniqueness check (not taken)
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    // INSERT classes
    dbMock.mockResolvedValueOnce({
      rows: [{
        id: 'class-uuid-1', name: 'AP Finance Period 1', join_code: 'AB12CD',
        semester: 'Fall 2025', academic_year: '2025-2026',
        starting_cash: 100000, is_active: true, created_at: '2026-04-29T00:00:00.000Z',
      }],
      rowCount: 1,
    } as never);

    const req = createClassReq();
    const res = mockRes();

    await createClass(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    const responseArg = vi.mocked(res.json).mock.calls[0][0] as { data: { join_code: string } };
    expect(responseArg.data.join_code).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('T3.2-AC1 — response includes id, name, created_at', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({ rows: [{ school_id: null }], rowCount: 1 } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    dbMock.mockResolvedValueOnce({
      rows: [{
        id: 'class-uuid-2', name: 'Intro to Investing', join_code: 'XY34ZW',
        semester: null, academic_year: null,
        starting_cash: 100000, is_active: true, created_at: '2026-04-29T00:00:00.000Z',
      }],
      rowCount: 1,
    } as never);

    const req = createClassReq({ name: 'Intro to Investing', semester: '', academicYear: '' });
    const res = mockRes();

    await createClass(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    const responseArg = vi.mocked(res.json).mock.calls[0][0] as { data: { id: string; name: string; created_at: string } };
    expect(responseArg.data.id).toBe('class-uuid-2');
    expect(responseArg.data.name).toBe('Intro to Investing');
    expect(responseArg.data.created_at).toBeTruthy();
  });

  it('T3.2 — duplicate class name is allowed (names are not unique) → 201', async () => {
    // Same name can be created again — only join_code must be unique
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({ rows: [{ school_id: null }], rowCount: 1 } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    dbMock.mockResolvedValueOnce({
      rows: [{
        id: 'class-uuid-3', name: 'AP Finance Period 1', join_code: 'DUPE12',
        semester: null, academic_year: null,
        starting_cash: 100000, is_active: true, created_at: '2026-04-29T00:00:00.000Z',
      }],
      rowCount: 1,
    } as never);

    const req = createClassReq({ name: 'AP Finance Period 1' });
    const res = mockRes();

    await createClass(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
  });
});

// ── getTeacherClasses() — T3.2 ────────────────────────────────────────────────

describe('getTeacherClasses() — T3.2', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('T3.2-AC3 — returns classes array with student_count and created_at', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [
        {
          id: 'c1', name: 'AP Finance', join_code: 'AB12CD', student_count: '12',
          semester: 'Fall 2025', academic_year: '2025-2026',
          created_at: '2026-04-29T00:00:00.000Z', is_active: true,
        },
      ],
      rowCount: 1,
    } as never);

    const req = teacherReq();
    const res = mockRes();

    await getTeacherClasses(req, res);

    expect(res.json).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'c1',
          join_code: 'AB12CD',
          student_count: '12',
          created_at: '2026-04-29T00:00:00.000Z',
        }),
      ]),
    });
  });

  it('T3.2-AC3 — returns empty array when teacher has no classes', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = teacherReq('teacher-empty');
    const res = mockRes();

    await getTeacherClasses(req, res);

    expect(res.json).toHaveBeenCalledWith({ data: [] });
  });
});

// ── joinClass() — T3.3 ───────────────────────────────────────────────────────

describe('joinClass() — T3.3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function joinReq(joinCode = 'AB12CD', studentId = 'student-uuid-1'): Request {
    return {
      user: { userId: studentId, role: 'student', isPro: false },
      body: { joinCode },
      params: {},
    } as unknown as Request;
  }

  it('T3.3-AC1 — valid join code → 201, enrollment and portfolio created', async () => {
    const dbMock = vi.mocked(db.query);
    // class lookup
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', starting_cash: 50000, is_active: true }],
      rowCount: 1,
    } as never);
    // duplicate enrollment check
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    // INSERT portfolios
    dbMock.mockResolvedValueOnce({ rows: [{ id: 'port-uuid-1' }], rowCount: 1 } as never);
    // INSERT class_enrollments
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never);

    const req = joinReq();
    const res = mockRes();

    await joinClass(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      data: { classId: 'class-uuid-1', portfolioId: 'port-uuid-1' },
    });
  });

  it('T3.3-AC1 — class portfolio created with is_active=false (does not shadow global portfolio)', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', starting_cash: 50000, is_active: true }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    dbMock.mockResolvedValueOnce({ rows: [{ id: 'port-uuid-1' }], rowCount: 1 } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never);

    const req = joinReq();
    const res = mockRes();

    await joinClass(req, res);

    // The INSERT portfolios SQL must include is_active=false (hardcoded in SQL, not a param)
    const portfolioInsertCall = dbMock.mock.calls[2];
    expect(portfolioInsertCall[0]).toContain('is_active');
    // false is a SQL literal in the VALUES clause, not a bind param — check the SQL string
    expect(portfolioInsertCall[0]).toContain('false');
  });

  it('T3.3-AC1 — class portfolio uses class starting_cash as virtual_cash', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-2', name: 'Econ 101', join_code: 'XY34ZW', starting_cash: 25000, is_active: true }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);
    dbMock.mockResolvedValueOnce({ rows: [{ id: 'port-uuid-2' }], rowCount: 1 } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 1 } as never);

    const req = joinReq('XY34ZW');
    const res = mockRes();

    await joinClass(req, res);

    const portfolioInsertParams = dbMock.mock.calls[2][1] as unknown[];
    // Params: [studentId, name, starting_cash] → starting_cash is index 2
    expect(portfolioInsertParams[2]).toBe(25000);
  });

  it('T3.3-AC2 — invalid/non-existent join code → 404', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = joinReq('BADCOD');
    const res = mockRes();

    await joinClass(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Class not found' });
  });

  it('T3.3-AC3 — already enrolled → 409 Already enrolled', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', starting_cash: 50000, is_active: true }],
      rowCount: 1,
    } as never);
    // enrollment exists
    dbMock.mockResolvedValueOnce({ rows: [{ id: 'enroll-1' }], rowCount: 1 } as never);

    const req = joinReq();
    const res = mockRes();

    await joinClass(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({ error: 'Already enrolled' });
  });
});

// ── getMyClasses() — T3.3 ────────────────────────────────────────────────────

describe('getMyClasses() — T3.3', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('T3.3-AC4 — returns enrolled classes with teacher_name, student_count, enrolled_at', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{
        id: 'class-1', name: 'AP Finance', join_code: 'AB12CD',
        teacher_name: 'ms_smith', student_count: '15',
        enrolled_at: '2026-04-29T10:00:00.000Z', semester: 'Spring 2026',
      }],
      rowCount: 1,
    } as never);

    const req = teacherReq('student-uuid-1');
    const res = mockRes();

    await getMyClasses(req, res);

    expect(res.json).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          id: 'class-1',
          teacher_name: 'ms_smith',
          enrolled_at: '2026-04-29T10:00:00.000Z',
        }),
      ]),
    });
  });

  it('T3.3 — returns empty array when student not enrolled in any class', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = teacherReq('student-no-class');
    const res = mockRes();

    await getMyClasses(req, res);

    expect(res.json).toHaveBeenCalledWith({ data: [] });
  });

  it('T3.3 — getMyClasses query selects ce.enrolled_at (AC4 join date requirement)', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = teacherReq();
    const res = mockRes();

    await getMyClasses(req, res);

    const queryArg = vi.mocked(db.query).mock.calls[0][0] as string;
    expect(queryArg).toContain('enrolled_at');
  });
});

// ── getClassDetail() — T3.4 ──────────────────────────────────────────────────

describe('getClassDetail() — T3.4', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function classDetailReq(classId = 'class-uuid-1', userId = 'teacher-uuid-1'): Request {
    return {
      user: { userId, role: 'teacher', isPro: false },
      params: { classId },
      body: {},
    } as unknown as Request;
  }

  const mockStudentRow = {
    id: 'student-1', username: 'alice', avatar_url: null,
    total_value: 105000, total_return_pct: 5.0,
    total_xp: 200, current_level: 2, level_name: 'Novice',
    lessons_completed: '3',
    trades_placed: '7',
    last_active: '2026-04-28T10:00:00.000Z',
  };

  it('T3.4-AC1 — returns students with trades_placed field', async () => {
    const dbMock = vi.mocked(db.query);
    // class ownership check
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', semester: 'Spring 2026' }],
      rowCount: 1,
    } as never);
    // students query
    dbMock.mockResolvedValueOnce({ rows: [mockStudentRow], rowCount: 1 } as never);

    const req = classDetailReq();
    const res = mockRes();

    await getClassDetail(req, res);

    const responseArg = vi.mocked(res.json).mock.calls[0][0] as {
      data: { students: { trades_placed: string }[] };
    };
    expect(responseArg.data.students[0].trades_placed).toBe('7');
  });

  it('T3.4-AC1 — returns students with last_active field (ISO string or null)', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', semester: 'Spring 2026' }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({ rows: [mockStudentRow], rowCount: 1 } as never);

    const req = classDetailReq();
    const res = mockRes();

    await getClassDetail(req, res);

    const responseArg = vi.mocked(res.json).mock.calls[0][0] as {
      data: { students: { last_active: string | null }[] };
    };
    expect(responseArg.data.students[0].last_active).toBe('2026-04-28T10:00:00.000Z');
  });

  it('T3.4-AC1 — student with no activity has last_active: null', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', semester: 'Spring 2026' }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({
      rows: [{ ...mockStudentRow, trades_placed: '0', last_active: null }],
      rowCount: 1,
    } as never);

    const req = classDetailReq();
    const res = mockRes();

    await getClassDetail(req, res);

    const responseArg = vi.mocked(res.json).mock.calls[0][0] as {
      data: { students: { last_active: string | null; trades_placed: string }[] };
    };
    expect(responseArg.data.students[0].last_active).toBeNull();
    expect(responseArg.data.students[0].trades_placed).toBe('0');
  });

  it('T3.4-AC3 — returns empty students array when no students enrolled', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', semester: 'Spring 2026' }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = classDetailReq();
    const res = mockRes();

    await getClassDetail(req, res);

    const responseArg = vi.mocked(res.json).mock.calls[0][0] as { data: { students: unknown[] } };
    expect(responseArg.data.students).toEqual([]);
  });

  it('T3.4 — returns 404 when class does not belong to teacher', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = classDetailReq('class-uuid-other', 'teacher-uuid-1');
    const res = mockRes();

    await getClassDetail(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('T3.4 — query uses GREATEST for last_active and orders by total_return_pct DESC NULLS LAST', async () => {
    const dbMock = vi.mocked(db.query);
    dbMock.mockResolvedValueOnce({
      rows: [{ id: 'class-uuid-1', name: 'AP Finance', join_code: 'AB12CD', semester: 'Spring 2026' }],
      rowCount: 1,
    } as never);
    dbMock.mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = classDetailReq();
    const res = mockRes();

    await getClassDetail(req, res);

    const studentsQuery = dbMock.mock.calls[1][0] as string;
    expect(studentsQuery).toContain('GREATEST');
    expect(studentsQuery).toContain('trades_placed');
    expect(studentsQuery).toContain('NULLS LAST');
  });
});

// ── T3.8: exportClassReport() ─────────────────────────────────────────────────

describe('exportClassReport() — T3.8', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function exportReq(teacherId = 'teacher-1', classId = 'class-1'): Request {
    return {
      user: { userId: teacherId, role: 'teacher' },
      params: { classId },
    } as unknown as Request;
  }

  function exportRes() {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
      setHeader: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
    } as unknown as Response;
    return res;
  }

  it('T3.8 — returns 404 when class not found or belongs to another teacher', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ error: 'Class not found' });
  });

  it('T3.8 — sets Content-Type: text/csv header', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'AP Finance' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // no students

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv');
  });

  it('T3.8 — sets Content-Disposition with filename matching {class-name}-report-{YYYY-MM-DD}.csv', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'AP Finance Period 1' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    const dateStr = new Date().toISOString().slice(0, 10);
    const dispositionCall = vi.mocked(res.setHeader).mock.calls.find(
      ([header]) => header === 'Content-Disposition',
    );
    expect(dispositionCall).toBeDefined();
    const value = dispositionCall![1] as string;
    expect(value).toContain(`AP-Finance-Period-1-report-${dateStr}.csv`);
  });

  it('T3.8 — CSV first row is exact header string', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'Test Class' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    const csv = vi.mocked(res.send).mock.calls[0][0] as string;
    const firstRow = csv.split('\n')[0];
    expect(firstRow).toBe(
      'Display Name,Portfolio Return %,XP Total,Current Level,Modules Completed,Lessons Completed,Trades Placed,Streak Days,Last Active',
    );
  });

  it('T3.8 — empty class exports header row only (no data rows)', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'Empty Class' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    const csv = vi.mocked(res.send).mock.calls[0][0] as string;
    const rows = csv.split('\n').filter(Boolean);
    expect(rows).toHaveLength(1); // header only
  });

  it('T3.8 — data rows contain student values in correct column order', async () => {
    const student = {
      'Display Name': 'alice',
      'Portfolio Return %': '12.34',
      'XP Total': 500,
      'Current Level': 3,
      'Modules Completed': '2',
      'Lessons Completed': '8',
      'Trades Placed': '15',
      'Streak Days': 7,
      'Last Active': '2026-04-28',
    };

    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'Finance 101' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [student], rowCount: 1 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    const csv = vi.mocked(res.send).mock.calls[0][0] as string;
    const dataRow = csv.split('\n')[1];
    expect(dataRow).toContain('"alice"');
    expect(dataRow).toContain('"12.34"');
    expect(dataRow).toContain('"2026-04-28"');
  });

  it('T3.8 — username with comma is correctly quoted by JSON.stringify', async () => {
    const student = {
      'Display Name': 'Smith, John',
      'Portfolio Return %': '5.00',
      'XP Total': 100, 'Current Level': 1,
      'Modules Completed': '0', 'Lessons Completed': '0',
      'Trades Placed': '0', 'Streak Days': 0, 'Last Active': null,
    };

    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'Class' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [student], rowCount: 1 } as never);

    const res = exportRes();
    await exportClassReport(exportReq(), res);

    const csv = vi.mocked(res.send).mock.calls[0][0] as string;
    const dataRow = csv.split('\n')[1];
    // JSON.stringify('Smith, John') → '"Smith, John"' — comma inside quotes
    expect(dataRow).toContain('"Smith, John"');
  });

  it('T3.8 — SQL query uses completed_at (not updated_at)', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ name: 'Class' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await exportClassReport(exportReq(), exportRes());

    const sql = vi.mocked(db.query).mock.calls[1][0] as string;
    expect(sql).toContain('completed_at');
    expect(sql).not.toContain('updated_at');
  });
});
