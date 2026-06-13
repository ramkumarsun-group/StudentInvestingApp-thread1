/**
 * T3.2 — Class Creation and Join Code E2E tests.
 *
 * @T3.2 @E2E @Teacher
 *
 * Covers:
 * - Create class modal → success state with join code
 * - Join code copy button (modal success state and class card)
 * - Classes grid shows name, join code, student count, creation date
 * - Inline validation: empty name is rejected before API call
 * - Class detail page shows join code with working copy button
 */

import { test, expect, Page } from '@playwright/test';
import { createTeacher } from '../fixtures/factories';

const API_BASE = process.env.PLAYWRIGHT_API_URL ?? 'http://localhost:4000/api/v1';

// ── Helpers ────────────────────────────────────────────────────────────────────

/** Seeds a teacher account, logs in, and returns to stay on /teacher */
async function loginAsTeacher(page: Page, request: ReturnType<typeof page['request']['newContext']> extends Promise<infer R> ? R : never, teacher: ReturnType<typeof createTeacher>) {
  const seedRes = await (request as Parameters<typeof loginAsTeacher>[1]).post(`${API_BASE}/test/seed`, {
    data: { users: [teacher] },
  });
  expect(seedRes.status()).toBe(201);

  await page.goto('/login');
  await page.getByTestId('email').fill(teacher.email);
  await page.getByTestId('password').fill(teacher.password);
  await page.getByTestId('login-button').click();
  await expect(page).toHaveURL('/teacher', { timeout: 10_000 });
}

/** Opens My Classes and clicks "New Class" button */
async function openCreateModal(page: Page) {
  await page.goto('/teacher/classes');
  await page.getByRole('button', { name: /new class/i }).click();
  await expect(page.getByRole('heading', { name: /create new class/i })).toBeVisible();
}

/** Grants clipboard-read and clipboard-write permissions via context */

// ── T3.2-AC1: Create class → success state with join code ─────────────────────

test(
  '@T3.2 @E2E create class → modal transitions to success state showing join code',
  async ({ page, request, context }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);

    try {
      await openCreateModal(page);

      // Fill class name
      await page.getByLabel(/class name/i).fill('AP Finance Period 1');
      await page.getByRole('button', { name: /^create$/i }).click();

      // Success state: CheckCircle + join code + Done button
      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });
      const joinCodeEl = page.getByTestId('new-class-join-code');
      await expect(joinCodeEl).toBeVisible();

      // Join code must be 6 uppercase alphanumeric chars
      const joinCode = await joinCodeEl.textContent();
      expect(joinCode?.trim()).toMatch(/^[A-Z0-9]{6}$/);
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC1: Join code copy button in success modal ──────────────────────────

test(
  '@T3.2 @E2E join code copy button in success state writes to clipboard',
  async ({ page, request, context }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);

    // Grant clipboard permission
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    try {
      await openCreateModal(page);
      await page.getByLabel(/class name/i).fill('Finance 101');
      await page.getByRole('button', { name: /^create$/i }).click();

      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });
      const joinCode = (await page.getByTestId('new-class-join-code').textContent())?.trim() ?? '';

      // Click copy button in modal
      await page.getByRole('button', { name: /copy join code/i }).click();

      // Toast should say "Copied <code>!"
      await expect(page.getByText(new RegExp(`Copied ${joinCode}`, 'i'))).toBeVisible({ timeout: 3_000 });

      // Clipboard should contain the code
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard).toBe(joinCode);
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC3: New class appears in grid after closing modal ───────────────────

test(
  '@T3.2 @E2E new class appears in My Classes grid after closing success modal',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);

    try {
      await openCreateModal(page);
      await page.getByLabel(/class name/i).fill('Econ 101');
      // Fill semester too
      await page.getByLabel(/semester/i).fill('Spring 2026');
      await page.getByRole('button', { name: /^create$/i }).click();

      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });

      // Close modal via Done button
      await page.getByRole('button', { name: /^done$/i }).click();

      // Modal dismissed
      await expect(page.getByText(/class created!/i)).not.toBeVisible();

      // Class card appears in grid
      await expect(page.getByText('Econ 101')).toBeVisible({ timeout: 5_000 });
      await expect(page.getByText('0 students')).toBeVisible();

      // Creation date should be visible (formatted like "Apr 29, 2026")
      await expect(page.getByText(/\w+ \d+, \d{4}/)).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC3: Class card copy button ─────────────────────────────────────────

