# Story T3.1: Teacher Registration and Dashboard

**Status:** review
**Epic:** Thread 3 — School & Classroom Loop
**Sprint Key:** t3-1-teacher-registration-and-dashboard
**Date Prepared:** 2026-04-28

> **Dev Agent Instruction:** Complete ALL Dev Tasks first, then switch to the QA persona (Quinn 🧪) and implement ALL QA Tasks before marking this story done. The story is not complete until both sections are fully checked off.

---

## Story

As a teacher,
I want to register with the teacher role and access a teacher-specific dashboard,
So that I can manage my classes and students from a dedicated workspace.

---

## Acceptance Criteria

**AC1 — Teacher registration creates a teacher-role account**
**Given** the register page at `/register`
**When** a user selects "I am a teacher", fills in email / username / password / date of birth, and submits
**Then** the account is created in the DB with `role = 'teacher'`, no FERPA `is_minor` check applies (teacher DOB not validated for age), and the JWT access token returned in the response contains `role: 'teacher'`

**AC2 — Teacher is redirected to the teacher dashboard on first login**
**Given** a successfully registered teacher
**When** the auth redirect resolves after registration or login
**Then** the user lands on `/teacher` (the teacher dashboard overview page), NOT `/dashboard`

**AC3 — Teacher dashboard overview page renders key stats**
**Given** a teacher at `/teacher`
**When** the page loads
**Then** it displays: total number of active classes, total enrolled students across all classes, a "My Classes" shortcut link, and an empty-state prompt ("Create your first class") when no classes exist yet

**AC4 — Teacher sees teacher-specific navigation**
**Given** a logged-in teacher
**When** they navigate any page within the `(teacher)` layout
**Then** the sidebar/nav shows: Dashboard, My Classes, Challenges, Reports — and does NOT show student-only items (Trade, Portfolio, Learn, Leaderboard)

**AC5 — Student-only routes redirect teachers to teacher dashboard**
**Given** a logged-in teacher
**When** they navigate directly to a student-only route (e.g. `/trade`, `/portfolio`, `/learn`)
**Then** they are redirected to `/teacher` with no error flash

**AC6 — Student registrations are unaffected**
**Given** a user who selects "I am a student" on the register page
**When** they submit the form
**Then** `role = 'student'` is stored (existing behaviour unchanged), is_minor check still applies, redirect goes to `/dashboard` as before

---

## Tasks / Subtasks

### Task 1 — Backend: accept `role` in register endpoint

- [x] In `apps/api/src/controllers/auth.controller.ts`:
  - Add `role: z.enum(['student', 'teacher']).default('student')` to `registerSchema` (remove the P-8 comment / restriction)
  - Pass the validated `role` field into the INSERT:
    ```sql
    INSERT INTO users(email, username, password_hash, role, date_of_birth, is_minor)
    VALUES($1, $2, $3, $4, $5, $6)
    ```
    where `$4 = body.role` (validated enum, never raw string from request)
  - Skip the `is_minor` age gate when `role === 'teacher'` (teachers can be any age)
  - Return `role` in the registration response body (already returned via `RETURNING role`)

### Task 2 — Backend: add teacher summary endpoint

- [x] In `apps/api/src/controllers/teacher.controller.ts`, add `getTeacherDashboard`:
  - Filters on `c.is_active = true` only (class_enrollments has no is_active column)
  - Returns `{ class_count, student_count }` as integers via `::int` cast
- [x] Register in `apps/api/src/routes/index.ts`:
  ```typescript
  router.get('/teacher/dashboard', authMiddleware, requireRole('teacher', 'admin'), teacher.getTeacherDashboard);
  ```

### Task 3 — Frontend: teacher dashboard overview page

- [x] Created `apps/web/app/(teacher)/teacher/page.tsx`:
  - Client component using TanStack Query
  - Renders: class count card, student count card, "My Classes" quick action
  - Empty state: when `class_count === 0`, renders GraduationCap + "Create your first class" CTA → `/teacher/classes`

### Task 4 — Frontend: teacher-specific sidebar nav

