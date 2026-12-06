# Implementation progress update --- 5 December 2026

**Latest reviewed commit:** `eb3e6051d55fef7237a9162741496589671918e5`\
**Commit:**
https://github.com/zamaani2/QuizApp_React/commit/eb3e6051d55fef7237a9162741496589671918e5\
**Overall estimated completion:** **65%**\
**Status:** In progress --- do not mark the modernization complete.

> This progress snapshot supersedes older baseline statements below
> where they conflict. It records the repository and CI state reviewed
> at the commit above. Re-check `main` and the latest CI runs before
> treating it as the current state.

## 1. Progress dashboard

  ------------------------------------------------------------------------
  Workstream                    Estimated completion Current assessment
  --------------------- ---------------------------- ---------------------
  Design system and                              85% Strong foundation;
  shared components                                  adoption still uneven

  Semantic theme tokens                          90% Academic/default plus
                                                     Green, Purple and Red
                                                     overrides are
                                                     present, including
                                                     dark variants

  DataTable and                                  90% Primitive sort values
  reusable table                                     and regression
  patterns                                           coverage have been
                                                     added

  CSS architecture and                           50% Global legacy import
  legacy migration                                   reduced, but role and
                                                     feature stylesheets
                                                     remain

  Teacher interface                              70% Dashboard uses shared
                                                     cards, badges, empty
                                                     states and skeletons;
                                                     legacy CSS remains

  Student interface                              55% Some shared UI
                                                     exists; the
                                                     exam-taking
                                                     experience remains
                                                     legacy-heavy

  Superadmin interface                           35% Dashboard remains
                                                     custom; shared
                                                     dashboard/table
                                                     adoption is
                                                     incomplete

  Responsive and                                 75% Browser-level
  accessibility                                      Playwright coverage
  verification                                       exists and passed;
                                                     some component
                                                     responsiveness tests
                                                     fail

  Testing and CI                                 60% Browser tests and
  stability                                          several checks pass,
                                                     but frontend and
                                                     backend test suites
                                                     are not fully green
  ------------------------------------------------------------------------

These are engineering estimates based on inspected implementation and CI
evidence, not automatically calculated project-management metrics.

## 2. Confirmed completed or substantially implemented work

### DataTable sorting correction --- substantially complete

-   `frontend/src/components/table/DataTable.tsx` now defines a
    primitive `SortValue` type.
-   Columns can provide `sortValue` independently from the JSX/display
    accessor.
-   Multiple consumers now provide primitive values for columns that
    need sorting.
-   Tests cover sorting with JSX and function accessors when a separate
    sort value is supplied.

**Remaining verification:** confirm every sortable JSX column has an
explicit primitive sort value and that all edge cases in the original
plan remain covered.

### Semantic theme tokens --- substantially complete

-   `frontend/src/styles/semantic-tokens.css` contains semantic root
    tokens and explicit Green, Purple and Red theme overrides.
-   Dark-mode variants are present.
-   `ThemeSelector.tsx` applies `data-app-theme` and theme classes.
-   `frontend/index.html` starts with the Academic theme selection.
-   `frontend/src/index.css` imports Tailwind and the token foundation,
    with Inter and reduced-motion handling.

**Remaining verification:** inspect all role screens for hard-coded
colors and confirm that legacy `core-*` styles and newer Tailwind/shadcn
components respond consistently to every accent and color mode.

### Tailwind/shadcn foundation --- implemented

The frontend entry stylesheet uses Tailwind and semantic token mappings.
The modernization is built on the existing React/Vite/TypeScript stack;
no framework restart is required.

### Browser-level responsive checks --- implemented, but not fully green overall

A Playwright workflow is present and passed for the reviewed commit.
This is stronger evidence than DOM-only responsive tests, although
failures remain in a separate teacher responsiveness component test
suite.

### Teacher dashboard --- partially migrated

`TeacherDashboard.tsx` now uses shared `StatCard`, `Card`, `Badge`,
`EmptyState`, and skeleton components. It still imports `teacher.css`,
so the migration is not complete.

## 3. Outstanding implementation work

### Priority 1 --- Fix failing tests and restore a trustworthy green baseline

The CI run reviewed for this snapshot reported:

  Check                             Result
  --------------------------------- --------------------------------
  Frontend lint                     Passed
  Frontend TypeScript check         Passed
  Frontend unit tests               387 passed, 2 failed
  Frontend build                    Skipped after the test failure
  Django system/deployment checks   Passed
  Django migrations check           Passed
  Django tests                      26 failures out of 463
  Playwright browser tests          Passed
  Docker image build                Passed

