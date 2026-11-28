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

  -------------------------------------------------------------------------------------------------------------------------
  Area                    Path                                                         Finding
  ----------------------- ------------------------------------------------------------ ------------------------------------
  Frontend                `frontend/package.json`                                      React 18, Vite 6, TypeScript,
  scripts/dependencies                                                                 Tailwind v4, Vitest, Testing
                                                                                       Library, shadcn CLI, Radix, Framer
                                                                                       Motion and Lucide are present

  Vite config             `frontend/vite.config.ts`                                    Tailwind Vite plugin and
                                                                                       Vitest/jsdom configuration

  App entry               `frontend/src/main.tsx`                                      Imports `index.css` and globally
                                                                                       imports
                                                                                       `components/layout/core-shell.css`

  Global CSS              `frontend/src/index.css`                                     Tailwind and token styles are
                                                                                       imported

  Base tokens             `frontend/src/styles/tokens.css`                             Brand/foundation tokens

  Semantic tokens         `frontend/src/styles/semantic-tokens.css`                    Semantic light/dark values

  Theme selector          `frontend/src/components/layout/ThemeSelector.tsx`           Academic, Green, Purple, Red
                                                                                       accents; Light, Dark, System modes

  Shared table            `frontend/src/components/table/DataTable.tsx`                Display accessor is also used for
                                                                                       sorting

  Table tests             `frontend/src/components/table/DataTable.test.tsx`           Existing tests do not adequately
                                                                                       cover JSX-cell sorting

  Student exam            `frontend/src/features/student/StudentQuizTake.tsx`          Large legacy-styled exam screen;
                                                                                       imports `student.css`; uses
                                                                                       `TimerPill`

  Teacher dashboard       `frontend/src/features/teacher/TeacherDashboard.tsx`         Significant legacy styling remains

  Superadmin dashboard    `frontend/src/features/superadmin/SuperadminDashboard.tsx`   Custom metrics/table styling remains

  Responsive tests        `frontend/src/components/layout/ShellResponsive.test.tsx`    Structural assertions, not real
                                                                                       browser layout verification
  -------------------------------------------------------------------------------------------------------------------------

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