- [x] Updated `apps/web/components/layout/Sidebar.tsx`:
  - `teacherNav` updated: Dashboard → `/teacher`, My Classes, Challenges, Reports (with BarChart2 icon)
  - Logo link is role-aware: teachers → `/teacher`, students → `/dashboard`

### Task 5 — Frontend: auth redirect after login/register

- [x] In `apps/web/app/(auth)/register/page.tsx`: post-registration redirect to `/teacher` when `role === 'teacher'`, `/dashboard` otherwise; client-side age gate skipped for teachers
- [x] Created `apps/web/middleware.ts`: Next.js middleware using `getToken` to redirect teachers away from student-only routes (`/trade`, `/portfolio`, `/learn`, `/leaderboard`, `/badges`, `/challenges`, `/ai-coach`) → `/teacher`

---

## Dev Notes

### Critical: role registration gap (P-8)
The previous T1.x code review explicitly stripped `role` from `registerSchema` (comment: "P-8: role removed — all email/password registrations default to student"). This was correct for Phase 1 but is now the primary blocker for Thread 3. Task 1 restores it with a validated enum — never trust raw user input; always use `z.enum(['student', 'teacher'])`.

### Age gate skip for teachers
The existing `is_minor` check uses `calculateAge(dateOfBirth)` and blocks users under 13. Teachers must not be blocked by this — skip the COPPA age check when `role === 'teacher'`. Teacher `is_minor` should always be `false`.

### Teacher layout already guards role
`apps/web/app/(teacher)/layout.tsx` already performs:
```typescript
if (session.user.role !== 'teacher' && session.user.role !== 'admin') redirect('/dashboard');
```
No change needed to the layout. Task 5 is about the inverse — student routes redirecting teachers out.

### Teacher routes already registered (no DB migrations needed)
`apps/api/src/routes/index.ts` already registers `/teacher/classes*` and `/teacher/classes/:classId*` under `requireRole('teacher', 'admin')`. The new `/teacher/dashboard` endpoint (Task 2) is additive only.

### DB schema: no migrations required for this story
`users.role` column already accepts `'teacher'` — it's an existing enum value in the schema. The `classes` and `class_enrollments` tables from migration `008_schools_classes.sql` are already present.

### Teacher dashboard page is genuinely missing
`apps/web/app/(teacher)/teacher/` only contains a `classes/` subdirectory. There is **no `page.tsx`** — navigating to `/teacher` would 404. Task 3 creates it.

### Sidebar role branching
Inspect `apps/web/components/layout/Sidebar.tsx` before implementing Task 4 — it may already have partial branching from T1.15/T1.17. Extend existing patterns rather than rewriting.

### Token shape
`signAccessToken` in `auth.controller.ts` already embeds `role` in the JWT payload:
```typescript
jwt.sign({ userId, role, isPro }, env.JWT_SECRET, { expiresIn: '15m' })
```
NextAuth's token callback must forward this `role` field to `session.user.role` — verify `apps/web/lib/auth.ts` JWT/session callbacks include `token.role = user.role` and `session.user.role = token.role`.

---

## QA Tasks / Test Coverage

### Unit / Integration Tests (API — `apps/api/src/controllers/auth.controller.test.ts`)
- [x] `POST /auth/register` with `role: 'teacher'` → 201, `users.role = 'teacher'` in DB (T3.1-AC1 — role: teacher stored in DB INSERT)
- [x] `POST /auth/register` with `role: 'teacher'` → JWT payload contains `role: 'teacher'` (T3.1-AC1 — JWT payload)
- [x] `POST /auth/register` with `role: 'teacher'` → age gate NOT applied (DOB < 13 accepted) (T3.1-AC1 — DOB < 13)
- [x] `POST /auth/register` with `role: 'student'` → unchanged behaviour, `is_minor` still computed (T3.1-AC6)
- [x] `POST /auth/register` without `role` field → defaults to `'student'` (T3.1 — role defaults to student)
- [x] `POST /auth/register` with `role: 'admin'` → rejected (not in enum) (T3.1 — role: admin rejected)
- [x] `GET /teacher/dashboard` with teacher JWT → 200, returns `{ class_count, student_count }` (`teacher.controller.test.ts`)
- [x] `GET /teacher/dashboard` query does not reference `ce.is_active` (schema correctness guard) (`teacher.controller.test.ts`)

