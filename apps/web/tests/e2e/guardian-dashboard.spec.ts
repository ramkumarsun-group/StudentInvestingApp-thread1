/**
 * T3.10 — Parent/Guardian Read-Only Dashboard E2E tests.
 *
 * @T3.10 @E2E @Guardian @Parent
 *
 * Covers:
 * - Minor student sees "Guardian Access" section in Settings
 * - Non-minor student does NOT see "Guardian Access" section
 * - Minor student sends guardian invite → invite link shown
 * - Guardian visits accept link → password form shown
 * - Guardian sets password → account created, redirected to login
 * - Guardian logs in → guardian dashboard with student summary
 * - Guardian dashboard shows read-only banner + portfolio/XP/streak/badges/lessons
 * - Guardian navigating to /trade, /portfolio, /settings → redirected to /guardian
 */

import { test, expect, APIRequestContext } from '@playwright/test';
import { createStudent, createTeacher } from '../fixtures/factories';

const API_BASE = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:4000/api/v1';

// ── Helpers ────────────────────────────────────────────────────────────────────

async function seedUser(
  request: APIRequestContext,
  user: ReturnType<typeof createStudent | typeof createTeacher>,
  isMinor = false,
) {
  const res = await request.post(`${API_BASE}/test/seed`, {
    data: { users: [{ ...user, is_minor: isMinor }] },
  });
  expect(res.status()).toBe(201);
}

async function loginAndGetToken(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
}

async function loginViaUI(
  page: Parameters<typeof test.extend>[0]['page'],
  email: string,
  password: string,
  expectedUrl = '/dashboard',
) {
  await page.goto('/login');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL(expectedUrl, { timeout: 10_000 });
}

// ── T3.10-AC1: Minor student sees Guardian Access section ──────────────────────