test(
  '@T3.2 @E2E class card copy button copies join code and shows toast',
  async ({ page, request, context }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    try {
      // Create a class first
      await openCreateModal(page);
      await page.getByLabel(/class name/i).fill('Card Copy Test Class');
      await page.getByRole('button', { name: /^create$/i }).click();
      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });
      const joinCode = (await page.getByTestId('new-class-join-code').textContent())?.trim() ?? '';
      await page.getByRole('button', { name: /^done$/i }).click();

      // Now the class card is visible — click its copy button
      // The copy button is inside the card (aria-label="Copy join code")
      await page.getByRole('button', { name: /copy join code/i }).first().click();

      await expect(page.getByText(new RegExp(`Copied ${joinCode}`, 'i'))).toBeVisible({ timeout: 3_000 });
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC4: Inline validation — empty name ──────────────────────────────────

test(
  '@T3.2 @E2E submitting create form with empty class name shows inline error',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);

    try {
      await openCreateModal(page);

      // Leave name empty and click Create
      await page.getByRole('button', { name: /^create$/i }).click();

      // Inline error should appear
      await expect(page.getByText('Class name is required')).toBeVisible();

      // Still on the form — success state NOT shown
      await expect(page.getByText(/class created!/i)).not.toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC2: Class detail page join code with copy button ────────────────────

test(
  '@T3.2 @E2E class detail page shows join code prominently with copy button',
  async ({ page, request }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);

    try {
      // Create class via UI
      await openCreateModal(page);
      await page.getByLabel(/class name/i).fill('Detail Page Test');
      await page.getByRole('button', { name: /^create$/i }).click();
      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });
      const joinCode = (await page.getByTestId('new-class-join-code').textContent())?.trim() ?? '';
      await page.getByRole('button', { name: /^done$/i }).click();

      // Navigate to the class detail via the card link
      await page.getByText('Detail Page Test').click();
      await expect(page).toHaveURL(/\/teacher\/classes\/[a-z0-9-]+/, { timeout: 5_000 });

      // Join code in mono font visible on detail page
      await expect(page.getByText(joinCode)).toBeVisible();

      // Copy button present (aria-label="Copy join code")
      await expect(page.getByRole('button', { name: /copy join code/i })).toBeVisible();
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);

// ── T3.2-AC2: Copy button on detail page ──────────────────────────────────────

test(
  '@T3.2 @E2E copy button on class detail page writes join code to clipboard and shows toast',
  async ({ page, request, context }) => {
    const teacher = createTeacher();
    await loginAsTeacher(page, request, teacher);
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    try {
      // Create class via UI
      await openCreateModal(page);
      await page.getByLabel(/class name/i).fill('Detail Copy Test');
      await page.getByRole('button', { name: /^create$/i }).click();
      await expect(page.getByText(/class created!/i)).toBeVisible({ timeout: 8_000 });
      const joinCode = (await page.getByTestId('new-class-join-code').textContent())?.trim() ?? '';
      await page.getByRole('button', { name: /^done$/i }).click();

      // Navigate to detail page
      await page.getByText('Detail Copy Test').click();
      await expect(page).toHaveURL(/\/teacher\/classes\/[a-z0-9-]+/, { timeout: 5_000 });

      // Click copy button
      await page.getByRole('button', { name: /copy join code/i }).click();

      // Toast confirmation
      await expect(page.getByText(new RegExp(`Copied ${joinCode}`, 'i'))).toBeVisible({ timeout: 3_000 });

      // Clipboard should contain the code
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboard).toBe(joinCode);
    } finally {
      await request.delete(`${API_BASE}/test/teardown`, { data: { email: teacher.email } });
    }
  },
);