The frontend CI failures at 390px and 768px were a test synchronization
race, not a responsive UI/accessibility regression. The test waited for
the dashboard container, which renders before the async data request,
then synchronously queried for a heading whose teacher name is populated
after that request. It now waits for the data-backed heading.

The backend failures are separate and were not changed. CI reported 26
failures in 463 tests (3 skipped):

- 25 failures expect legacy write endpoints to return success or
  validation statuses, but those routes return HTTP 410
  (`LEGACY_ENDPOINT_GONE`) because the write endpoints were retired.
  This includes the bulk-password-reset test (expected 400, got 410).
- The remaining failure is an XLSX newline round-trip assertion:
  expected `"'\\r=2"`, got `"'\\n=2"`. The formula-safe apostrophe is
  present; the mismatch is in the CR/LF value asserted by the test.

**Rerun and classification record (2026-12-06)**

- Baseline/CI commit: `eb3e6051d55fef7237a9162741496589671918e5`.
  This was the latest `main` commit for both referenced workflow runs.
- Before the frontend test change, the local Windows parallel run had
  387/389 passing; its two failures were different (`App.test.tsx`),
  and that file passed when run alone.
- After the change, `TeacherAdminResponsiveness.test.tsx` passed 19/19.
  The full serial frontend run passed 389/389 across 51 files using
  `npm test -- --maxWorkers=1 --minWorkers=1 --reporter=dot`.
  Parallel local runs failed different tests that passed when isolated.
- `npm run lint` passed. `npm run build` passed, including `tsc -b`.
- The focused local bulk-password-reset test reproduced HTTP 410 versus
  expected 400. The full local Django rerun was stopped after more than
  17 minutes without a completed summary; the full CI failure list above
  is from the CI job logs.
- No backend behavior was changed. No commit was created; the working
  tree remains based on the CI commit above.

CI references:

- Frontend workflow: https://github.com/zamaani2/QuizApp_React/actions/runs/47262410435
- Playwright workflow: https://github.com/zamaani2/QuizApp_React/actions/runs/47262410423

### Priority 2 --- Modernize the Student exam interface safely

`frontend/src/features/student/StudentQuizTake.tsx` remains a large
legacy-heavy component (approximately 1,748 lines at the reviewed
snapshot) and still imports `student.css`. No clear shared `OptionCard`
integration was found.

Modernize the presentation in small, reviewable steps. Preserve all
existing: - Timer calculations and expiry behavior - Question rendering
and supported question types - Answer state and answer formats -
Question navigation and progress - Autosave, retry queue and save
status - Offline behavior and draft recovery - Scoring and submission
behavior

Do not rewrite the exam state/effects/handlers as part of a visual
refactor. Add regression tests around protected behavior before changing
markup or styles.

### Priority 3 --- Bring Superadmin into the shared design system

`SuperadminDashboard.tsx` still uses a custom dashboard implementation
and CSS. It does not yet consistently use shared `StatCard` or
`DataTable` patterns. `SchoolList.tsx` already uses `DataTable`, so
reuse established patterns rather than creating another table system.

### Priority 4 --- Continue CSS migration incrementally

`main.tsx` no longer globally imports `core-shell.css`, but
`StudentAppLayout.tsx` still imports `student.css` and `core-shell.css`.
Feature components also continue to import legacy stylesheets.

Do not delete legacy stylesheets wholesale. For each migration: 1.
Identify the selectors and components affected. 2. Move the required
styles into the agreed token/layer strategy. 3. Verify all affected role
screens at desktop and mobile widths. 4. Remove only selectors proven
unused. 5. Run tests and inspect browser screenshots before merging.

### Priority 5 --- Complete role-by-role consistency and accessibility review

Review Student, Teacher, Administrator and Super Administrator screens
for: - Consistent semantic colors and typography - Keyboard focus and
accessible names - Responsive navigation, tables, dialogs and forms -
Empty, loading, error and success states - Reduced-motion behavior -
Light/dark mode and all accent themes

Keep the Student experience focused and mobile-first; do not make it
resemble an admin dashboard.

## 4. Recommended next execution order

1.  **Re-baseline:** fetch latest `main`, record commit, rerun CI and
    compare with this snapshot.
