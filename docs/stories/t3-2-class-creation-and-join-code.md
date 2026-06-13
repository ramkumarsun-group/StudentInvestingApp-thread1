# Story T3.2: Class Creation and Join Code

**Status:** review
**Epic:** Thread 3 — School & Classroom Loop
**Sprint Key:** t3-2-class-creation-and-join-code
**Date Prepared:** 2026-04-28

> **Dev Agent Instruction:** Complete ALL Dev Tasks first, then switch to the QA persona (Quinn 🧪) and implement ALL QA Tasks before marking this story done. The story is not complete until both sections are fully checked off.

---

## Story

As a teacher,
I want to create a named class and receive a join code instantly,
So that I can onboard students in under 5 minutes.

---

## Acceptance Criteria

**AC1 — Create class and display join code within 3 seconds**
**Given** I am on My Classes (`/teacher/classes`) and click "Create Class"
**When** I enter a class name and submit
**Then** a class is created, the modal transitions to a success state that prominently displays the generated 6-character join code with a one-click copy button, all within 3 seconds of submit

**AC2 — Class detail page shows join code with copy button**
**Given** my class is created
**When** I navigate to the class detail page (`/teacher/classes/:classId`)
**Then** the join code is prominently displayed in mono font with a clipboard copy button; clicking the button copies the code and shows a brief "Copied!" confirmation

**AC3 — My Classes lists all classes with name, join code, student count, and creation date**
**Given** I have created multiple classes
**When** I view My Classes
**Then** each class card shows: class name, join code (mono), student count, semester, academic year, and formatted creation date (e.g. "Apr 15, 2026")

**AC4 — Empty class name is rejected with inline error**
**Given** I am in the Create Class modal
**When** I submit with an empty class name
**Then** an inline error "Class name is required" appears beneath the input; the form is not submitted to the API

---

## Tasks / Subtasks

### Task 1 — Create class modal: success state with join code

- [x] In `apps/web/app/(teacher)/teacher/classes/page.tsx`:
  - Added `newClassCode` state; `onSuccess` captures `join_code` from response and sets it
  - When `newClassCode` is set, modal renders success state with CheckCircle icon, code in `font-mono tracking-[0.3em] text-3xl`, copy button (aria-label="Copy join code"), and "Done" button that resets all modal state
  - `qc.invalidateQueries` still fires so the grid refreshes in the background

### Task 2 — Class cards: add copy button and creation date

- [x] Class type extended with `created_at: string`
- [x] Each card shows join code pill + Copy button (aria-label="Copy join code") and formatted `created_at` below the meta row

### Task 3 — Copy helper (shared between modal and detail page)

- [x] `handleCopy(code)` added — `navigator.clipboard.writeText` with `toast.success`/`toast.error` fallback

### Task 4 — Class detail page: add copy button to join code

- [x] `apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx` — Copy button added next to join code; `handleCopy` function added; `Copy` and `toast` imported

### Task 5 — Inline validation on class name field

- [x] `nameError` state added; `handleCreate()` guard: empty `.trim()` → sets error, returns without API call
- [x] Error cleared on `onChange`; rendered beneath input as `text-negative text-xs`

---

## Dev Notes

### Backend is complete — no changes needed
All three endpoints are already implemented and registered:
- `POST /api/v1/teacher/classes` → `createClass` — returns full class row including `join_code`, `id`, `created_at` ✅
- `GET /api/v1/teacher/classes` → `getTeacherClasses` — returns array with `student_count` via LEFT JOIN ✅
- `GET /api/v1/teacher/classes/:classId` → `getClassDetail` — returns class + students array ✅

Routes are guarded: `authMiddleware + requireRole('teacher', 'admin')`.

### Join code format
`generateJoinCode()` produces 6 uppercase alphanumeric chars from `Math.random().toString(36).substring(2, 8).toUpperCase()`. The DB column is `VARCHAR(8)` with a `UNIQUE` constraint. The uniqueness spin-loop in `createClass` handles collisions. No changes needed.

### class_enrollments has no `is_active` column
The `classes` table has `is_active BOOLEAN` but `class_enrollments` does NOT — it only has `class_id`, `student_id`, `portfolio_id`, `enrolled_at`. The T3.1 dashboard query draft referenced `ce.is_active = true` which would fail. In T3.1 implementation, filter on `c.is_active = true` (classes table only), not on `ce.is_active`.

