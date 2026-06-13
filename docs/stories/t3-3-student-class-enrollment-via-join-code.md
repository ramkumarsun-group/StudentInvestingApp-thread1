# Story T3.3: Student Class Enrollment via Join Code

**Status:** review
**Epic:** Thread 3 — School & Classroom Loop
**Sprint Key:** t3-3-student-class-enrollment-via-join-code
**Date Prepared:** 2026-04-29

> **Dev Agent Instruction:** Complete ALL Dev Tasks first, then switch to the QA persona (Quinn 🧪) and implement ALL QA Tasks before marking this story done. The story is not complete until both sections are fully checked off.

---

## Story

As a student,
I want to join a class using my teacher's join code,
So that I can participate in class challenges and appear on the class leaderboard.

---

## Acceptance Criteria

**AC1 — Valid join code enrolls student**
**Given** I am a student and have a valid 6-character join code from my teacher
**When** I enter the code in "Join a Class" and submit
**Then** I am enrolled in the class, a class-specific portfolio is created with the class's `starting_cash`, and the teacher's roster shows me immediately on next load

**AC2 — Invalid join code shows clear error**
**Given** I enter a join code that does not exist or belongs to an inactive class
**When** I submit
**Then** I see a clear inline error: "Class not found — check your code and try again"

**AC3 — Already-enrolled student is rejected**
**Given** I am already enrolled in a class
**When** I attempt to enter a different join code
**Then** I see an error: "You're already enrolled in a class (one class per student)"

**AC4 — My Classes widget shows enrollment status**
**Given** I am enrolled in a class
**When** I visit my Dashboard or the Leaderboard page
**Then** I see my class name and join date; the class leaderboard tab becomes available

**AC5 — Unenrolled student sees invitation prompt**
**Given** I am a student not enrolled in any class
**When** I visit the Dashboard
**Then** I see a dismissible "Join a class" prompt with a join code input field

---

## Tasks / Subtasks

### Task 1 — Backend: confirm `joinClass` and `getMyClasses` are complete ✅ (no changes)

- [x] Backend confirmed complete. **Bug found and fixed:** `joinClass` was inserting the class portfolio with `is_active` defaulting to `true`, which would shadow the global portfolio in `getPortfolio` (filters `WHERE is_active=true`). Fixed: INSERT now explicitly sets `is_active=false`.
- [x] `getMyClasses` updated to include `ce.enrolled_at` in SELECT + GROUP BY (required for AC4 join date display).

### Task 2 — Frontend: "Join a Class" modal in student Dashboard

- [x] `apps/web/app/(dashboard)/dashboard/page.tsx` updated:
  - `useQuery(['my-classes'])` → `GET /classes/my`
  - Dismissible join prompt when no class enrolled (`dismissed` state, X button)
  - "My Class" info card when enrolled (class name, teacher, join date)

### Task 3 — Frontend: Join Class mutation logic

- [x] `joinMutation` added with `onSuccess` (toast + invalidate) and `onError` (apiClient rejects with `{ error: string }` — pattern corrected from story draft)
- [x] Input auto-uppercases and limits to 6 chars; Enter key triggers join
- [x] `data-testid` attributes on input, button, and error para for E2E targeting

### Task 4 — Frontend: validate class portfolio doesn't interfere with global portfolio

- [x] `joinClass` fix (Task 1): class portfolio `is_active=false` ensures `getPortfolio` always returns the student's global portfolio. Confirmed via E2E test and unit test (`T3.3-AC1 — class portfolio created with is_active=false`).

---

## Dev Notes

### Backend is complete — no changes required
`joinClass` in `apps/api/src/controllers/teacher.controller.ts` already:
1. Looks up class by join code (uppercased) where `is_active=true`
2. Returns 404 if not found
3. Returns 409 ("Already enrolled") if `class_enrollments` row exists
4. Inserts class portfolio with `classObj.starting_cash` as `virtual_cash`
5. Inserts `class_enrollments(class_id, student_id, portfolio_id)`

### Class portfolio isolation
The join creates a SECOND portfolio for the student (`is_active` defaults to whatever the INSERT sets — check migration). The global portfolio (`is_active=true`) must remain the canonical portfolio for trading and global leaderboard. The class portfolio is used for class-scoped challenge tracking only. Dev should verify the global portfolio query (`WHERE is_active=true`) still works after joining.