2.  **Stabilize checks:** resolve/classify the two frontend failures and
    26 backend failures; get frontend build running and passing.
3.  **Student exam protection:** add/confirm regression coverage, then
    modernize exam presentation only.
4.  **Superadmin migration:** adopt shared dashboard cards, tables,
    spacing and semantic tokens.
5.  **CSS migration:** continue role-by-role; remove obsolete styles
    only when proven unused.
6.  **Final role audit:** inspect all four roles across key viewport
    sizes, themes, keyboard navigation and reduced motion.
7.  **Release gate:** require passing frontend lint, typecheck, tests
    and build; passing relevant Playwright checks; and documented
    disposition of backend failures.

## 5. Updated completion definition

Do not call the project 100% complete until all of the following are
true:

-   [ ] Student exam UI has been modernized without changing exam
    behavior.
-   [ ] Superadmin dashboard follows the shared design system.
-   [ ] Student, Teacher, Administrator and Super Administrator have
    consistent semantic styling.
-   [ ] Legacy CSS has been migrated or explicitly documented as
    intentionally retained.
-   [ ] All sortable JSX table columns use primitive sort values.
-   [ ] Responsive and accessibility checks pass at agreed viewport
    sizes.
-   [ ] Frontend lint, typecheck, unit tests and production build pass.
-   [ ] Playwright browser tests pass.
-   [ ] Backend test failures are resolved or explicitly classified as
    pre-existing/unrelated, with evidence.
-   [ ] No protected API, backend, authentication, authorization,
    routing or exam behavior was changed.

**Current recommendation:** continue from the existing implementation.
The project is approximately **65% complete**; the highest-value next
steps are CI stabilization, safe Student exam UI modernization, and
Superadmin dashboard adoption. Do not restart the frontend or replace
the current stack.

------------------------------------------------------------------------

# QuizApp React --- Modern UI Implementation Correction Plan

**Repository:** `zamaani2/QuizApp_React`\
**Branch reviewed:** `main`\
**Reviewed commit:** `21376cb1581e9c644c5d513ee7a07a9d5e9be0c2`\
**Purpose:** Complete and correct the existing modernization. This is
not a redesign-from-scratch plan.

## 1. Objective and boundaries

The repository already has a useful foundation: React/Vite/TypeScript,
Tailwind CSS v4, semantic tokens, shared UI components, role layouts,
and component tests. The remaining work is to make the design system
authoritative, complete adoption across roles, and verify actual browser
behavior.

### In scope

-   CSS architecture and token consistency
-   Shared component quality and adoption
-   Student, Teacher, Administrator, and Super Administrator visual
    consistency
-   Responsive behavior, accessibility, and visual verification
-   UI-related tests, typecheck, lint, and production build

### Do not change

-   Backend/API, database schema, Django models/views/serializers
-   Authentication, authorization, role rules, security, or route guards
-   Routes, API contracts, or data formats
-   Quiz/exam rules, scoring, grading, answer persistence, autosave,
    offline queue, timer calculations, or submission behavior

If a visual task appears to require changing any protected behavior,
stop and report the dependency rather than changing it.

## 2. Baseline inspection

The following paths were inspected on the reviewed commit. Re-check
current `main` before editing.

  ------------------------------------------------------------------------------------------------------------------------
  Area                   Path                                                         Finding
  ---------------------- ------------------------------------------------------------ ------------------------------------
  Frontend               `frontend/package.json`                                      React 18, Vite 6, TypeScript,
  scripts/dependencies                                                                Tailwind v4, Vitest, Testing
                                                                                      Library, shadcn CLI, Radix, Framer
                                                                                      Motion and Lucide are present

  Vite config            `frontend/vite.config.ts`                                    Tailwind Vite plugin and
                                                                                      Vitest/jsdom configuration

  App entry              `frontend/src/main.tsx`                                      Imports `index.css` and globally
                                                                                      imports
                                                                                      `components/layout/core-shell.css`

  Global CSS             `frontend/src/index.css`                                     Tailwind and token styles are
                                                                                      imported

  Base tokens            `frontend/src/styles/tokens.css`                             Brand/foundation tokens

  Semantic tokens        `frontend/src/styles/semantic-tokens.css`                    Semantic light/dark values

  Theme selector         `frontend/src/components/layout/ThemeSelector.tsx`           Academic, Green, Purple, Red
                                                                                      accents; Light, Dark, System modes

  Shared table           `frontend/src/components/table/DataTable.tsx`                Display accessor is also used for
                                                                                      sorting

  Table tests            `frontend/src/components/table/DataTable.test.tsx`           Existing tests do not adequately
                                                                                      cover JSX-cell sorting

  Student exam           `frontend/src/features/student/StudentQuizTake.tsx`          Large legacy-styled exam screen;
                                                                                      imports `student.css`; uses
                                                                                      `TimerPill`

  Teacher dashboard      `frontend/src/features/teacher/TeacherDashboard.tsx`         Significant legacy styling remains

  Superadmin dashboard   `frontend/src/features/superadmin/SuperadminDashboard.tsx`   Custom metrics/table styling remains

  Responsive tests       `frontend/src/components/layout/ShellResponsive.test.tsx`    Structural assertions, not real
                                                                                      browser layout verification
  ------------------------------------------------------------------------------------------------------------------------

