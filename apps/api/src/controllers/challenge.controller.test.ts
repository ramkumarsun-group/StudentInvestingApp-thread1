import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Request, Response } from 'express';

vi.mock('../config/db', () => ({ db: { query: vi.fn() } }));

import { createChallenge, getClassChallenges, getChallenges, joinChallenge, getChallengeDetail } from './challenge.controller';
import { updateChallengeStatuses } from '../jobs/index';
import { db } from '../config/db';

// ── Helpers ──────────────────────────────────────────────────────────────────

let mockRes: Response;

function makeReq(
  overrides: {
    userId?: string;
    role?: string;
    params?: Record<string, string>;
    body?: Record<string, unknown>;
  } = {},
): Request {
  return {
    user: { userId: overrides.userId ?? 'teacher-1', role: overrides.role ?? 'teacher' },
    params: overrides.params ?? { classId: 'class-1' },
    body: overrides.body ?? {},
  } as unknown as Request;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRes = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
});

// ─── T3.7: getChallenges ─────────────────────────────────────────────────────

describe('getChallenges()', () => {
  it('includes active challenges in response', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [{ id: 'ch-1', title: 'Active', status: 'active', participant_count: '2' }],
      rowCount: 1,
    } as never);

    const req = makeReq({ userId: 'user-1', params: {} });
    await getChallenges(req, mockRes);

    expect(vi.mocked(mockRes.json).mock.calls[0][0].data[0]).toMatchObject({ status: 'active' });
  });

  it('SQL includes scheduled and completed (last 7 days) in WHERE clause', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq({ userId: 'user-1', params: {} });
    await getChallenges(req, mockRes);

    const sql = vi.mocked(db.query).mock.calls[0][0] as string;
    expect(sql).toContain("'scheduled'");
    expect(sql).toContain("'completed'");
    expect(sql).toContain('INTERVAL');
  });

  it('SQL filters by class enrollment (class_id scoping)', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq({ userId: 'user-1', params: {} });
    await getChallenges(req, mockRes);

    const sql = vi.mocked(db.query).mock.calls[0][0] as string;
    expect(sql).toContain('class_enrollments');
    expect(sql).toContain('class_id IS NULL');
  });
});

// ─── T3.7: joinChallenge — guards ────────────────────────────────────────────

describe('joinChallenge() — status guards', () => {
  it('returns 404 when attempting to join a scheduled (upcoming) challenge', async () => {
    // Query for status='active' returns empty (challenge is 'scheduled' not 'active')
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq({ userId: 'user-1', params: { id: 'ch-1' } });
    await joinChallenge(req, mockRes);

    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it('returns 201 when joining an active challenge', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [{ id: 'ch-1', status: 'active' }], rowCount: 1 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // INSERT ON CONFLICT DO NOTHING

    const req = makeReq({ userId: 'user-1', params: { id: 'ch-1' } });
    await joinChallenge(req, mockRes);

    expect(mockRes.status).toHaveBeenCalledWith(201);
  });
});

// ─── T3.7: getChallengeDetail ─────────────────────────────────────────────────

describe('getChallengeDetail()', () => {
  it('returns 404 when challenge does not exist', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    const req = makeReq({ userId: 'user-1', params: { id: 'nonexistent' } });
    await getChallengeDetail(req, mockRes);

    expect(mockRes.status).toHaveBeenCalledWith(404);
  });

  it('returns participants array and myProgress null when not joined', async () => {
    const challenge = { id: 'ch-1', title: 'Test', status: 'active' };
    const participants = [
      { username: 'alice', current_value: 5, rank: 1, is_completed: false },
    ];
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [challenge], rowCount: 1 } as never) // challenge
      .mockResolvedValueOnce({ rows: participants, rowCount: 1 } as never) // participants
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // myProgress — empty → null

    const req = makeReq({ userId: 'user-2', params: { id: 'ch-1' } });
    await getChallengeDetail(req, mockRes);

    const result = vi.mocked(mockRes.json).mock.calls[0][0].data;
    expect(result.participants).toHaveLength(1);
    expect(result.myProgress).toBeNull();
  });
});

// ─── T3.6: createChallenge ────────────────────────────────────────────────────