### No migration required
`classes`, `class_enrollments`, and `portfolios` tables all exist.

### apiClient error shape
`apiClient` uses axios. On 409, `err.response.data.error` will be `'Already enrolled'`. On 404, it will be `'Class not found'`.

### Join code format
Always send uppercased: `joinCode.trim().toUpperCase()`. The backend also toUpperCase()s it, but normalise on the client too for UX.

---

## QA Tasks / Test Coverage

### Unit / Integration Tests (API — `teacher.controller.test.ts`)
- [x] `POST /classes/join` valid code → 201, returns classId + portfolioId
- [x] `POST /classes/join` class portfolio `is_active=false` (schema correctness + global portfolio isolation)
- [x] `POST /classes/join` class portfolio uses `starting_cash` as `virtual_cash`
- [x] `POST /classes/join` invalid code → 404
- [x] `POST /classes/join` already enrolled → 409 "Already enrolled"
- [x] `GET /classes/my` → returns enrolled classes with `teacher_name` and `enrolled_at`
- [x] `GET /classes/my` not enrolled → empty array
- [x] `GET /classes/my` query selects `ce.enrolled_at` (AC4 join date requirement)

### E2E Tests (Playwright — `apps/web/tests/e2e/student-enrollment.spec.ts`)
- [x] Student (not enrolled) visits dashboard → "Join a class" prompt visible
- [x] Valid join code → enrolled, success toast, class card appears
- [x] Invalid join code → inline error "Class not found — check your code and try again"
- [x] Already-enrolled student → 409 verified at API level (AC3)
- [x] After enrolling + reload, join prompt replaced by class info card
- [x] Global portfolio ($100,000) still shows after joining a class

### QA Agent Record
- **Agent:** Quinn 🧪 (embedded in `/bmad-dev-story` T3.3 run)
- **Tests added:**
  - `apps/api/src/controllers/teacher.controller.test.ts`: +8 tests (`joinClass` + `getMyClasses` T3.3 suites)
  - `apps/web/tests/e2e/student-enrollment.spec.ts`: NEW — 6 E2E tests
  - `apps/web/app/(dashboard)/dashboard/dashboard.desktop.test.tsx`: MODIFIED — added `useMutation`, `useQueryClient`, `sonner`, `learn-utils` mocks
- **Suite result:** 195 API tests pass, 147 web tests pass (0 failures)

---

## Dev Agent Record

### Agent Model Used
Claude Sonnet 4.6 (claude-sonnet-4-6)

### Completion Notes
- **Backend bug fixed (Task 1):** `joinClass` was creating the class portfolio with `is_active=true` (the column's DEFAULT), causing it to shadow the student's global portfolio in `getPortfolio`/`getHoldings`/`getPortfolioHistory` (all query `WHERE is_active=true`). Fixed with explicit `is_active=false` in the INSERT.
- **Backend enhancement (Task 1):** `getMyClasses` now includes `ce.enrolled_at` in the SELECT + GROUP BY, enabling AC4 join date display.
- **apiClient error shape correction:** The story draft's `onError` accessed `err.response?.data?.error` but `apiClient` interceptor already rejects with `err.response.data`. The correct shape is `(err as { error?: string })?.error`.
- **Dashboard mock fix:** The existing `dashboard.desktop.test.tsx` mocked `@tanstack/react-query` with only `useQuery`. After T3.3 added `useMutation` + `useQueryClient`, the mock was extended.
- `dismissed` state intentionally resets on page reload — no localStorage persistence needed for MVP.

### File List
- `apps/api/src/controllers/teacher.controller.ts` — MODIFIED: `joinClass` class portfolio `is_active=false`; `getMyClasses` includes `enrolled_at`
- `apps/web/app/(dashboard)/dashboard/page.tsx` — MODIFIED: `['my-classes']` query, `joinMutation`, join prompt + class info card UI
- `apps/web/app/(dashboard)/dashboard/dashboard.desktop.test.tsx` — MODIFIED: extended TanStack Query mock
- `apps/api/src/controllers/teacher.controller.test.ts` — MODIFIED: T3.3 `joinClass` + `getMyClasses` suites
- `apps/web/tests/e2e/student-enrollment.spec.ts` — CREATED

### Change Log
- 2026-04-29: T3.3 story created — student class enrollment
- 2026-04-29: T3.3 implemented and QA tasks completed — status → review