**Verification limitation:** source was inspected through GitHub. A
local build, test run, typecheck, lint, or browser visual review was not
performed. Do not claim those checks pass until they are actually run.

## 3. Confirmed issues and required outcomes

### A. CSS cascade and duplicate styling systems --- high priority

`main.tsx` imports Tailwind-based global CSS and then globally imports
the large legacy `core-shell.css`. Normal unlayered CSS declarations can
outrank normal declarations inside Tailwind's named layers. As a result,
adding Tailwind utility classes does not guarantee they will win against
legacy selectors.

**Outcome:** document a predictable layer/import strategy and migrate
incrementally. Never delete `core-shell.css`, `student.css`,
`teacher.css`, or portal stylesheets wholesale.

### B. Accent themes do not fully update semantic tokens --- high priority

`ThemeSelector.tsx` applies theme classes and `data-app-theme`; the
semantic token stylesheet defines default and dark values but does not
provide a complete semantic override contract for all four accents.
Legacy `core-*` elements and newer Tailwind/shadcn elements can
therefore display different accents.

**Outcome:** Academic, Green, Purple, and Red must all update the same
semantic token set. Accent selection must remain independent of
light/dark/system mode.

### C. DataTable sorting compares presentation output --- high priority

`DataTable.tsx` uses `accessor` both to render cells and to obtain sort
values. Some accessors return JSX (links, badges, formatted cells).
Comparing React elements is not meaningful and can cause incorrect
sorting.

**Outcome:** separate the displayed cell from the primitive sort value;
preserve existing consumer compatibility.

### D. Student exam UI remains legacy-heavy --- high priority

`StudentQuizTake.tsx` is a large exam workflow component. It already
contains timer, answer, save-status, offline, progress, and submission
behavior.

**Outcome:** modernize the presentation only. Do not rewrite its
state/effects/handlers, timer, answer formats, autosave, retry, draft
recovery, or submission logic.

### E. Role adoption is uneven

Some Student and Administrator pages use shared components; Teacher
pages and Superadmin dashboard still rely substantially on custom/legacy
styling.

**Outcome:** use the same visual language and shared primitives across
all four roles. Keep the current role-aware shell unless a concrete
visual requirement proves it insufficient.

### F. Responsive tests do not prove browser layout

`ShellResponsive.test.tsx` verifies DOM structure and classes but does
not prove actual CSS layout at viewport widths.

**Outcome:** retain component tests and add browser-level viewport
checks and screenshot review.

## 4. Target design contract

-   Brand: deep navy and sky-blue accent, with calm neutral/blue
    surfaces.
-   Typography: Inter with consistent heading/body hierarchy.
-   Surfaces: restrained borders, radii, and shadows; avoid excessive
    nested cards.
-   Icons: Lucide with consistent sizing and stroke weight.
-   Colors: semantic primary, secondary, accent, muted, border, focus,
    success, warning, danger, and info tokens.
-   Motion: restrained; respect `prefers-reduced-motion`.
-   Default: light mode; dark mode must be intentionally designed and
    readable.
-   Student: simple, focused, mobile-first; avoid admin-like density.
-   Teacher: task-focused classes, quizzes, grading, and progress.
-   Admin: dense management screens remain scannable with clear
    filters/tables/forms.
-   Superadmin: group platform metrics by meaning and visual importance.

