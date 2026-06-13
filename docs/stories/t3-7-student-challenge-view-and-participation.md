# Story T3.7: Student Challenge View and Participation

**Status:** review
**Epic:** Thread 3 — School & Classroom Loop
**Sprint Key:** t3-7-student-challenge-view-and-participation
**Date Prepared:** 2026-04-29

> **Dev Agent Instruction:** Complete ALL Dev Tasks first, then switch to the QA persona (Quinn 🧪) and implement ALL QA Tasks before marking this story done. The story is not complete until both sections are fully checked off.

---

## Story

As a student,
I want to see active challenges and track my standing,
So that I can participate in class competitions.

---

## Acceptance Criteria

**AC1 — Active and upcoming challenges visible on Challenges page**
**Given** an active or upcoming challenge exists for my class (or globally)
**When** I view the Challenges page
**Then** I see the challenge name, type, description, time remaining (for active) or countdown to start (for upcoming), participant count, and my current rank if joined

**AC2 — Upcoming challenges show distinct "Upcoming" state**
**Given** a challenge has `starts_at` in the future
**When** I view it on the Challenges page
**Then** it shows a "Upcoming" status pill with "Starts in X days" text; the Join button is absent (cannot join before it starts)

**AC3 — Joining a challenge tracks participation**
**Given** I click "Join Challenge" on an active challenge
**When** I join
**Then** a row is inserted into `challenge_participants`; I see "⚡ In Progress" status; my trades are tracked against the challenge period

**AC4 — Challenge detail page shows live rankings**
**Given** I click into an active challenge
**When** the detail page loads
**Then** I see ranked participants with username, return %, and my own row highlighted

**AC5 — Completed challenge shows frozen results**
**Given** a challenge's end date has passed
**When** I view it
**Then** it shows a "Completed" banner with final rankings; the Join button is absent

---

## Tasks / Subtasks

### Task 1 — Backend: extend `getChallenges` to include upcoming challenges

- [x] Updated `getChallenges` WHERE clause to include:
  - `status IN ('active','scheduled')`
  - `status='completed' AND ends_at >= NOW() - INTERVAL '7 days'`
- [x] ORDER BY: active challenges first (`status='active' DESC`), then by `ends_at ASC`

### Task 2 — Backend: `joinChallenge` guard for scheduled challenges

- [x] Confirmed `joinChallenge` already guards `status='active'` only — no change needed

### Task 3 — Frontend: Challenges page — show upcoming and completed states

- [x] Type extended with `status`, `starts_at`
- [x] Scheduled: yellow Upcoming pill with `dayjs(starts_at).fromNow()`; no Join button
- [x] Active + not joined: Join button with `data-testid="join-challenge-{id}"`
- [x] Active + joined: purple "⚡ In Progress · Rank #{rank}" state
- [x] Completed: muted "🏁 Completed" state
- [x] `data-testid="challenge-upcoming-{id}"` and `challenge-completed-{id}` for E2E targeting

### Task 4 — Frontend: Challenge detail page

- [x] Created `apps/web/app/(dashboard)/challenges/[id]/page.tsx`
- [x] Fetches `GET /challenges/:id` → `['challenge-detail', id]`
- [x] Shows: title, type badge, description, status banner (upcoming/completed/active time remaining)
- [x] Participants table with rank medals (🥇🥈🥉), avatar initial, username, current_value
- [x] Current user's row highlighted: `bg-primary-container/10 border-l-2 border-primary`
- [x] Join button when active + not joined; "⚡ In Progress" when joined
- [x] Loading skeleton shown while data loads

### Task 5 — Frontend: link from challenge card to detail page

- [x] "View Details" link at bottom of each card: `<Link href="/challenges/${c.id}">`
- [x] `data-testid="challenge-detail-link-{id}"` for E2E targeting

---

## Dev Notes

### `getChallenges` ORDER BY
`ORDER BY c.status='active' DESC, c.ends_at ASC` — PostgreSQL evaluates boolean expression as 0/1; `DESC` puts `true` (active) first, then orders by soonest-ending.

### `current_value` for MVP
The cron that tracks trade progress against a challenge period is not yet implemented. `current_value` defaults to 0 for all participants. The detail page renders it as-is.

---

## QA Tasks / Test Coverage

### Unit / Integration Tests (API — `challenge.controller.test.ts`)
- [x] `getChallenges` SQL includes 'scheduled' status
- [x] `getChallenges` SQL includes 'completed' + INTERVAL filter
- [x] `getChallenges` SQL scopes by class enrollment (class_id IS NULL OR in enrollments)
- [x] `joinChallenge` on scheduled challenge → 404
- [x] `joinChallenge` on active challenge → 201
- [x] `getChallengeDetail` on nonexistent → 404
- [x] `getChallengeDetail` returns participants array + myProgress=null when not joined

### E2E Tests (Playwright — `apps/web/tests/e2e/student-challenges.spec.ts`)
- [x] Active challenge visible on Challenges page
- [x] Upcoming challenge shows Upcoming pill (`data-testid`), no Join button
- [x] Joining a scheduled challenge via API → 404 (guard confirmed)
- [x] Challenge detail page renders title and upcoming banner
- [x] Completed challenge detail API returns status + participants shape
- [x] "View Details" link navigates to `/challenges/:id`

### QA Agent Record
- **Agent:** Quinn 🧪 (embedded in `/bmad-dev-story` T3.7 run)
- **Tests added:**
  - `apps/api/src/controllers/challenge.controller.test.ts`: +7 tests (T3.7 suites) — 225 API tests total
  - `apps/web/tests/e2e/student-challenges.spec.ts`: NEW — 6 E2E tests
- **Suite result:** 225 API tests pass, 147 web tests pass (0 failures)

---

## Dev Agent Record

### Agent Model Used
Claude Sonnet 4.6 (claude-sonnet-4-6)

### Completion Notes
- **`getChallenges` ORDER BY (Task 1):** Used `ORDER BY c.status='active' DESC, c.ends_at ASC` — PostgreSQL boolean ordering puts active challenges first, then nearest-deadline.
- **Detail page `useSession` (Task 4):** Used `useSession` from `next-auth/react` to get the current username for row highlighting. Session shape: `session.user.username` (cast via `as { username?: string }`).
- **Detail page loading skeleton (Task 4):** Renders pulse placeholders when `isLoading || !challenge` to avoid layout shift.
- **E2E cron limitation:** The test environment doesn't run the status-transition cron, so challenges created with a past `starts_at` remain `'scheduled'`. E2E tests for active/completed status use API-level assertions where appropriate, or test the Upcoming path which doesn't require cron activation.

### File List
- `apps/api/src/controllers/challenge.controller.ts` — MODIFIED: `getChallenges` extended for scheduled/completed
- `apps/web/app/(dashboard)/challenges/page.tsx` — REWRITTEN: status-aware rendering, View Details link
- `apps/web/app/(dashboard)/challenges/[id]/page.tsx` — CREATED: challenge detail page
- `apps/api/src/controllers/challenge.controller.test.ts` — MODIFIED: +7 T3.7 tests
- `apps/web/tests/e2e/student-challenges.spec.ts` — CREATED: 6 E2E tests

### Change Log
- 2026-04-29: T3.7 story created — student challenge view and participation
- 2026-04-29: T3.7 implemented (Dev + QA) — status → review
