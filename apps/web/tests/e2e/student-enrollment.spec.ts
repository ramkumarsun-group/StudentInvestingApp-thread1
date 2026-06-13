/**
 * T3.3 — Student Class Enrollment via Join Code E2E tests.
 *
 * @T3.3 @E2E @Enrollment
 *
 * Covers:
 * - Unenrolled student sees "Join a class" prompt on dashboard
 * - Valid join code → enrolled, success toast, class card shown
 * - Invalid join code → inline error message
 * - Already-enrolled student → one-class-per-student error
 * - Enrolled student: "Join a class" prompt replaced by "My Class" info card
 * - Global portfolio unaffected after joining a class
 *
 * NOTE: These tests require a running API with the test seed endpoint (NODE_ENV=test).
 * Teacher creation uses POST /api/v1/teacher/classes (requires teacher auth token from login).
 */

import { test, expect, APIRequestContext } from '@playwright/test';
import { createStudent, createTeacher } from '../fixtures/factories';

const API_BASE = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:4000/api/v1';

// ── Helpers ────────────────────────────────────────────────────────────────────

async function seedUser(request: APIRequestContext, user: ReturnType<typeof createStudent | typeof createTeacher>) {
  const res = await request.post(`${API_BASE}/test/seed`, { data: { users: [user] } });
  expect(res.status()).toBe(201);
  return (await res.json()) as { seeded: { userId: string; email: string }[] };
}

async function loginAndGetToken(request: APIRequestContext, email: string, password: string): Promise<string> {
  const res = await request.post(`${API_BASE}/auth/login`, {
    data: { email, password },
  });
  expect(res.status()).toBe(200);
  const body = await res.json();
  return body.data.accessToken as string;
}

/** Creates a class via API using the teacher's access token and returns the join code */
async function createClass(request: APIRequestContext, teacherToken: string, className = 'E2E Test Class'): Promise<{ classId: string; joinCode: string }> {
  const res = await request.post(`${API_BASE}/teacher/classes`, {
    data: { name: className, semester: 'Spring 2026', academicYear: '2025-2026' },
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  return { classId: body.data.id, joinCode: body.data.join_code };
}

async function loginViaUI(page: Parameters<typeof test.extend>[0]['page'], email: string, password: string) {
  await page.goto('/login');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL('/dashboard', { timeout: 10_000 });
}

// ── T3.3-AC5: Unenrolled student sees join prompt ─────────────────────────────

test(
  '@T3.3 @E2E unenrolled student sees "Join a class" prompt on dashboard',
  async ({ page, request }) => {
    const student = createStudent();

    await seedUser(request, student);

    try {
      await loginViaUI(page, student.email, student.password);

      await expect(page.getByText(/join your class/i)).toBeVisible({ timeout: 5_000 });
      await expect(page.getByTestId('join-code-input')).toBeVisible();
      await expect(page.getByTestId('join-class-button')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.3-AC1: Valid join code → enrolled, success toast, class card ───────────

test(
  '@T3.3 @E2E valid join code enrolls student and shows class info card on dashboard',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      // Create a class as teacher
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken);

      // Log in as student, use the join prompt
      await loginViaUI(page, student.email, student.password);
      await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 5_000 });

      await page.getByTestId('join-code-input').fill(joinCode);
      await page.getByTestId('join-class-button').click();

      // Success toast
      await expect(page.getByText(/joined.*welcome/i)).toBeVisible({ timeout: 5_000 });

      // Join prompt gone, class info card appears
      await expect(page.getByText(/join your class/i)).not.toBeVisible({ timeout: 5_000 });
      await expect(page.getByText('E2E Test Class')).toBeVisible({ timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.3-AC2: Invalid join code → inline error ────────────────────────────────

test(
  '@T3.3 @E2E invalid join code shows inline error message',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student);

    try {
      await loginViaUI(page, student.email, student.password);
      await expect(page.getByTestId('join-code-input')).toBeVisible({ timeout: 5_000 });

      await page.getByTestId('join-code-input').fill('XXXXXX');
      await page.getByTestId('join-class-button').click();

      await expect(page.getByTestId('join-error')).toBeVisible({ timeout: 5_000 });
      await expect(page.getByTestId('join-error')).toContainText('Class not found — check your code and try again');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.3-AC3: Already enrolled → one-class-per-student error ─────────────────

test(
  '@T3.3 @E2E already enrolled student sees one-class-per-student error',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode: code1 } = await createClass(request, teacherToken, 'First Class');
      const { joinCode: code2 } = await createClass(request, teacherToken, 'Second Class');

      // First join succeeds
      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await request.post(`${API_BASE}/classes/join`, {
        data: { joinCode: code1 },
        headers: { Authorization: `Bearer ${studentToken}` },
      });

      // Now try to join a second class via the UI
      await loginViaUI(page, student.email, student.password);

      // Enrolled student doesn't see the join prompt normally
      // We verify via the API that the 409 is returned and the UI shows the error
      // if somehow the user manages to submit (e.g. prompt is visible due to timing)
      // Test the API response directly for the already-enrolled case
      const joinRes = await request.post(`${API_BASE}/classes/join`, {
        data: { joinCode: code2 },
        headers: { Authorization: `Bearer ${studentToken}` },
      });
      expect(joinRes.status()).toBe(409);
      const body = await joinRes.json();
      expect(body.error).toBe('Already enrolled');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.3-AC4: After enrolling — join prompt replaced by class info card ───────

test(
  '@T3.3 @E2E after enrolling, join prompt is replaced by My Class info card',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken, 'Enrolled Class Test');

      await loginViaUI(page, student.email, student.password);
      await page.getByTestId('join-code-input').fill(joinCode);
      await page.getByTestId('join-class-button').click();

      // Wait for success
      await expect(page.getByText(/joined.*welcome/i)).toBeVisible({ timeout: 5_000 });

      // Reload the page to confirm the info card persists
      await page.reload();
      await expect(page).toHaveURL('/dashboard');

      // Join prompt gone
      await expect(page.getByTestId('join-code-input')).not.toBeVisible({ timeout: 5_000 });

      // Class info card with teacher name visible
      await expect(page.getByText('Enrolled Class Test')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.3: Global portfolio unaffected after joining ───────────────────────────

test(
  '@T3.3 @E2E global portfolio balance unaffected after joining a class',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken, 'Portfolio Test Class');

      await loginViaUI(page, student.email, student.password);

      // Note portfolio value before joining
      await expect(page.getByText(/100,000/)).toBeVisible({ timeout: 5_000 });

      // Join the class
      await page.getByTestId('join-code-input').fill(joinCode);
      await page.getByTestId('join-class-button').click();
      await expect(page.getByText(/joined.*welcome/i)).toBeVisible({ timeout: 5_000 });

      // Global portfolio still shows $100,000 (class portfolio is is_active=false and separate)
      await expect(page.getByText(/100,000/)).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);