Prefer semantic utilities such as `bg-background`, `text-foreground`,
`bg-card`, `text-muted-foreground`, `border-border`, and `ring-ring`
over hard-coded colors.

## 5. Phased implementation

Complete one phase at a time. Commit separately after its acceptance
criteria pass.

### Phase 0 --- Baseline and behavior protection

**Tasks** 1. Confirm branch and latest commit. 2. Inspect current
scripts, dependencies, CSS imports, tokens, components, and tests. 3.
From `frontend/`, run `npm run typecheck`, `npm run lint`, `npm test`,
and `npm run build` if scripts exist. 4. Record exact results and
distinguish existing failures from new ones. 5. Identify tests for
DataTable, StudentQuizTake, save queue, layouts, and themes.

**Copilot prompt**

> Perform a read-only baseline audit of the current `frontend/`
> application. Inspect package scripts, Vite config, CSS entry points,
> tokens, shared components, and tests. Run the existing typecheck,
> lint, test, and build commands if possible. Record exact command
> output and distinguish pre-existing failures from missing tooling. Do
> not edit files, add dependencies, or modify backend/business logic.
> Report branch/commit, relevant UI entry points, and the safest phase
> order.

**Acceptance:** baseline report exists; no code changed; unavailable
checks are marked unverified.

### Phase 1 --- Correct DataTable sorting

**Files** - `frontend/src/components/table/DataTable.tsx` -
`frontend/src/components/table/DataTable.test.tsx` - Existing DataTable
consumers under `frontend/src/features/`

**Required API direction**

Add an optional primitive sort callback while keeping the current
display accessor:

``` ts
type SortValue = string | number | boolean | Date | null | undefined;

interface Column<T> {
  id: string;
  header: string;
  accessor?: keyof T | ((row: T) => React.ReactNode);
  sortValue?: (row: T) => SortValue;
  sortable?: boolean;
}
```

Retain other existing properties and compatibility. Render with
`accessor`; sort with `sortValue` when supplied. For property-key
accessors, preserve safe primitive sorting. If a JSX accessor has no
`sortValue`, make it non-sortable or require an explicit sort value;
document the chosen rule. Never compare ReactNode values. Handle nulls,
numbers, strings, equal values, and stable ordering consistently.
Preserve filtering, pagination, `hidePagination`, and external
pagination consumers.

**Tests** - String ascending/descending - Numeric sorting (`2` before
`10`) - Null/undefined - Stable equal-value ordering - JSX badge/link
with primitive `sortValue` - JSX accessor without `sortValue` - Existing
filtering and pagination behavior

**Copilot prompt**

> Fix DataTable sorting without changing existing workflows. Inspect
> every current column definition and all consumers first. Separate cell
> rendering from sorting by adding optional primitive `sortValue` to the
> column type. Continue rendering with the existing accessor. Never
> compare ReactNode/JSX. Preserve property-key sorting, filtering,
> pagination, hidePagination, callbacks, and consumer compatibility. Add
> tests for strings, numbers, nulls, stable sorting, and JSX-rendered
> cells. Update only consumers whose JSX columns are intended to be
> sortable. Run focused tests and typecheck. Do not touch APIs or
> backend files.

**Acceptance:** no JSX comparisons; sortable JSX columns have explicit
sort values; consumers render and paginate as before.

### Phase 2 --- Unify semantic theme tokens

**Files** - `frontend/src/styles/tokens.css` -
`frontend/src/styles/semantic-tokens.css` -
`frontend/src/components/layout/ThemeSelector.tsx` -
`frontend/src/index.css` - Related theme styles/tests

**Tasks** 1. Add complete semantic overrides for Academic, Green,
Purple, and Red. 2. Ensure both new Tailwind/shadcn components and
legacy-compatible `core-*` components use the same semantic values where
feasible. 3. Keep accent and mode independent. 4. Preserve existing
persistence keys and selection behavior. 5. Ensure System mode responds
to `prefers-color-scheme` changes and cleans up listeners. 6. Check
primary, secondary, accent, focus, sidebar, chart, and status contrast.
7. Do not recolor semantic success/warning/danger/info states as part of
accent selection.

**Copilot prompt**

> Unify accent theming around the semantic CSS variables in
> `semantic-tokens.css`. Inspect ThemeSelector, tokens, semantic tokens,
> index.css, and all related theme selectors. Implement complete
> Academic, Green, Purple, and Red semantic overrides for values the UI
> uses. Keep accent separate from light/dark/system mode, preserve
> localStorage keys and current behavior, and make legacy and new
> components resolve to the same accent where possible. Test
> stored-theme initialization, accent switching, mode switching, and
> system preference changes. Do not add a theme library or change
> business logic. Report remaining hard-coded legacy colors.

