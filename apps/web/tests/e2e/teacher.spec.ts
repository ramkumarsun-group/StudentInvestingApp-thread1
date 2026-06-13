/**
 * T3.1 — Teacher Registration, Dashboard, and Route Guard E2E tests.
 *
 * @T3.1 @E2E @Teacher
 *
 * These tests cover:
 * - Teacher registers via "I am a teacher" toggle → lands on /teacher
 * - Teacher sidebar shows "My Classes", not "Trade" or "Learn"
 * - Student-only routes redirect logged-in teachers to /teacher
 * - Student registration flow remains unaffected
 * - Teacher dashboard shows correct empty state and stats
 */

import { test, expect } from '@playwright/test';
import { faker } from '@faker-js/faker';
import { createTeacher, createStudent } from '../fixtures/factories';

const API_BASE = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:4000/api/v1';

// ── Helpers ────────────────────────────────────────────────────────────────────

function uniqueTeacherForm() {
  const username = 'teacher_' + faker.string.alphanumeric(8).toLowerCase();
  return {
    email: `teacher_e2e_${Date.now()}@stockplay.test`.toLowerCase(),
    username,
    password: 'Password123!',
    dob: '1985-06-15',
  };
}

function uniqueStudentForm() {
  const username = 'student_' + faker.string.alphanumeric(8).toLowerCase();
  return {
    email: `student_e2e_${Date.now()}@stockplay.test`.toLowerCase(),
    username,
    password: 'Password123!',
    dob: '2004-03-20',
  };
}

// ── T3.1-AC2: Teacher registers → lands on /teacher ───────────────────────────

test(
  '@T3.1 @E2E teacher registers via "I am a teacher" toggle → lands on /teacher not /dashboard',
  async ({ page, request }) => {
    const form = uniqueTeacherForm();

    try {
      await page.goto('/register');

      // Select teacher role
      await page.getByRole('button', { name: /teacher/i }).click();

      // Fill form
      await page.getByRole('textbox', { name: /display name \/ username/i }).fill(form.username);
      await page.locator('input[type="email"]').fill(form.email);
      await page.locator('input[type="date"]').fill(form.dob);
      await page.locator('input[type="password"]').fill(form.password);

      await page.locator('button[type="submit"]').click();

      // Must land on /teacher (not /dashboard)
      await expect(page).toHaveURL('/teacher', { timeout: 15_000 });
      await expect(page).not.toHaveURL('/dashboard');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: form.email } });
    }
  },
);

// ── T3.1-AC4: Teacher sidebar — teacher items visible, student items hidden ───

test(
  '@T3.1 @E2E teacher sidebar shows "My Classes" and hides "Trade" and "Learn"',
  async ({ page, request }) => {
    const teacher = createTeacher();
    const teacherEmail = teacher.email;

    const seedRes = await request.post(`${API_BASE}/test/seed`, { data: { users: [teacher] } });
    expect(seedRes.status()).toBe(201);

    try {
      await page.goto('/login');
      await page.getByTestId('email').fill(teacherEmail);
      await page.getByTestId('password').fill(teacher.password);
      await page.getByTestId('login-button').click();

      await expect(page).toHaveURL('/teacher', { timeout: 10_000 });

      // Teacher nav items present
      await expect(page.getByRole('link', { name: /my classes/i })).toBeVisible();
      await expect(page.getByRole('link', { name: /challenges/i })).toBeVisible();
      await expect(page.getByRole('link', { name: /reports/i })).toBeVisible();

      // Student-only nav items absent
      await expect(page.getByRole('link', { name: /^trade$/i })).not.toBeVisible();
      await expect(page.getByRole('link', { name: /^learn$/i })).not.toBeVisible();
      await expect(page.getByRole('link', { name: /leaderboard/i })).not.toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacherEmail } });
    }
  },
);

// ── T3.1-AC5: Student-only routes redirect teachers ───────────────────────────

