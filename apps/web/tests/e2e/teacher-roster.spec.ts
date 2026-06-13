/**
 * T3.4 — Class Roster and Progress Dashboard E2E tests.
 *
 * @T3.4 @E2E @Teacher
 *
 * Covers:
 * - Class detail page shows all 8 table columns (Rank, Student, Portfolio,
 *   Return, XP, Lessons, Trades Placed, Last Active)
 * - Student with no trades shows 0 / — for Trades Placed / Last Active
 * - Summary stats grid reflects correct student count
 * - Empty class → empty state shows join code prominently with copy button
 * - Teacher views class owned by another teacher → not accessible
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
  const res = await request.post(`${API_BASE}/auth/login`, { data: { email, password } });
  expect(res.status()).toBe(200);
  const body = await res.json();
  return body.data.accessToken as string;
}

async function createClass(
  request: APIRequestContext,
  teacherToken: string,
  className = 'Roster E2E Class',
): Promise<{ classId: string; joinCode: string }> {
  const res = await request.post(`${API_BASE}/teacher/classes`, {
    data: { name: className, semester: 'Spring 2026' },
    headers: { Authorization: `Bearer ${teacherToken}` },
  });
  expect(res.status()).toBe(201);
  const body = await res.json();
  return { classId: body.data.id, joinCode: body.data.join_code };
}

async function enrollStudent(request: APIRequestContext, studentToken: string, joinCode: string) {
  const res = await request.post(`${API_BASE}/classes/join`, {
    data: { joinCode },
    headers: { Authorization: `Bearer ${studentToken}` },
  });
  expect(res.status()).toBe(201);
}

/** Login as teacher via UI (redirects to /teacher) */
async function loginAsTeacherViaUI(
  page: Parameters<typeof test.extend>[0]['page'],
  email: string,
  password: string,
) {
  await page.goto('/login');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL('/teacher', { timeout: 10_000 });
}

// ── T3.4-AC3: Empty class → empty state shows join code ───────────────────────

test(
  '@T3.4 @E2E empty class detail page shows empty state with join code and copy button',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'Empty Roster Class');

      await loginAsTeacherViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);

      // Empty state heading
      await expect(page.getByText(/no students enrolled yet/i)).toBeVisible({ timeout: 8_000 });

      // Join code shown prominently (large mono font in empty state)
      const emptyStateCode = page.getByTestId('empty-state-join-code');
      await expect(emptyStateCode).toBeVisible();
      await expect(emptyStateCode).toHaveText(joinCode);

      // Copy button present
      await expect(page.getByRole('button', { name: /copy join code/i })).toBeVisible();

      // Instructional copy
      await expect(page.getByText(/share this code with your students/i)).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.4-AC3: Empty state copy button writes join code to clipboard ────────────

test(
  '@T3.4 @E2E empty state copy button writes join code to clipboard',
  async ({ page, request, context }) => {
    const teacher = createTeacher();
    await seedUser(request, teacher);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'Empty Copy Class');

      await loginAsTeacherViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);
      await expect(page.getByText(/no students enrolled yet/i)).toBeVisible({ timeout: 8_000 });

      await page.getByRole('button', { name: /copy join code/i }).click();

      // Toast confirmation
      await expect(page.getByText(new RegExp(`Copied ${joinCode}`, 'i'))).toBeVisible({ timeout: 3_000 });

      // Clipboard contains the code
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard).toBe(joinCode);
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.4-AC1: Roster table shows all 8 columns ────────────────────────────────

test(
  '@T3.4 @E2E class detail with enrolled student shows all roster table columns',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'Full Columns Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsTeacherViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);

      // Table headers: all 8 columns
      await expect(page.getByRole('columnheader', { name: /rank/i })).toBeVisible({ timeout: 8_000 });
      await expect(page.getByRole('columnheader', { name: /student/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /portfolio/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /return/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /xp/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /lessons/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /trades/i })).toBeVisible();
      await expect(page.getByRole('columnheader', { name: /last active/i })).toBeVisible();

      // Student row present
      await expect(page.getByText(student.username)).toBeVisible();

      // Rank column: first row shows #1
      await expect(page.getByText('#1')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.4-AC1: Student with no trades shows 0 / — ─────────────────────────────

test(
  '@T3.4 @E2E student who has not traded shows 0 for Trades Placed and — for Last Active',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'No Trades Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsTeacherViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);

      // Student row: trades placed = 0
      await expect(page.getByText(student.username)).toBeVisible({ timeout: 8_000 });

      // Find the student's row and check trades + last active
      const row = page.locator('tr', { hasText: student.username });
      // Trades column: 0
      await expect(row.getByText('0')).toBeVisible();
      // Last Active column: em dash for null
      await expect(row.getByText('—')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.4-AC1: Summary stats grid shows correct student count ──────────────────

test(
  '@T3.4 @E2E summary stats grid shows correct student count after enrollment',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { classId, joinCode } = await createClass(request, teacherToken, 'Stats Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsTeacherViaUI(page, teacher.email, teacher.password);
      await page.goto(`/teacher/classes/${classId}`);

      // Summary stat cards visible
      await expect(page.getByText('Students')).toBeVisible({ timeout: 8_000 });
      await expect(page.getByText('Total Trades')).toBeVisible();
      await expect(page.getByText('Avg Return')).toBeVisible();

      // Student count stat should show 1
      // The stat card contains "Students" label and a value — look for a cell showing 1
      // near the "Students" label
      const studentsCard = page.locator('.card', { hasText: 'Students' }).first();
      await expect(studentsCard.getByText('1')).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.4: Teacher views class owned by another teacher → 404 / redirect ────────

test(
  '@T3.4 @E2E teacher accessing another teacher\'s class detail is denied (404 or redirect)',
  async ({ page, request }) => {
    const teacherA = createTeacher();
    const teacherB = createTeacher();

    await seedUser(request, teacherA);
    await seedUser(request, teacherB);

    try {
      // Teacher A creates a class
      const tokenA = await loginAndGetToken(request, teacherA.email, teacherA.password);
      const { classId } = await createClass(request, tokenA, 'Teacher A Class');

      // Teacher B tries to access Teacher A's class detail via API (direct check)
      const tokenB = await loginAndGetToken(request, teacherB.email, teacherB.password);
      const apiRes = await request.get(`${API_BASE}/teacher/classes/${classId}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      expect(apiRes.status()).toBe(404);

      // Teacher B logs in via UI and navigates directly to the class URL
      await loginAsTeacherViaUI(page, teacherB.email, teacherB.password);
      await page.goto(`/teacher/classes/${classId}`);

      // Page either shows no class data or redirects to /teacher/classes
      // The component renders nothing when `data` is undefined (API returns 404 → no `cls`)
      // Verify the student table / empty state is NOT shown (no class content loaded)
      await expect(page.getByText(/no students enrolled yet/i)).not.toBeVisible({ timeout: 5_000 });
      await expect(page.getByRole('table')).not.toBeVisible({ timeout: 3_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacherA.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacherB.email } });
    }
  },
);