**Acceptance:** all four accents work in light/dark; status colors
retain meaning; preference persists; tests cover key transitions.

### Phase 3 --- Stabilize CSS layering and migrate legacy CSS

**Files** - `frontend/src/main.tsx` - `frontend/src/index.css` -
`frontend/src/components/layout/core-shell.css` -
`frontend/src/features/student/student.css` -
`frontend/src/features/teacher/teacher.css` -
`frontend/src/components/layout/portal-shell.css` -
`frontend/src/styles/`

**Tasks** 1. Inventory all stylesheet imports and selector consumers. 2.
Compare duplicate `:root` and legacy token declarations. 3. Document the
layer strategy: migrate appropriate legacy styles into explicit layers
or isolate them deliberately. 4. Scope feature styles to feature roots
where practical. 5. Migrate one component/screen family at a time. 6.
Search all consumers before removing a selector. 7. Avoid `!important`
as a general fix. 8. Preserve legacy screens during transition.

**Suggested order:** shared primitives; shared shells/navigation;
Teacher; Superadmin; Student non-exam pages; Student exam page.

**Copilot prompt**

> Audit the actual CSS import graph and selector usage for index.css,
> core-shell.css, portal-shell.css, student.css, teacher.css,
> tokens.css, and semantic-tokens.css. Identify concrete layer/cascade
> conflicts and duplicate token declarations. Document the smallest safe
> strategy, then migrate only shared primitive styles in this phase. Do
> not delete whole stylesheets, rename classes used by unmigrated
> screens, add blanket !important, or change layout/business behavior.
> Search all consumers before removing selectors. Report
> retained/removed selectors and reasons.

**Acceptance:** predictable documented CSS strategy; shared components
no longer depend on accidental cascade ordering; legacy screens remain
functional.

### Phase 4 --- Standardize shared components

**Folders** - `frontend/src/components/common/` -
`frontend/src/components/ui/` - `frontend/src/components/table/` -
`frontend/src/lib/`

Review Button, Card, Badge, Avatar, EmptyState, Modal, Progress,
Skeleton, StatCard, TimerPill, and DataTable.

**Tasks** - Inventory before adding components; avoid duplicate
primitives. - Standardize variants/sizes and focus-visible, disabled,
loading, hover, active states. - Ensure buttons use safe native type
behavior. - Give icon-only controls accessible names. - Check modal
title/description, focus handling, Escape behavior, and focus return. -
Standardize empty/loading/error/success state spacing and hierarchy. -
Use shadcn conventions where useful; do not assume the CLI package means
a complete shadcn component library exists.

**Copilot prompt**

> Audit current shared primitives before changing them. Identify
> duplicates and missing states. Improve existing components in place,
> preserving public props and consumers. Standardize variants, sizes,
> focus-visible, disabled, loading, and accessible names. Do not create
> a second Button/Card/Badge system or alter workflows. Add focused
> tests. Report any proposed breaking API change before implementing it.

**Acceptance:** one clear shared primitive per purpose; accessible
interaction states; existing consumers compile and render.

### Phase 5 --- Modernize Teacher UI

**Files:** `frontend/src/features/teacher/TeacherDashboard.tsx`,
`teacher.css`, and related Teacher pages.

Use shared Card, StatCard, Badge, Skeleton, EmptyState, and Button where
appropriate. Improve heading/action hierarchy, spacing,
loading/empty/error states, responsive stacking, and mobile table
treatment. Preserve every route, API call, field, handler, and workflow.
Do not invent metrics or data.

**Copilot prompt**

> Modernize Teacher portal presentation using existing tokens and shared
> components. Start with TeacherDashboard.tsx and teacher.css, then
> inspect adjacent Teacher pages. Replace legacy styling only where a
> shared primitive genuinely fits. Improve hierarchy, responsive
> spacing, loading/empty/error states, and table treatment. Preserve all
> routes, API calls, fields, handlers, and workflows exactly. Add tests
> for changed UI states. Do not modify backend logic or fabricate data.

**Acceptance:** Teacher pages align with shared design; actions/data
unchanged; no unintended mobile overflow.