test(
  '@T3.10 @E2E minor student sees "Guardian Access" section in Settings',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    try {
      await loginViaUI(page, student.email, student.password);
      await page.goto('/settings');

      await expect(page.getByTestId('guardian-section')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByTestId('guardian-email-input')).toBeVisible();
      await expect(page.getByTestId('send-guardian-invite-btn')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.10-AC1: Non-minor student does NOT see Guardian Access section ──────────

test(
  '@T3.10 @E2E non-minor student does NOT see "Guardian Access" section',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ false);

    try {
      await loginViaUI(page, student.email, student.password);
      await page.goto('/settings');

      // Profile section must be visible (page loaded)
      await expect(page.getByTestId('save-username-btn')).toBeVisible({ timeout: 8_000 });
      // Guardian section must NOT be visible
      await expect(page.getByTestId('guardian-section')).not.toBeVisible({ timeout: 2_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.10-AC1: Minor student sends guardian invite via API ─────────────────────

test(
  '@T3.10 @E2E minor student sends guardian invite → API returns 201 + inviteUrl',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    try {
      const token = await loginAndGetToken(request, student.email, student.password);

      const res = await request.post(`${API_BASE}/guardian/invite`, {
        data: { guardianEmail: 'parent@example.com' },
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(res.status()).toBe(201);
      const body = await res.json();
      expect(body.data.inviteUrl).toContain('guardian-accept?token=');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.10-AC2: Guardian accept page shows password form ───────────────────────

test(
  '@T3.10 @E2E guardian accept page shows password setup form for valid token',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    let inviteToken: string | undefined;
    try {
      const token = await loginAndGetToken(request, student.email, student.password);

      // Create invite and extract token from inviteUrl
      const inviteRes = await request.post(`${API_BASE}/guardian/invite`, {
        data: { guardianEmail: 'guardian_e2e@example.com' },
        headers: { Authorization: `Bearer ${token}` },
      });
      const inviteBody = await inviteRes.json();
      const url = new URL(inviteBody.data.inviteUrl);
      inviteToken = url.searchParams.get('token') ?? undefined;
      expect(inviteToken).toBeTruthy();

      await page.goto(`/guardian-accept?token=${inviteToken}`);

      await expect(page.getByTestId('guardian-password')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByTestId('guardian-confirm-password')).toBeVisible();
      await expect(page.getByTestId('guardian-accept-submit')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      if (inviteToken) {
        await request.delete(`${API_BASE}/test/teardown`, { data: { email: 'guardian_e2e@example.com' } });
      }
    }
  },
);

// ── T3.10-AC2: Guardian sets password → redirected to login ───────────────────

test(
  '@T3.10 @E2E guardian sets password on accept page → redirected to /login',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    let inviteToken: string | undefined;
    try {
      const token = await loginAndGetToken(request, student.email, student.password);

      const inviteRes = await request.post(`${API_BASE}/guardian/invite`, {
        data: { guardianEmail: 'guardian_setup@example.com' },
        headers: { Authorization: `Bearer ${token}` },
      });
      const url = new URL(((await inviteRes.json()) as { data: { inviteUrl: string } }).data.inviteUrl);
      inviteToken = url.searchParams.get('token') ?? undefined;
      expect(inviteToken).toBeTruthy();

      await page.goto(`/guardian-accept?token=${inviteToken}`);
      await page.getByTestId('guardian-password').fill('Guardian123!');
      await page.getByTestId('guardian-confirm-password').fill('Guardian123!');
      await page.getByTestId('guardian-accept-submit').click();

      // Should redirect to /login after success
      await expect(page).toHaveURL('/login', { timeout: 10_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: 'guardian_setup@example.com' } });
    }
  },
);

// ── T3.10-AC3: Guardian dashboard shows read-only student summary ──────────────

test(
  '@T3.10 @E2E guardian logs in and sees read-only student summary dashboard',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    const guardianEmail = `guardian_dash_${Date.now()}@example.com`;
    try {
      const studentToken = await loginAndGetToken(request, student.email, student.password);

      const inviteRes = await request.post(`${API_BASE}/guardian/invite`, {
        data: { guardianEmail },
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      const url = new URL(((await inviteRes.json()) as { data: { inviteUrl: string } }).data.inviteUrl);
      const inviteToken = url.searchParams.get('token');

      // Accept invite via API
      const acceptRes = await request.post(`${API_BASE}/guardian/accept`, {
        data: { token: inviteToken, password: 'Guardian123!' },
      });
      expect(acceptRes.status()).toBe(200);

      // Log in as guardian
      await loginViaUI(page, guardianEmail, 'Guardian123!', '/guardian');

      await expect(page.getByTestId('guardian-readonly-banner')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByTestId('guardian-portfolio-value')).toBeVisible();
      await expect(page.getByTestId('guardian-xp')).toBeVisible();
      await expect(page.getByTestId('guardian-streak')).toBeVisible();
      await expect(page.getByTestId('guardian-badges')).toBeVisible();
      await expect(page.getByTestId('guardian-lessons')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: guardianEmail } });
    }
  },
);

// ── T3.10-AC4: Guardian redirected from /trade, /portfolio, /settings ──────────

test(
  '@T3.10 @E2E guardian navigating to /trade is redirected to /guardian',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student, /* isMinor= */ true);

    const guardianEmail = `guardian_redirect_${Date.now()}@example.com`;
    try {
      const studentToken = await loginAndGetToken(request, student.email, student.password);
      const inviteRes = await request.post(`${API_BASE}/guardian/invite`, {
        data: { guardianEmail },
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      const url = new URL(((await inviteRes.json()) as { data: { inviteUrl: string } }).data.inviteUrl);
      await request.post(`${API_BASE}/guardian/accept`, {
        data: { token: url.searchParams.get('token'), password: 'Guardian123!' },
      });

      await loginViaUI(page, guardianEmail, 'Guardian123!', '/guardian');

      // Attempt to navigate to student-only routes
      await page.goto('/trade');
      await expect(page).toHaveURL('/guardian', { timeout: 5_000 });

      await page.goto('/portfolio');
      await expect(page).toHaveURL('/guardian', { timeout: 5_000 });

      await page.goto('/settings');
      await expect(page).toHaveURL('/guardian', { timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: guardianEmail } });
    }
  },
);