### Existing classes page patterns to follow
`apps/web/app/(teacher)/teacher/classes/page.tsx` already uses:
- `useQuery` / `useMutation` from TanStack Query
- `apiClient.post('/teacher/classes', data)` — note: `apiClient` wraps fetch with auth headers; the response shape is `{ data: ClassRow }` (single object from `res.json({ data: rows[0] })`)
- `toast.success` / `toast.error` from sonner
- Editorial Intelligence tokens: `bg-surface-container-high`, `text-on-surface-variant`, `text-primary`, `btn-primary`, `card`, `input` Tailwind class shortcuts

### Existing class detail page patterns to follow
`apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx` already:
- Uses `useParams<{ classId: string }>()` (not `use(params)` — this is a client component)
- Fetches via `apiClient.get(`/teacher/classes/${classId}`)` → response shape: `{ data: { name, join_code, semester, students: [...] } }`
- Uses `formatUSD`, `formatPercent` from `@student-investing/shared-utils`
- Uses `cn` from `@/lib/utils` for conditional classes

### apiClient response shape
`apiClient` is configured to unwrap the outer envelope. Verify by checking `apps/web/lib/api-client.ts` — if it returns raw `axios` response, access via `.data.data`; if it auto-unwraps, access directly. The existing classes page does `.then((r: { data: unknown[] }) => r.data)` suggesting the outer `{ data }` wrapper is NOT auto-unwrapped. Keep consistent with existing patterns.

### No migrations required
`classes` and `class_enrollments` tables already exist in `008_schools_classes.sql`. `classes.created_at` is already a column (TIMESTAMPTZ with DEFAULT NOW()).

---

## QA Tasks / Test Coverage

### Unit / Integration Tests (API)
- [x] `POST /teacher/classes` → 201, returns `join_code` (6-char uppercase alphanumeric) (`teacher.controller.test.ts`)
- [x] `POST /teacher/classes` — response includes `id`, `name`, `created_at` (`teacher.controller.test.ts`)
- [x] `POST /teacher/classes` with duplicate class name → still 201 (names are not unique) (`teacher.controller.test.ts`)
- [x] `GET /teacher/classes` → returns array with `student_count` and `created_at` (`teacher.controller.test.ts`)
- [x] `GET /teacher/classes` → returns empty array when no classes (`teacher.controller.test.ts`)

### E2E Tests (Playwright — `apps/web/tests/e2e/teacher-classes.spec.ts`)
- [x] Teacher clicks "Create Class", fills name → modal transitions to success state showing join code
- [x] Join code in success state has a working copy button (clipboard write + toast)
- [x] After closing modal, new class appears in My Classes grid with correct name, join code, student count (0), and creation date
- [x] Class card copy button copies join code and shows toast "Copied!"
- [x] Submitting create form with empty class name → inline error shown, API not called
- [x] Navigating to class detail page → join code shown with copy button
- [x] Copy button on class detail page copies code and shows toast

### QA Agent Record
- **Agent:** Quinn 🧪 (embedded in `/bmad-dev-story` T3.2 run)
- **Tests added:**
  - `apps/api/src/controllers/teacher.controller.test.ts`: +5 tests (`createClass` + `getTeacherClasses` T3.2 suite)
  - `apps/web/tests/e2e/teacher-classes.spec.ts`: NEW — 7 E2E tests
- **Suite result:** 187 API tests pass (0 failures), 147 web tests pass (0 failures)

---

## Dev Agent Record

### Agent Model Used
Claude Sonnet 4.6 (claude-sonnet-4-6)

### Completion Notes
- Backend was fully complete (no changes needed); all 5 tasks are pure frontend.
- `classes/page.tsx` rewritten to add success-state modal flow, `handleCopy`, `nameError` inline validation, `created_at` display, and per-card copy button. `formatUSD` import removed (unused).
- `[classId]/page.tsx` received minimal additions: `handleCopy` + `Copy` icon + `toast` import; join-code row now includes the copy button.
- `data-testid="new-class-join-code"` added to the success state span so E2E tests can target it reliably without brittle text matching.
- All modal-state resets are centralised in `handleCloseModal()` to avoid state leaks across open/close cycles.

### File List
- `apps/web/app/(teacher)/teacher/classes/page.tsx` — MODIFIED (Tasks 1–3, 5)
- `apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx` — MODIFIED (Task 4)
- `apps/api/src/controllers/teacher.controller.test.ts` — MODIFIED: T3.2 `createClass` + `getTeacherClasses` suites added
- `apps/web/tests/e2e/teacher-classes.spec.ts` — CREATED

### Change Log
- 2026-04-28: T3.2 story created — class creation and join code UX
- 2026-04-29: T3.2 implemented and QA tasks completed — status → review