describe('createChallenge()', () => {
  it('uses classId from URL params (req.params.classId) not body', async () => {
    const insertedChallenge = {
      id: 'ch-1', class_id: 'class-1', title: 'Test Challenge', status: 'scheduled',
    };
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [insertedChallenge], rowCount: 1 } as never);

    const req = makeReq({
      params: { classId: 'class-1' },
      body: { title: 'Test Challenge', challengeType: 'return_pct', startsAt: '2026-05-01T09:00:00Z', endsAt: '2026-05-10T09:00:00Z' },
    });

    await createChallenge(req, mockRes);

    expect(mockRes.status).toHaveBeenCalledWith(201);
    const insertCall = vi.mocked(db.query).mock.calls[0];
    // First param of INSERT VALUES should be classId='class-1'
    expect((insertCall[1] as unknown[])[0]).toBe('class-1');
  });

  it('returns 201 with created challenge including status=scheduled', async () => {
    const insertedChallenge = {
      id: 'ch-1', class_id: 'class-1', title: 'Best Return', status: 'scheduled',
      challenge_type: 'return_pct', xp_reward: 200,
    };
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [insertedChallenge], rowCount: 1 } as never);

    const req = makeReq({
      params: { classId: 'class-1' },
      body: { title: 'Best Return', challengeType: 'return_pct', startsAt: '2026-05-01T09:00:00Z', endsAt: '2026-05-10T09:00:00Z' },
    });

    await createChallenge(req, mockRes);

    expect(mockRes.status).toHaveBeenCalledWith(201);
    expect(vi.mocked(mockRes.json).mock.calls[0][0].data).toMatchObject({
      status: 'scheduled',
      challenge_type: 'return_pct',
    });
  });

  it('uses default xpReward of 200 when not provided', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [{ id: 'ch-1', xp_reward: 200 }], rowCount: 1 } as never);

    const req = makeReq({
      params: { classId: 'class-1' },
      body: { title: 'Quiz Challenge', challengeType: 'quiz_score' },
    });

    await createChallenge(req, mockRes);

    const insertParams = vi.mocked(db.query).mock.calls[0][1] as unknown[];
    // xpReward is at index 6 in the INSERT params: classId, createdBy, title, desc, type, targetVal, xpReward, ...
    expect(insertParams[6]).toBe(200);
  });
});

// ─── T3.6: getClassChallenges ─────────────────────────────────────────────────

describe('getClassChallenges()', () => {
  it('returns all challenges for a class with participant_count', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({
      rows: [
        { id: 'ch-1', title: 'Best Return', status: 'active', challenge_type: 'return_pct', participant_count: '3' },
        { id: 'ch-2', title: 'Quiz Blitz', status: 'scheduled', challenge_type: 'quiz_score', participant_count: '0' },
      ],
      rowCount: 2,
    } as never);

    await getClassChallenges(makeReq({ params: { classId: 'class-1' } }), mockRes);

    const result = vi.mocked(mockRes.json).mock.calls[0][0];
    expect(result.data).toHaveLength(2);
    expect(result.data[0]).toMatchObject({ title: 'Best Return', participant_count: '3' });
    expect(result.data[1]).toMatchObject({ title: 'Quiz Blitz', participant_count: '0' });
  });

  it('returns empty array when no challenges exist for the class', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await getClassChallenges(makeReq({ params: { classId: 'class-1' } }), mockRes);

    expect(vi.mocked(mockRes.json).mock.calls[0][0]).toEqual({ data: [] });
  });

  it('queries with the correct classId param', async () => {
    vi.mocked(db.query).mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await getClassChallenges(makeReq({ params: { classId: 'class-xyz' } }), mockRes);

    const queryParams = vi.mocked(db.query).mock.calls[0][1] as unknown[];
    expect(queryParams[0]).toBe('class-xyz');
  });
});

// ─── T3.6: updateChallengeStatuses ────────────────────────────────────────────

// We must mock node-cron to prevent side-effects when importing jobs/index.ts
vi.mock('node-cron', () => ({ default: { schedule: vi.fn() } }));
// Also mock leaderboard controller + streak service imported by jobs/index.ts
vi.mock('./leaderboard.controller', () => ({
  refreshLeaderboard: vi.fn(),
  refreshClassLeaderboards: vi.fn(),
}));
vi.mock('../services/gamification/streak.service', () => ({
  resetMissedStreaks: vi.fn(),
}));
vi.mock('../services/market/market-cache.service', () => ({
  getCachedQuote: vi.fn(),
}));
vi.mock('../config/redis', () => ({
  redis: { pipeline: vi.fn() },
}));
vi.mock('../config/logger', () => ({
  logger: { info: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));

describe('updateChallengeStatuses()', () => {
  it('transitions scheduled challenges to active when starts_at has passed', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never) // UPDATE scheduled → active
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never); // UPDATE active → completed

    await updateChallengeStatuses();

    const calls = vi.mocked(db.query).mock.calls;
    expect(calls[0][0]).toContain("status='active'");
    expect(calls[0][0]).toContain("status='scheduled'");
  });

  it('transitions active challenges to completed when ends_at has passed', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await updateChallengeStatuses();

    const calls = vi.mocked(db.query).mock.calls;
    expect(calls[1][0]).toContain("status='completed'");
    expect(calls[1][0]).toContain("status='active'");
  });

  it('does not revert completed challenges', async () => {
    vi.mocked(db.query)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never)
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as never);

    await updateChallengeStatuses();

    // Only 2 queries — no revert query for completed
    expect(vi.mocked(db.query).mock.calls).toHaveLength(2);
  });
});
