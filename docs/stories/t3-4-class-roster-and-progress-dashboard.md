# Story T3.4: Class Roster and Progress Dashboard

**Status:** review
**Epic:** Thread 3 — School & Classroom Loop
**Sprint Key:** t3-4-class-roster-and-progress-dashboard
**Date Prepared:** 2026-04-29

> **Dev Agent Instruction:** Complete ALL Dev Tasks first, then switch to the QA persona (Quinn 🧪) and implement ALL QA Tasks before marking this story done. The story is not complete until both sections are fully checked off.

---

## Story

As a teacher,
I want to see all my students' activity in a single view,
So that I can identify who is engaged and who needs support.

---

## Acceptance Criteria

**AC1 — Roster table shows full activity columns**
**Given** I open a class detail page with enrolled students
**When** it loads
**Then** I see a table with columns: Rank, Student, Portfolio Return %, XP Earned, Modules Completed, Trades Placed, Last Active date — sorted by portfolio return descending

**AC2 — Data reflects latest student activity**
**Given** a student completes a lesson or places a trade
**When** I refresh the class detail page
**Then** the updated modules completed / trades placed counts are reflected

**AC3 — Empty state shows join code prominently**
**Given** I have no students enrolled in the class
**When** I view the class detail page
**Then** an empty state is shown with the join code in large mono font, a copy button, and the text "Share this code with your students to get started"

---

## Tasks / Subtasks

### Task 1 — Backend: extend `getClassDetail` with trades count and last active

- [x] In `apps/api/src/controllers/teacher.controller.ts`, updated the `getClassDetail` student query:
  - Added `COUNT(DISTINCT o.id) AS trades_placed`
  - Added `GREATEST(MAX(o.created_at), MAX(ulp.completed_at)) AS last_active` — using `completed_at` (not `updated_at` which does not exist on `user_lesson_progress`)
  - Added `LEFT JOIN orders o ON o.user_id=u.id`
  - Added `ORDER BY p.total_return_pct DESC NULLS LAST`

### Task 2 — Frontend: add Trades Placed and Last Active columns to roster table

- [x] In `apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx`:
  - Extended the student type with `trades_placed: number` and `last_active: string | null`
  - Added `Trades` and `Last Active` table headers
  - Renders `trades_placed` as plain number
  - Renders `last_active` using `dayjs(last_active).fromNow()`, or `—` when null
  - Added `import dayjs from 'dayjs'` + `import relativeTime from 'dayjs/plugin/relativeTime'` + `dayjs.extend(relativeTime)`

### Task 3 — Frontend: empty state when no students enrolled

- [x] In `apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx`:
  - When `cls.students.length === 0`, renders empty state card with:
    - `Users` icon, "No students enrolled yet." heading
    - "Share this code with your students to get started:" copy
    - Join code in large mono font (`data-testid="empty-state-join-code"`)
    - Copy button reusing `handleCopy`

### Task 4 — Frontend: summary stats update for trades

- [x] Added **Total Trades** as 5th stat (sum of `trades_placed` across all students)
- [x] Grid uses `grid-cols-2 md:grid-cols-4 lg:grid-cols-5` to accommodate 5 stats

---

## Dev Notes

### `user_lesson_progress` schema — completed_at not updated_at
The story draft referenced `ulp.updated_at` but `user_lesson_progress` only has `completed_at`. Used `completed_at` for the `last_active` GREATEST calculation.

### `orders` table — global trade count
`LEFT JOIN orders o ON o.user_id=u.id` counts all orders by the student globally (buy + sell), not scoped to the class portfolio. Intentional for MVP.

### `NULLS LAST`
`p.total_return_pct` can be NULL for students whose class portfolio has no trades. `ORDER BY p.total_return_pct DESC NULLS LAST` puts these students at the bottom.

---

## QA Tasks / Test Coverage

### Unit / Integration Tests (API — `teacher.controller.test.ts`)
- [x] `GET /teacher/classes/:classId` → response includes `trades_placed` (integer) per student
- [x] `GET /teacher/classes/:classId` → response includes `last_active` (ISO date or null) per student
- [x] `GET /teacher/classes/:classId` → students ordered by `total_return_pct DESC NULLS LAST`
- [x] `GET /teacher/classes/:classId` with no enrolled students → `students: []`
- [x] `GET /teacher/classes/:classId` with student JWT (not class teacher) → 404
- [x] `GET /teacher/classes/:classId` wrong teacher → 404

### E2E Tests (Playwright — `apps/web/tests/e2e/teacher-roster.spec.ts`)
- [x] Teacher opens class detail → table shows columns: Rank, Student, Portfolio Return %, XP, Lessons, Trades Placed, Last Active
- [x] Student with no trades shows `0` for Trades Placed and `—` for Last Active
- [x] Class with no enrolled students → empty state shows join code prominently with copy button
- [x] Empty state copy button writes join code to clipboard and shows toast
- [x] Summary stats grid reflects correct student count after enrollment
- [x] Teacher views class owned by a different teacher → not accessible (404 at API + no content in UI)

### QA Agent Record
- **Agent:** Quinn 🧪 (embedded in `/bmad-dev-story` T3.4 run)
- **Tests added:**
  - `apps/api/src/controllers/teacher.controller.test.ts`: +6 tests (`getClassDetail` T3.4 suite) — 201 API tests total pass
  - `apps/web/tests/e2e/teacher-roster.spec.ts`: NEW — 6 E2E tests
- **Suite result:** 201 API tests pass, web tests pass (0 failures)

---

## Dev Agent Record

### Agent Model Used
Claude Sonnet 4.6 (claude-sonnet-4-6)

### Completion Notes
- **`updated_at` → `completed_at` correction (Task 1):** The story draft referenced `MAX(ulp.updated_at)` for lesson activity, but `user_lesson_progress` only has `completed_at`. Used `completed_at` for `GREATEST(MAX(o.created_at), MAX(ulp.completed_at))`.
- **Empty state `data-testid` (Task 3):** Added `data-testid="empty-state-join-code"` to the join code span in empty state for E2E targeting.
- **5th summary stat (Task 4):** `totalTrades` computed via `cls.students.reduce()` at render time; grid upgraded to `lg:grid-cols-5`.
- **`dayjs.fromNow()` (Task 2):** `relativeTime` plugin imported and extended at module level following the same pattern used in challenges page.

### File List
- `apps/api/src/controllers/teacher.controller.ts` — MODIFIED: `getClassDetail` extended with `trades_placed`, `last_active` (GREATEST of orders + lessons), `ORDER BY NULLS LAST`
- `apps/web/app/(teacher)/teacher/classes/[classId]/page.tsx` — MODIFIED: `trades_placed`/`last_active` columns, empty state, 5-stat grid, dayjs relativeTime
- `apps/api/src/controllers/teacher.controller.test.ts` — MODIFIED: T3.4 `getClassDetail` test suite (+6 tests)
- `apps/web/tests/e2e/teacher-roster.spec.ts` — CREATED: 6 E2E tests for T3.4

### Change Log
- 2026-04-29: T3.4 story created — class roster and progress dashboard
- 2026-04-29: T3.4 implemented (Dev + QA) — status → review
