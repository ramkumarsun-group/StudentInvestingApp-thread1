/**
 * T3.8 — Class Progress Report Export E2E tests.
 *
 * @T3.8 @E2E @Teacher @Export
 *
 * Covers:
 * - Export Report button is visible on class detail page
 * - Clicking Export Report triggers a CSV file download
 * - Downloaded filename matches {class-name}-report-{YYYY-MM-DD}.csv pattern
 * - Export button shows loading state ("Exporting…") while request is in flight
 * - Export button is disabled while loading
 * - Export on empty class downloads header-only CSV (no error)
 */

import { test, expect, APIRequestContext } from '@playwright/test';
import { createTeacher, createStudent } from '../fixtures/factories';

const API_BASE = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:4000/api/v1';

// ── Helpers ────────────────────────────────────────────────────────────────────

async function seedUser(request: APIRequestContext, user: ReturnType<typeof createTeacher | typeof createStudent>) {
  const res = await request.post(`${API_BASE}/test/seed`, { data: { users: [user] } });
  expect(res.status()).toBe(201);
}

async function loginAndGetToken(request: APIRequestContext, email: string, password: string): Promise<string> {
  const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } });
  expect(res.status()).toBe(200);
  return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
}

async function createClass(
  request: APIRequestContext,
  teacherToken: string,
  name = 'Export Test Class',
): Promise<{ classId: string; joinCode: string }> {
  const res = await request.post(`${API_BASE}/teacher/classes`, {
    data: { name, semester: 'Spring 2026' },
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  return { classId: body.data.id, joinCode: body.data.join_code };
}

async function enrollStudent(request: APIRequestContext, token: string, joinCode: string) {
  const res = await request.post(`${API_BASE}/classes/join`, {
    data: { joinCode },
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(201);
}

async function loginViaUI(
  page: Parameters<typeof test.extend>[0]['page'],
  email: string,
  password: string,
  expectedUrl = '/teacher',
) {
  await page.goto('/login');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL(expectedUrl, { timeout: 10_000 });
}

// ── T3.8-AC1: Export Report button is visible on class detail page ─────────────

test(
  '@T3.8 @E2E teacher sees "Export Report" button on class detail page',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId } = await createClass(request, teacherToken, 'Visibility Test Class');

      await loginViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);

      await expect(page.getByTestId('export-report-btn')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByTestId('export-report-btn')).toContainText('Export Report');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.8-AC1: Export triggers file download ────────────────────────────────────

test(
  '@T3.8 @E2E clicking Export Report triggers CSV download',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();
    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'Download Test Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);
      await expect(page.getByTestId('export-report-btn')).toBeVisible({ timeout: 8_000 });

      // Intercept the download
      const downloadPromise = page.waitForEvent('download', { timeout: 10_000 });
      await page.getByTestId('export-report-btn').click();
      const download = await downloadPromise;

      expect(download.suggestedFilename()).toMatch(/\.csv$/);
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.8-AC1: Downloaded filename matches expected pattern ────────────────────

test(
  '@T3.8 @E2E downloaded CSV filename matches {class-name}-report-{YYYY-MM-DD}.csv',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId } = await createClass(request, teacherToken, 'Finance 101');

      await loginViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);
      await expect(page.getByTestId('export-report-btn')).toBeVisible({ timeout: 8_000 });

      const downloadPromise = page.waitForEvent('download', { timeout: 10_000 });
      await page.getByTestId('export-report-btn').click();
      const download = await downloadPromise;

      const dateStr = new Date().toISOString().slice(0, 10);
      // Class name sanitised: 'Finance 101' → 'Finance-101'
      expect(download.suggestedFilename()).toMatch(
        new RegExp(`Finance-101-report-${dateStr}\\.csv`),
      );
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.8-AC4: Export button shows loading state ────────────────────────────────

test(
  '@T3.8 @E2E export button shows "Exporting…" loading state while request is in flight',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId } = await createClass(request, teacherToken, 'Loading State Class');

      await loginViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);
      await expect(page.getByTestId('export-report-btn')).toBeVisible({ timeout: 8_000 });

      // Intercept the export API call to add a delay and observe loading state
      await page.route('**/api/backend/teacher/classes/*/export', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });

      const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
      await page.getByTestId('export-report-btn').click();

      // While loading, button should say "Exporting…" and be disabled
      await expect(page.getByTestId('export-report-btn')).toContainText('Exporting…', { timeout: 3_000 });
      await expect(page.getByTestId('export-report-btn')).toBeDisabled();

      await downloadPromise;
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.8-AC4: Export button disabled during loading ────────────────────────────

test(
  '@T3.8 @E2E export button is not clickable while loading (disabled attribute)',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId } = await createClass(request, teacherToken, 'Disabled State Class');

      await loginViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);
      await expect(page.getByTestId('export-report-btn')).toBeVisible({ timeout: 8_000 });

      // Verify button starts enabled
      await expect(page.getByTestId('export-report-btn')).not.toBeDisabled();

      // Intercept to hold the request
      await page.route('**/api/backend/teacher/classes/*/export', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        await route.continue();
      });

      const downloadPromise = page.waitForEvent('download', { timeout: 15_000 });
      await page.getByTestId('export-report-btn').click();

      // Button should be disabled immediately after click
      await expect(page.getByTestId('export-report-btn')).toBeDisabled({ timeout: 1_000 });

      await downloadPromise;
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.8-AC3: Empty class exports header-only CSV ─────────────────────────────

test(
  '@T3.8 @E2E export on empty class downloads CSV with header only (no error)',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId } = await createClass(request, teacherToken, 'Empty Export Class');

      // Verify API directly — empty class returns header-only CSV
      const exportRes = await request.get(`${API_BASE}/teacher/classes/${classId}/export`, {
        headers: { Authorization: `Bearer ${teacherToken}` },
      });
      expect(exportRes.status()).toBe(200);
      const contentType = exportRes.headers()['content-type'];
      expect(contentType).toContain('text/csv');

      const body = await exportRes.text();
      const rows = body.split('\n').filter(Boolean);
      // Only header row — no students enrolled
      expect(rows).toHaveLength(1);
      expect(rows[0]).toContain('Display Name');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);
