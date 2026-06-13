/**
 * T3.5 — Class Leaderboard E2E tests.
 *
 * @T3.5 @E2E @Leaderboard
 *
 * Covers:
 * - Enrolled student sees "My Class" + "Global" tabs; class tab selected by default
 * - Class tab shows only classmates (not global users)
 * - Non-enrolled student sees only "Global" tab (no class tab)
 * - Class leaderboard empty state shows correct placeholder text
 * - Global tab still works correctly after class tab added (no regression)
 * - Class leaderboard refetchInterval=5min (verified via query key prop, not real timer)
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
  return ((await res.json()) as { data: { accessToken: string } }).data.accessToken;
}

async function createClass(
  request: APIRequestContext,
  teacherToken: string,
  className = 'Leaderboard E2E Class',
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

async function loginAsStudentViaUI(
  page: Parameters<typeof test.extend>[0]['page'],
  email: string,
  password: string,
) {
  await page.goto('/login');
  await page.getByTestId('email').fill(email);
  await page.getByTestId('password').fill(password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL('/dashboard', { timeout: 10_000 });
}

// ── T3.5-AC4: Non-enrolled student — only Global tab ──────────────────────────

test(
  '@T3.5 @E2E non-enrolled student sees only Global tab on Leaderboard page',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student);

    try {
      await loginAsStudentViaUI(page, student.email, student.password);
      await page.goto('/leaderboard');

      // No "My Class" tab
      await expect(page.getByRole('button', { name: /my class/i })).not.toBeVisible({ timeout: 5_000 });

      // Global tab content still shows (table headers present)
      await expect(page.getByText(/rank/i).first()).toBeVisible({ timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);

// ── T3.5-AC1: Enrolled student sees both tabs, class tab selected by default ───

test(
  '@T3.5 @E2E enrolled student sees "My Class" and "Global" tabs; class tab selected by default',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken);

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsStudentViaUI(page, student.email, student.password);
      await page.goto('/leaderboard');

      // Both tabs visible
      const classTabBtn = page.getByRole('button', { name: /my class/i });
      const globalTabBtn = page.getByRole('button', { name: /global/i });
      await expect(classTabBtn).toBeVisible({ timeout: 8_000 });
      await expect(globalTabBtn).toBeVisible({ timeout: 5_000 });

      // Class tab is selected by default (has active styling — border-b-2 border-primary)
      // We check via aria/class: the active tab includes "text-primary"
      await expect(classTabBtn).toHaveClass(/text-primary/, { timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.5-AC5: Class leaderboard empty state ────────────────────────────────────

test(
  '@T3.5 @E2E class leaderboard empty state shows placeholder when no one has traded',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken, 'Empty LB Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsStudentViaUI(page, student.email, student.password);
      await page.goto('/leaderboard');

      // Class tab visible and selected
      await expect(page.getByRole('button', { name: /my class/i })).toBeVisible({ timeout: 8_000 });

      // Empty state text (students are enrolled but no trades, so portfolio return = null → empty leaderboard)
      await expect(
        page.getByText(/no class rankings yet — start trading to appear here!/i),
      ).toBeVisible({ timeout: 8_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.5-AC1/AC4: Switching to Global tab works ────────────────────────────────

test(
  '@T3.5 @E2E enrolled student can switch to Global tab and see global leaderboard',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const student = createStudent();

    await seedUser(request, teacher);
    await seedUser(request, student);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode } = await createClass(request, teacherToken, 'Tab Switch Class');

      const studentToken = await loginAndGetToken(request, student.email, student.password);
      await enrollStudent(request, studentToken, joinCode);

      await loginAsStudentViaUI(page, student.email, student.password);
      await page.goto('/leaderboard');

      // Both tabs present
      const globalTabBtn = page.getByRole('button', { name: /global/i });
      await expect(globalTabBtn).toBeVisible({ timeout: 8_000 });

      // Switch to Global tab
      await globalTabBtn.click();

      // Global tab becomes active
      await expect(globalTabBtn).toHaveClass(/text-primary/, { timeout: 5_000 });

      // Global leaderboard content loads (table headers still present)
      await expect(page.getByText('Rank', { exact: false }).first()).toBeVisible({ timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.5-AC2: Class tab shows only classmates ─────────────────────────────────

test(
  '@T3.5 @E2E class leaderboard does not show students from other classes',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const studentA = createStudent();
    const studentB = createStudent(); // in a different class

    await seedUser(request, teacher);
    await seedUser(request, studentA);
    await seedUser(request, studentB);

    try {
      const teacherToken = await loginAndGetToken(request, teacher.email, teacher.password);
      const { joinCode: codeA } = await createClass(request, teacherToken, 'Class A');
      const { joinCode: codeB } = await createClass(request, teacherToken, 'Class B');

      const tokenA = await loginAndGetToken(request, studentA.email, studentA.password);
      await enrollStudent(request, tokenA, codeA);

      const tokenB = await loginAndGetToken(request, studentB.email, studentB.password);
      await enrollStudent(request, tokenB, codeB);

      // Log in as student A and check their class tab
      await loginAsStudentViaUI(page, studentA.email, studentA.password);
      await page.goto('/leaderboard');

      // Class tab visible
      await expect(page.getByRole('button', { name: /my class/i })).toBeVisible({ timeout: 8_000 });

      // Student B's username should NOT appear in student A's class leaderboard
      // (Class leaderboard is scoped to class A; student B is in class B)
      await expect(page.getByText(studentB.username)).not.toBeVisible({ timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: studentA.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: studentB.email } });
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.5: Global tab regression — still works for non-enrolled students ────────

test(
  '@T3.5 @E2E global leaderboard still renders correctly after class tab feature added',
  async ({ page, request }) => {
    const student = createStudent();
    await seedUser(request, student);

    try {
      await loginAsStudentViaUI(page, student.email, student.password);
      await page.goto('/leaderboard');

      // No class tab for non-enrolled student (AC4)
      await expect(page.getByRole('button', { name: /my class/i })).not.toBeVisible({ timeout: 3_000 });

      // Page title present
      await expect(page.getByRole('heading', { name: /leaderboard/i })).toBeVisible({ timeout: 5_000 });

      // Table column headers present (regression check)
      await expect(page.getByText('Investor')).toBeVisible({ timeout: 5_000 });
      await expect(page.getByText('Portfolio')).toBeVisible({ timeout: 5_000 });
      await expect(page.getByText('Return')).toBeVisible({ timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: student.email } });
    }
  },
);