test(
  '@T3.1 @E2E teacher navigating to /trade is redirected to /teacher',
  async ({ page, request }) => {
    const teacher = createTeacher();

    const seedRes = await request.post(`${API_BASE}/test/seed`, { data: { users: [teacher] } });
    expect(seedRes.status()).toBe(201);

    try {
      // Log in as teacher
      await page.goto('/login');
      await page.getByTestId('email').fill(teacher.email);
      await page.getByTestId('password').fill(teacher.password);
      await page.getByTestId('login-button').click();
      await expect(page).toHaveURL('/teacher', { timeout: 10_000 });

      // Attempt direct navigation to student-only route
      await page.goto('/trade');
      await expect(page).toHaveURL('/teacher', { timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

test(
  '@T3.1 @E2E teacher navigating to /portfolio is redirected to /teacher',
  async ({ page, request }) => {
    const teacher = createTeacher();

    const seedRes = await request.post(`${API_BASE}/test/seed`, { data: { users: [teacher] } });
    expect(seedRes.status()).toBe(201);

    try {
      await page.goto('/login');
      await page.getByTestId('email').fill(teacher.email);
      await page.getByTestId('password').fill(teacher.password);
      await page.getByTestId('login-button').click();
      await expect(page).toHaveURL('/teacher', { timeout: 10_000 });

      await page.goto('/portfolio');
      await expect(page).toHaveURL('/teacher', { timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

test(
  '@T3.1 @E2E teacher navigating to /learn is redirected to /teacher',
  async ({ page, request }) => {
    const teacher = createTeacher();

    const seedRes = await request.post(`${API_BASE}/test/seed`, { data: { users: [teacher] } });
    expect(seedRes.status()).toBe(201);

    try {
      await page.goto('/login');
      await page.getByTestId('email').fill(teacher.email);
      await page.getByTestId('password').fill(teacher.password);
      await page.getByTestId('login-button').click();
      await expect(page).toHaveURL('/teacher', { timeout: 10_000 });

      await page.goto('/learn');
      await expect(page).toHaveURL('/teacher', { timeout: 5_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.1-AC6: Student registration unchanged ──────────────────────────────────

test(
  '@T3.1 @E2E student registers → unchanged flow, lands on /dashboard',
  async ({ page, request }) => {
    const form = uniqueStudentForm();

    try {
      await page.goto('/register');

      // Default role is student — "Student" button should already be selected
      // Fill form without toggling role
      await page.getByRole('textbox', { name: /display name \/ username/i }).fill(form.username);
      await page.locator('input[type="email"]').fill(form.email);
      await page.locator('input[type="date"]').fill(form.dob);
      await page.locator('input[type="password"]').fill(form.password);

      await page.locator('button[type="submit"]').click();

      await expect(page).toHaveURL('/dashboard', { timeout: 15_000 });
      await expect(page).not.toHaveURL('/teacher');
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: form.email } });
    }
  },
);

// ── T3.1-AC3: Teacher dashboard empty state ───────────────────────────────────

test(
  '@T3.1 @E2E teacher dashboard shows "Create your first class" empty state when no classes exist',
  async ({ page, request }) => {
    const teacher = createTeacher();

    const seedRes = await request.post(`${API_BASE}/test/seed`, { data: { users: [teacher] } });
    expect(seedRes.status()).toBe(201);

    try {
      await page.goto('/login');
      await page.getByTestId('email').fill(teacher.email);
      await page.getByTestId('password').fill(teacher.password);
      await page.getByTestId('login-button').click();
      await expect(page).toHaveURL('/teacher', { timeout: 10_000 });

      // Empty state: no classes yet
      await expect(page.getByText(/create your first class/i)).toBeVisible({ timeout: 5_000 });
      await expect(page.getByText(/no classes yet/i)).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.1-AC3: Teacher dashboard stats ─────────────────────────────────────────
// Note: This test requires pre-seeded class data. The seed API does not yet support
// seeding classes, so this test is annotated @Skip-until-T3.2 until the class seed
// endpoint is available (T3.2 story). It documents the expected behaviour.

test(
  '@T3.1 @E2E @Skip-until-T3.2 teacher dashboard shows class count and student count when classes exist',
  async ({ page, request }) => {
    // This test is intentionally skipped until T3.2 adds class + enrollment seed support.
    // When un-skipped, it should:
    // 1. Seed a teacher + 1 class + 2 enrolled students
    // 2. Navigate to /teacher
    // 3. Assert stat cards show "1" active class and "2" total students
    test.skip();
  },
);