### Phase 6 --- Modernize Superadmin dashboard

**Files:** `frontend/src/features/superadmin/SuperadminDashboard.tsx`,
`SuperadminDashboard.css`, shared
StatCard/Card/Badge/DataTable/Skeleton.

Use shared StatCard for appropriate metrics. Group metrics by meaning
and importance. Replace the hand-built recent-schools table with
DataTable only if links, labels, formatting, and behavior are preserved.
Improve loading/empty/error and mobile presentation. Keep the role-aware
AdminAppLayout unless a separate shell is demonstrably necessary.

**Copilot prompt**

> Modernize SuperadminDashboard.tsx and its stylesheet using existing
> shared components. Replace repeated metric markup where appropriate
> and evaluate DataTable for the recent-schools table without losing
> links, formatting, or behavior. Group metrics by meaning. Preserve API
> calls, fields, routes, and actions. Keep the current role-aware
> AdminAppLayout unless it prevents the required visual result. Add
> tests for metrics and loading/empty/error states.

**Acceptance:** Superadmin uses the shared design language; platform
metrics and links are unchanged; mobile and desktop are scannable.

### Phase 7 --- Modernize Student UI

#### 7A. Non-exam screens

Modernize dashboard, quiz lists, attempts, results, and related Student
screens with shared components. Keep the experience simple and
mobile-first; avoid admin-like density. Preserve routes, API calls,
data, and actions. Do not edit the exam screen in this subphase.

**Copilot prompt**

> Modernize Student non-exam screens with a simple, mobile-first
> experience. Inspect pages and shared components first. Use semantic
> tokens, Card, Badge, StatCard, Skeleton, EmptyState, and Button where
> suitable. Avoid nested cards and admin-style density. Preserve routes,
> APIs, data, and actions. Do not edit StudentQuizTake in this task. Add
> tests for loading, empty, error, and responsive states.

#### 7B. Protected exam screen

**File:** `frontend/src/features/student/StudentQuizTake.tsx`\
**Styles:** `frontend/src/features/student/student.css`

This is a visual-only change. Before editing, map component state,
effects, handlers, API calls, timer behavior, question types, save
queue, draft recovery, offline behavior, and submission flow.

**Never change:** timer source/interval/countdown/expiry; section
timing; question order/navigation; answer formats; question-type
semantics; autosave queue/retries/offline persistence; local draft
keys/recovery; auth retry; submission API/state; scoring or
answered/unanswered calculations.

Allowed changes: layout, typography, spacing, semantic colors, borders,
focus styles, responsive CSS, and visual primitives when the existing
handlers and native controls remain intact.

**Required regression coverage:** timed/untimed exams; section timing;
all question types; answer selection; navigation; progress and choose-N;
pending/saving/saved/error states; offline/reconnect/retry; draft
restoration; submission confirmation and success; keyboard/focus.

**Copilot prompt**

> This is a visual-only modernization of StudentQuizTake.tsx and
> student.css. First map all state, effects, handlers, API calls, timer
> logic, question rendering, save queue, draft recovery, offline
> behavior, and submission flow. Do not rewrite, simplify, rename, or
> remove any of that logic. Do not change API contracts or answer data.
> Make the smallest presentation-only changes to layout, spacing,
> typography, surfaces, focus states, and shared visual components.
> Preserve test IDs. Add/maintain regression tests for timer, sections,
> question types, persistence, offline/retry, drafts, navigation, and
> submission. If a visual change requires behavior changes, stop and
> explain.

**Acceptance:** exam behavior unchanged and regression-tested;
timer/save/offline status remains prominent; touch controls remain
usable.

### Phase 8 --- Browser responsive and accessibility verification

First check whether Playwright or another browser automation tool
already exists. Add the smallest practical browser test setup only if
needed.

Test widths:

     Width Target
  -------- -------------------------------
     360px Narrow phone
     390px Common phone
     768px Tablet portrait
    1024px Small laptop/tablet landscape
    1440px Desktop

Check all role shells and representative pages for: - Page-level
horizontal overflow - Sidebar/topbar/content overlap - Mobile bottom
navigation and safe-area insets - Intentional table treatment on small
screens - Dialog sizing and keyboard usability - Touch target sizing -
Visible/logical focus - Light/dark and accent contrast - Reduced-motion
preference - Student exam layout separately