### E2E Tests (Playwright — `apps/web/tests/e2e/teacher.spec.ts`)
- [x] Teacher registers via "I am a teacher" toggle → lands on `/teacher`, not `/dashboard`
- [x] Teacher logs in → sidebar shows "My Classes" not "Trade" or "Learn"
- [x] Teacher navigates to `/trade` directly → redirected to `/teacher`
- [x] Teacher navigates to `/portfolio` → redirected to `/teacher`
- [x] Teacher navigates to `/learn` → redirected to `/teacher`
- [x] Student registers → unchanged flow, lands on `/dashboard`
- [x] Teacher dashboard shows "Create your first class" empty state when no classes exist
- [x] Teacher dashboard shows class count + student count (annotated `@Skip-until-T3.2` — requires class seed support)

### QA Agent Record
- **Agent:** Quinn 🧪 (embedded in `/bmad-dev-story` T3.1 run)
- **Tests added:**
  - `apps/api/src/controllers/auth.controller.test.ts`: +8 tests (T3.1 teacher role describe block + P8→T3.1 rewrite + is_minor param index fixes)
  - `apps/api/src/controllers/teacher.controller.test.ts`: NEW — 4 tests (dashboard returns data, zeros, active-only filter, schema guard)
  - `apps/web/tests/e2e/teacher.spec.ts`: NEW — 8 E2E tests (7 runnable + 1 skip-until-T3.2)
- **Suite result:** 182 API tests pass (0 failures), 147 web tests pass (0 failures)
- **Known gap:** Dashboard "with classes" E2E test needs class seed support from T3.2 before it can run

---

## Dev Agent Record

### Agent Model Used
Claude Sonnet 4.6 (claude-sonnet-4-6)

### Completion Notes
- T3.1 restores the P-8 `role` restriction: `registerSchema` now accepts `z.enum(['student', 'teacher'])` with a `'student'` default. `'admin'` and arbitrary values are rejected by Zod.
- Age gate is skipped for teachers: `if (role === 'student' && age < 13)`. Teacher `is_minor` is always `false`.
- `getTeacherDashboard` filters only on `c.is_active = true` — `class_enrollments` has no `is_active` column (DB schema `008_schools_classes.sql`).
- `middleware.ts` uses `getToken` (edge-compatible) and covers `/trade`, `/portfolio`, `/learn`, `/leaderboard`, `/badges`, `/challenges`, `/ai-coach`.
- The teacher dashboard page is a client component (TanStack Query) rather than a server component due to the existing pattern in the `(teacher)` route group.

### File List
- `apps/api/src/controllers/auth.controller.ts` — MODIFIED: role in registerSchema, INSERT params, age gate skip
- `apps/api/src/controllers/teacher.controller.ts` — MODIFIED: added getTeacherDashboard
- `apps/api/src/routes/index.ts` — MODIFIED: GET /teacher/dashboard route registered
- `apps/web/app/(teacher)/teacher/page.tsx` — CREATED
- `apps/web/components/layout/Sidebar.tsx` — MODIFIED: teacherNav updated, logo link role-aware
- `apps/web/app/(auth)/register/page.tsx` — MODIFIED: age gate + redirect role-aware
- `apps/web/middleware.ts` — CREATED: teacher → /teacher redirect for student-only routes
- `apps/api/src/controllers/auth.controller.test.ts` — MODIFIED: P8 test rewritten, is_minor param indexes fixed, T3.1 teacher tests added
- `apps/api/src/controllers/teacher.controller.test.ts` — CREATED
- `apps/api/src/routes/test.routes.ts` — MODIFIED: seed route accepts `role` field
- `packages/shared-types/src/testing.ts` — MODIFIED: StudentPayload gets optional `role`
- `apps/web/tests/fixtures/factories.ts` — MODIFIED: createTeacher() added
- `apps/web/tests/e2e/teacher.spec.ts` — CREATED

### Change Log
- 2026-04-28: T3.1 story created — teacher registration and dashboard
- 2026-04-29: T3.1 implemented and QA tasks completed — status → review
