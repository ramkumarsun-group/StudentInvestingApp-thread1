import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock('../config/db', () => ({ db: { query: vi.fn() } }));
vi.mock('bcryptjs', () => ({ default: { hash: vi.fn().mockResolvedValue('hashed-pw') } }));

import {
  sendGuardianInvite,
  acceptGuardianInvite,
  getGuardianDashboard,
  getPendingInvite,
} from './guardian.controller';
import { db } from '../config/db';

// ── Helpers ─────────────────────────────────────────────────────────────────

function mockRes() {
  return {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
}

function makeReq(
  userId = 'student-1',
  role = 'student',
  body: Record<string, unknown> = {},
  params: Record<string, string> = {},
): Request {
  return {
    user: { userId, role },
    body,
    params,
  } as unknown as Request;
}

// ── T3.10: sendGuardianInvite() ───────────────────────────────────────────────

describe('sendGuardianInvite() — T3.10', () => {
  beforeEach(() => vi.clearAllMocks());

  it('T3.10 — minor student can send invite → 201, returns inviteUrl', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ is_minor: true }], rowCount: 1 } as never) // student check
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)                   // no existing invite
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as never);                  // INSERT

    const req = makeReq('student-1', 'student', { guardianEmail: 'parent@example.com' });
    const res = mockRes();
    await sendGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    const data = vi.mocked(res.json).mock.calls[0][0] as { data: { message: string; inviteUrl: string } };
    expect(data.data.message).toBe('Invite sent');
    expect(data.data.inviteUrl).toContain('guardian-accept?token=');
  });

  it('T3.10 — non-minor student gets 403', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ is_minor: false }], rowCount: 1,
    } as never);

    const req = makeReq('student-1', 'student', { guardianEmail: 'parent@example.com' });
    const res = mockRes();
    await sendGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('T3.10 — 409 when pending invite already exists', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ is_minor: true }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [{ id: 'link-1' }], rowCount: 1 } as never); // existing invite

    const req = makeReq('student-1', 'student', { guardianEmail: 'parent@example.com' });
    const res = mockRes();
    await sendGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
  });

  it('T3.10 — 400 when guardianEmail is missing', async () => {
    const req = makeReq('student-1', 'student', {});
    const res = mockRes();
    await sendGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});

// ── T3.10: acceptGuardianInvite() ────────────────────────────────────────────

describe('acceptGuardianInvite() — T3.10', () => {
  beforeEach(() => vi.clearAllMocks());

  it('T3.10 — valid token + password creates new guardian user → 200', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({   // link lookup
        rows: [{ id: 'link-1', invite_email: 'parent@example.com', student_id: 'student-1' }],
        rowCount: 1,
      } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)   // no existing user
      .mockResolvedValueOnce({   // INSERT new guardian user
        rows: [{ id: 'guardian-1' }], rowCount: 1,
      } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as never);  // UPDATE link

    const req = makeReq('anon', 'anon', { token: 'valid-token', password: 'password123' });
    const res = mockRes();
    await acceptGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    const body = vi.mocked(res.json).mock.calls[0][0] as { data: { message: string } };
    expect(body.data.message).toBe('Account linked');
  });

  it('T3.10 — expired or missing token → 404', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq('anon', 'anon', { token: 'expired', password: 'password123' });
    const res = mockRes();
    await acceptGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('T3.10 — already-accepted token → 404 (status no longer pending)', async () => {
    // accepted links won't match the WHERE status='pending' filter — returns empty
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq('anon', 'anon', { token: 'accepted-token', password: 'pw' });
    const res = mockRes();
    await acceptGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('T3.10 — existing email upgrades role to guardian (no new user created)', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({   // link lookup
        rows: [{ id: 'link-1', invite_email: 'parent@example.com', student_id: 'student-1' }],
        rowCount: 1,
      } as never)
      .mockResolvedValueOnce({ rows: [{ id: 'existing-user-1' }], rowCount: 1 } as never) // existing user
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as never)  // UPDATE role
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as never); // UPDATE link

    const req = makeReq('anon', 'anon', { token: 'valid-token', password: 'pw' });
    const res = mockRes();
    await acceptGuardianInvite(req, res);

    const queries = vi.mocked(db.query).mock.calls.map((c) => c[0] as string);
    // Should UPDATE role, not INSERT a new user
    expect(queries.some((q) => q.includes("SET role='guardian'"))).toBe(true);
    expect(queries.some((q) => q.includes('INSERT INTO users'))).toBe(false);
  });

  it('T3.10 — 400 when token or password missing', async () => {
    const req = makeReq('anon', 'anon', { token: 'some-token' }); // no password
    const res = mockRes();
    await acceptGuardianInvite(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
  });
});

// ── T3.10: getGuardianDashboard() ────────────────────────────────────────────

describe('getGuardianDashboard() — T3.10', () => {
  beforeEach(() => vi.clearAllMocks());

  it('T3.10 — returns student summary with no holdings detail', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({   // linked student
        rows: [{ student_id: 'student-1', username: 'alice', avatar_url: null }],
        rowCount: 1,
      } as never)
      .mockResolvedValueOnce({ rows: [{ total_value: 110000 }], rowCount: 1 } as never) // portfolio
      .mockResolvedValueOnce({ rows: [{ total_xp: 500, current_level: 3 }], rowCount: 1 } as never) // xp
      .mockResolvedValueOnce({ rows: [{ current_streak: 7, longest_streak: 14 }], rowCount: 1 } as never) // streak
      .mockResolvedValueOnce({ rows: [{ badge_count: '3' }], rowCount: 1 } as never) // badges
      .mockResolvedValueOnce({ rows: [{ lessons_completed: '8' }], rowCount: 1 } as never); // progress

    const req = makeReq('guardian-1', 'guardian');
    const res = mockRes();
    await getGuardianDashboard(req, res);

    const body = vi.mocked(res.json).mock.calls[0][0] as {
      data: {
        student: { username: string };
        portfolioValue: number;
        xp: { total_xp: number };
        badgeCount: number;
        lessonsCompleted: number;
      };
    };
    expect(body.data.student.username).toBe('alice');
    expect(body.data.portfolioValue).toBe(110000);
    expect(body.data.xp.total_xp).toBe(500);
    expect(body.data.badgeCount).toBe(3);
    expect(body.data.lessonsCompleted).toBe(8);

    // Response must NOT contain holdings array
    expect(body.data).not.toHaveProperty('holdings');
  });

  it('T3.10 — 404 when no linked student found', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq('guardian-1', 'guardian');
    const res = mockRes();
    await getGuardianDashboard(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });
});

// ── T3.10: getPendingInvite() ────────────────────────────────────────────────

describe('getPendingInvite() — T3.10', () => {
  beforeEach(() => vi.clearAllMocks());

  it('T3.10 — returns pending invite data when one exists', async () => {
    const invite = {
      id: 'link-1',
      invite_email: 'parent@example.com',
      status: 'pending',
      expires_at: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString(),
      created_at: new Date().toISOString(),
    };
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [invite], rowCount: 1 } as never);

    const req = makeReq('student-1', 'student');
    const res = mockRes();
    await getPendingInvite(req, res);

    expect(vi.mocked(res.json).mock.calls[0][0]).toEqual({ data: invite });
  });

  it('T3.10 — returns null when no pending invite', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq('student-1', 'student');
    const res = mockRes();
    await getPendingInvite(req, res);

    expect(vi.mocked(res.json).mock.calls[0][0]).toEqual({ data: null });
  });
});