Use existing axe-core where practical to check accessible names, heading
order, landmarks, form labels/errors, dialog semantics, contrast, focus,
and status messaging.

**Copilot prompt**

> Inspect the current test setup and add browser-level responsive checks
> using existing tooling where possible. Keep Vitest/Testing Library.
> Verify Student, Teacher, Admin, and Superadmin shells plus
> representative screens at 360, 390, 768, 1024, and 1440 pixels. Check
> overflow, navigation, safe areas, tables, dialogs, keyboard focus, and
> reduced motion. Use existing axe-core where practical. Do not describe
> jsdom/class assertions as proof of responsive layout. Preserve all
> business logic.

**Acceptance:** browser evidence at specified widths; no unintended page
overflow; accessibility findings fixed or documented.

### Phase 9 --- Final visual audit and cleanup

Review representative pages for all four roles in light/dark and all
accents. Search for hard-coded colors, duplicate tokens, obsolete
selectors, inconsistent spacing, and duplicate primitives. Remove only
code proven unused by repository-wide search. Check console warnings,
missing keys, broken icons, and layout shifts. Update inaccurate UI
documentation.

**Copilot prompt**

> Perform a final UI consistency audit across Student, Teacher,
> Administrator, and Super Administrator, light/dark modes, and all
> accent themes. Search for hard-coded colors, duplicate tokens,
> obsolete CSS selectors, inconsistent spacing, and duplicate
> primitives. Remove only code proven unused through repository-wide
> search. Do not perform unrelated refactoring. Report remaining
> exceptions with paths and reasons. Run typecheck, lint, tests, and
> production build and provide exact command results.

## 6. Rules to include in every Copilot task

> Before editing, inspect the current files and search all consumers. Do
> not assume paths, APIs, props, or dependencies. Make the smallest
> change that solves the UI issue. Preserve routes, APIs, state
> transitions, handlers, business rules, and data contracts. Do not
> touch backend files. Do not delete legacy CSS until all consumers are
> verified. Add tests for changed behavior/presentation states. Run
> focused tests and typecheck after each phase. At completion, list
> files changed, behavior preserved, commands run, exact results, and
> remaining risks. Stop before any change that could alter business
> logic or a public component API.

## 7. Suggested commit sequence

1.  `test(ui): record modernization baseline`
2.  `fix(ui): separate datatable sort values from rendered cells`
3.  `fix(ui): unify semantic accent theme tokens`
4.  `refactor(ui): establish predictable css layering`
5.  `refactor(ui): standardize shared component states`
6.  `refactor(ui): modernize teacher portal presentation`
7.  `refactor(ui): modernize superadmin dashboard`
8.  `refactor(ui): modernize student portal presentation`
9.  `test(ui): add responsive browser and accessibility coverage`
10. `chore(ui): complete visual consistency audit`

Commit each phase only after its acceptance criteria pass.

## 8. Final completion checklist

-   [ ] Baseline status recorded.
-   [ ] DataTable sorts primitive values correctly; JSX cells never
    enter comparator.
-   [ ] All four accents update semantic tokens in light and dark modes.
-   [ ] CSS layer/import strategy is documented and predictable.
-   [ ] Legacy CSS migrated incrementally, not deleted wholesale.
-   [ ] Shared components have consistent and accessible states.
-   [ ] Teacher UI uses the shared design system.
-   [ ] Superadmin dashboard uses the shared design system.
-   [ ] Student non-exam UI is simple and mobile-first.
-   [ ] Student exam visuals modernized without behavior changes.
-   [ ] Browser checks cover 360, 390, 768, 1024, and 1440 widths.
-   [ ] Accessibility checks performed and findings documented.
-   [ ] `npm run typecheck` passes.
-   [ ] `npm run lint` passes.
-   [ ] `npm test` passes.
-   [ ] `npm run build` passes.
-   [ ] All four roles reviewed in light/dark and all accent themes.
-   [ ] Remaining exceptions documented.

## 9. Recommended order

1.  Baseline
2.  DataTable sorting
3.  Semantic theme tokens
4.  CSS layering
5.  Shared components
6.  Teacher
7.  Superadmin
8.  Student non-exam screens
9.  Protected Student exam screen
10. Browser/accessibility verification
11. Final cleanup

**Recommendation:** continue from the current implementation rather than
restarting. The priority is to make the new design foundation
authoritative, resolve the confirmed defects, complete uneven role
adoption, and verify the result in a real browser.
