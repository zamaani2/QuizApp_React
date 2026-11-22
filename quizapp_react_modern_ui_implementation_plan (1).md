# QuizApp React --- Modern UI Implementation Plan

**Repository:** `zamaani2/QuizApp_React`\
**Branch:** `main`\
**Frontend:** React 18 + TypeScript + Vite\
**Current styling:** Custom CSS / design tokens\
**Target styling:** Tailwind CSS v4 + shadcn/ui-style components\
**Visual direction:** Google Classroom + Linear + Duolingo\
**Scope:** UI engineering and visual implementation only.

------------------------------------------------------------------------

## 1. Purpose

This plan guides GitHub Copilot through a controlled, incremental
modernization of the QuizApp frontend.

The goal is to establish one consistent, modern visual system for:

1.  Student
2.  Teacher
3.  Administrator
4.  Super Administrator

The work must preserve the existing application architecture, routes,
API integrations, authentication behavior, assessment behavior, data
contracts and state management.

### Strict scope boundaries

Copilot must work on:

-   Visual design and styling
-   React presentation components
-   Tailwind CSS integration
-   Shared UI primitives
-   Responsive layouts
-   Typography, colors, spacing, borders and shadows
-   Light and dark visual themes
-   Loading skeletons and empty-state presentation
-   Charts and visual data presentation
-   Subtle, accessible UI animations

Copilot must NOT:

-   Review or redesign UX flows
-   Change backend code or API contracts
-   Change authentication or authorization behavior
-   Change RBAC, permissions or security rules
-   Change business logic or assessment calculations
-   Change database schemas
-   Change routes or route names
-   Change exam timing, autosave, answer persistence or submission
    behavior
-   Replace existing state management without a demonstrated UI
    requirement
-   remove working features to simplify a visual redesign

If a visual change appears to require changing any excluded area, stop
and report the dependency instead of implementing it.

------------------------------------------------------------------------

## 2. Repository facts and starting assumptions

The repository was previously inspected and the frontend was identified
as:

-   React 18.3.1
-   TypeScript 5.6.3
-   Vite 6.0.3
-   React Router 7.18.5
-   `lucide-react` already installed
-   Tailwind CSS not present in the inspected package manifest
-   Existing custom CSS, design tokens and role-specific styles
-   Existing shared UI components and role-specific application layouts

Important existing files identified during the UI audit:

``` text
frontend/
├── src/
│   ├── auth-core/
│   │   ├── AuthCoreApp.tsx
│   │   └── auth-core.css
│   ├── components/
│   │   ├── common/
│   │   │   ├── Button.tsx
│   │   │   └── Modal.tsx
│   │   ├── layout/
│   │   │   ├── core-shell.css
│   │   │   ├── StudentAppLayout.tsx
│   │   │   ├── TeacherAppLayout.tsx
│   │   │   └── AdminAppLayout.tsx
│   │   └── table/
│   │       └── DataTable.tsx
│   ├── features/
│   │   ├── student/
│   │   │   ├── StudentDashboard.tsx
│   │   │   ├── StudentQuizList.tsx
│   │   │   └── StudentQuizTake.tsx
│   │   ├── teacher/
│   │   │   ├── TeacherDashboard.tsx
│   │   │   └── QuizCreate.tsx
│   │   ├── admin/
│   │   │   ├── AdminDashboard.tsx
│   │   │   └── StudentList.tsx
│   │   └── superadmin/
│   │       ├── SuperadminDashboard.tsx
│   │       └── SchoolList.tsx
│   └── styles/
│       └── tokens.css
├── package.json
└── vite.config.ts
```

**Important:** Treat this as an audit starting point, not a guarantee
that every path or filename is unchanged. Before each phase, inspect the
current branch and confirm the actual files. Do not invent paths. If a
path differs, locate the equivalent component and report the mapping.

------------------------------------------------------------------------

## 3. Target visual direction

### 3.1 Design principles

-   Modern, clean, mobile-first interfaces
-   Navy and sky-blue brand identity
-   Light neutral application canvas
-   White or dark semantic cards
-   Rounded cards and controls
-   Soft, restrained shadows
-   Clear typography hierarchy
-   Consistent iconography using `lucide-react`
-   Compact, readable data tables
-   Useful charts, not decorative chart overload
-   Consistent visual language across all four roles
-   Student experience may be more playful; administrative experiences
    should remain professional

### 3.2 Color tokens

Use semantic CSS variables. Components must consume tokens instead of
repeatedly hardcoding colors.

Light theme:

``` css
:root {
  color-scheme: light;

  --background: #f5f8fc;
  --foreground: #0f2942;

  --card: #ffffff;
  --card-foreground: #0f2942;

  --primary: #0284c7;
  --primary-hover: #0369a1;
  --primary-foreground: #ffffff;

  --secondary: #eaf3fa;
  --muted: #64748b;
  --muted-background: #f1f5f9;

  --success: #16a34a;
  --success-background: #f0fdf4;

  --warning: #d97706;
  --warning-background: #fffbeb;

  --danger: #dc2626;
  --danger-background: #fef2f2;

  --border: #e2e8f0;
  --input: #cbd5e1;
  --ring: #38bdf8;

  --radius: 12px;
  --radius-card: 16px;

  --shadow-card:
    0 1px 3px rgb(15 41 66 / 5%),
    0 8px 24px rgb(15 41 66 / 4%);

  --font-sans: "Inter", sans-serif;
}
```

Dark theme:

``` css
.dark {
  color-scheme: dark;

  --background: #0b1220;
  --foreground: #e2e8f0;

  --card: #111c2d;
  --card-foreground: #f1f5f9;

  --primary: #38bdf8;
  --primary-hover: #7dd3fc;
  --primary-foreground: #082f49;

  --secondary: #1e293b;
  --muted: #94a3b8;
  --muted-background: #1e293b;

  --success: #4ade80;
  --success-background: #142b22;

  --warning: #fbbf24;
  --warning-background: #332715;

  --danger: #f87171;
  --danger-background: #351c24;

  --border: #26364a;
  --input: #334155;
  --ring: #38bdf8;

  --shadow-card: 0 8px 24px rgb(0 0 0 / 20%);
}
```

Retain compatibility aliases for existing `--qa-*`, `--stu-*` and
`--core-*` variables while legacy components are being migrated. Do not
remove an alias until a repository-wide search confirms that it is
unused.

### 3.3 Typography

Use Inter throughout the application.

  Use                       Size     Weight
  ------------------- ---------- ----------
  Main page heading     28--32px        700
  Section heading       20--24px   600--700
  Card heading          16--18px        600
  Body                  14--16px        400
  Labels                12--13px   500--600
  Metadata              11--12px        400
  KPI/stat value        28--36px        700

Avoid mixing Georgia or other decorative serif headings with interface
typography.

### 3.4 Spacing and shape

  Element                Target
  ---------------------- -------------------------------
  Main content padding   16px mobile; 24--32px desktop
  Card padding           16--24px
  Small gap              8px
  Standard gap           16px
  Section gap            24--32px
  Input height           44--48px
  Button height          40--44px
  Card radius            16px
  Input radius           10--12px
  Modal radius           20px
  Border                 1px semantic border
  Shadow                 Soft and restrained

------------------------------------------------------------------------

## 4. Target component architecture

Build on the existing component structure. Do not create duplicate
components if an equivalent reusable component already exists and can be
modernized.

Suggested shared UI structure:

``` text
frontend/src/components/ui/
├── Button.tsx
├── Input.tsx
├── Card.tsx
├── Badge.tsx
├── Avatar.tsx
├── Dialog.tsx
├── DataTable.tsx
├── Progress.tsx
├── Skeleton.tsx
├── EmptyState.tsx
├── StatCard.tsx
├── TimerPill.tsx
├── OptionCard.tsx
├── Tabs.tsx
├── Select.tsx
└── index.ts
```

Suggested supporting utilities:

``` text
frontend/src/lib/
├── utils.ts
└── cn.ts
```

### Component requirements

-   **Button:** primary, secondary, outline, ghost and destructive
    variants; loading and disabled states.
-   **Input:** consistent height, border, focus ring, disabled and error
    presentation.
-   **Card:** semantic surface, border, radius and shadow.
-   **Badge:** success, warning, danger, info and neutral variants.
-   **Avatar:** image, initials fallback and consistent sizes.
-   **Dialog:** accessible overlay, title, description and action
    layout.
-   **DataTable:** responsive overflow, consistent header, row hover and
    empty state.
-   **Progress:** accessible progress semantics and smooth visual
    update.
-   **Skeleton:** reusable loading placeholders.
-   **EmptyState:** icon, title, description and optional action.
-   **StatCard:** label, value, icon and optional detail.
-   **TimerPill:** tabular timer digits and warning/critical visual
    variants.
-   **OptionCard:** selected, unselected, disabled and keyboard-focus
    states.

Use shadcn/ui patterns and Radix primitives where appropriate. Keep
project conventions and TypeScript types consistent.

------------------------------------------------------------------------

## 5. Phase 0 --- Baseline and safety checks

### Tasks

1.  Check out the intended branch.
2.  Confirm working tree status.
3.  Inspect `frontend/package.json`, lockfile, Vite config and
    TypeScript config.
4.  Identify the existing test, lint, typecheck and build scripts.
5.  Run baseline checks before editing.
6.  Capture screenshots at 375px, tablet width and desktop width for
    representative pages.
7.  Inventory existing shared components and CSS token references.
8.  Record any pre-existing build failures separately.

### Acceptance criteria

-   Baseline results are recorded.
-   No application files are changed in this phase.
-   Current screenshots exist for comparison.
-   Copilot reports any existing failures before implementation.

### GitHub Copilot prompt --- Phase 0

``` text
Act as a senior React + TypeScript UI engineer.

Repository: zamaani2/QuizApp_React
Branch: main
Scope: UI modernization only.

Before changing any code:
1. Inspect the current frontend package.json, lockfile, vite.config, tsconfig and available scripts.
2. Confirm the actual React, TypeScript, Vite, router, styling and icon-library versions.
3. Inspect the existing shared UI components, design tokens, layouts and role-specific screens.
4. Identify existing test, lint, typecheck and build commands.
5. Run the available baseline checks.
6. Produce a concise inventory of existing UI components and styles that should be reused or modernized.

Do not modify files yet.
Do not review UX flow, security, RBAC, backend, API contracts or business logic.
Do not assume paths from documentation are correct; verify them in the current branch.
Return actual paths, commands, findings and pre-existing failures.
```

------------------------------------------------------------------------

## 6. Phase 1 --- Install and configure styling foundation

### Tasks

1.  Add Tailwind CSS v4 using the Vite plugin.
2.  Preserve the existing Vite React plugin.
3.  Add `framer-motion` only if it is needed for meaningful UI
    transitions.
4.  Add `recharts` for actual dashboard data visualizations.
5.  Retain `lucide-react`.
6.  Add `clsx`, `tailwind-merge` and `class-variance-authority` if not
    already present.
7.  Initialize shadcn/ui using the current project configuration.
8.  Add Inter font.
9.  Create the new semantic token stylesheet.
10. Import the new global stylesheet from the actual application entry
    point.

Suggested commands, to be adjusted after checking the existing package
manager and versions:

``` bash
npm install tailwindcss @tailwindcss/vite
npm install framer-motion recharts
npm install clsx tailwind-merge class-variance-authority
npx shadcn@latest init
```

Do not run npm commands from the repository root if the frontend package
is in a subdirectory. Use the correct package directory and package
manager.

### Tailwind v4 configuration example

`frontend/vite.config.ts` should retain the React plugin and add
Tailwind:

``` ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
});
```

Global stylesheet example:

``` css
@import "tailwindcss";
@import "./tokens.css";

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-secondary: var(--secondary);
  --color-muted: var(--muted);
  --color-muted-background: var(--muted-background);
  --color-success: var(--success);
  --color-success-background: var(--success-background);
  --color-warning: var(--warning);
  --color-warning-background: var(--warning-background);
  --color-danger: var(--danger);
  --color-danger-background: var(--danger-background);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --shadow-card: var(--shadow-card);
}

* {
  box-sizing: border-box;
}

html {
  min-width: 320px;
  background: var(--background);
  color: var(--foreground);
  font-family: Inter, sans-serif;
}

body {
  min-width: 320px;
  min-height: 100vh;
  margin: 0;
}

button,
input,
select,
textarea {
  font: inherit;
}

:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 3px;
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

Check shadcn's generated configuration and CSS conventions for the
installed version. Do not blindly overwrite generated files.

### Acceptance criteria

-   Vite starts successfully.
-   Production build succeeds.
-   Tailwind utility classes render.
-   Existing custom CSS still loads.
-   Existing routes and screens still render.
-   No broad deletion of legacy CSS.
-   No duplicate or conflicting global imports.

### GitHub Copilot prompt --- Phase 1

``` text
Implement Phase 1 of the QuizApp React UI modernization.

First inspect the current frontend package manager, package.json, lockfile, vite.config.ts, application entry point and existing CSS imports.

Add Tailwind CSS v4 using the official Vite integration. Preserve the existing React plugin and all current Vite configuration.

Add only necessary UI dependencies:
- framer-motion
- recharts
- clsx
- tailwind-merge
- class-variance-authority

Retain the existing lucide-react installation.

Create or update semantic design tokens for light and dark themes using the QuizApp navy/sky-blue identity. Use the token definitions in this implementation plan.

Use Inter as the interface font.

Important:
- Do not replace the app architecture.
- Do not remove existing CSS files.
- Do not delete old design-token aliases.
- Do not change routes, API calls, auth, permissions or business logic.
- Do not change the package manager or regenerate an unrelated lockfile.
- Do not overwrite existing Vite configuration blindly.
- Use the current shadcn/ui setup instructions compatible with this project's versions.

Run the available typecheck and production build.
Report all changed files, installed packages and any issues.
```

------------------------------------------------------------------------

## 7. Phase 2 --- Build the shared UI foundation

### Tasks

Create or modernize the shared primitives:

1.  Button
2.  Input
3.  Card
4.  Badge
5.  Avatar
6.  Dialog/Modal
7.  DataTable
8.  Progress
9.  Skeleton
10. EmptyState
11. StatCard
12. TimerPill
13. OptionCard

### Implementation rules

-   Use TypeScript interfaces or types.
-   Support `className` overrides where appropriate.
-   Use semantic design tokens.
-   Use `lucide-react`, not emoji or Font Awesome.
-   Use accessible labels and focus states.
-   Avoid duplicating an existing component.
-   Keep existing public props compatible where practical.
-   If an existing component has many consumers, preserve its API or
    provide a migration adapter.
-   Do not change component behavior unrelated to appearance.

### Acceptance criteria

-   Shared components compile.
-   Existing consumers continue working.
-   Variants look consistent.
-   Buttons and inputs work at 375px.
-   Focus, hover, disabled and loading states are visually clear.
-   No duplicated component library is introduced.

### GitHub Copilot prompt --- Phase 2

``` text
Implement Phase 2: the shared QuizApp UI component library.

Inspect the existing shared components first. Reuse and modernize them rather than creating duplicate components.

Create or update the shared components for:
Button, Input, Card, Badge, Avatar, Dialog/Modal, DataTable, Progress, Skeleton, EmptyState, StatCard, TimerPill and OptionCard.

Requirements:
- React 18 + TypeScript.
- Tailwind CSS v4.
- shadcn/ui design conventions.
- lucide-react icons.
- Semantic CSS variables for colors.
- Consistent rounded-xl/rounded-2xl surfaces.
- Subtle borders and shadows.
- Mobile-first layouts.
- Visible focus, hover, active, disabled and loading states.
- Accessible labels and semantic elements.
- Respect reduced-motion preferences.

Before replacing an existing component, search all imports and usages. Preserve its public API where possible. If a breaking API change is unavoidable, provide a compatibility wrapper and list affected consumers.

Do not modify backend, API, route, authentication, RBAC, exam or business logic.

Run typecheck, tests and build. Report changed files and any remaining legacy component consumers.
```

------------------------------------------------------------------------

## 8. Phase 3 --- Modernize the application shell

### Target files

Verify these paths before editing:

``` text
frontend/src/components/layout/StudentAppLayout.tsx
frontend/src/components/layout/TeacherAppLayout.tsx
frontend/src/components/layout/AdminAppLayout.tsx
frontend/src/components/layout/core-shell.css
```

### Visual requirements

Desktop:

-   Fixed or sticky sidebar with consistent width.
-   Clear brand area.
-   Role-specific navigation.
-   Active navigation item with a subtle sky-blue surface.
-   Modern topbar.
-   Consistent content max-width and padding.
-   Proper scroll behavior.

Mobile:

-   No desktop sidebar at 375px.
-   Preserve and modernize existing bottom navigation.
-   Safe-area spacing.
-   Prevent horizontal overflow.
-   Touch-friendly navigation controls.

### Shared shell principle

One visual system, role-specific navigation and content.

Do not force all roles to use identical navigation items or remove
role-specific layout capabilities.

### Acceptance criteria

-   All four role experiences retain their current navigation behavior.
-   Shared shell typography, colors, spacing and surfaces are
    consistent.
-   Desktop and mobile screenshots are reviewed.
-   No route or navigation behavior changes.

### GitHub Copilot prompt --- Phase 3

``` text
Implement Phase 3: modernize the QuizApp application shell.

Inspect all existing role layouts and shared shell CSS before editing. Confirm the actual layout used by Student, Teacher, Administrator and Super Administrator.

Create a consistent visual system for:
- Brand/sidebar header
- Sidebar navigation
- Active navigation states
- Topbar
- User/avatar area
- Notification presentation if already present
- Main content container
- Mobile navigation

Design direction:
Modern education SaaS, navy and sky-blue identity, clean white/dark surfaces, rounded corners, restrained shadows and Inter typography.

Desktop:
Use a polished sidebar and topbar with consistent dimensions.

Mobile:
At 375px, use the existing mobile navigation pattern. Preserve safe-area support and avoid horizontal scrolling.

Keep role-specific navigation items and existing navigation behavior. Do not change route definitions, authorization, permissions or role logic.

Do not delete old CSS until all its consumers have been migrated.

Validate all four role layouts at 375px, tablet and desktop widths. Run typecheck and build.
```

------------------------------------------------------------------------

## 9. Phase 4 --- Student interface

### Target files

``` text
frontend/src/auth-core/AuthCoreApp.tsx
frontend/src/auth-core/auth-core.css
frontend/src/features/student/StudentDashboard.tsx
frontend/src/features/student/StudentQuizList.tsx
frontend/src/features/student/StudentQuizTake.tsx
```

Also inspect the actual student results, assessment detail and profile
components.

### 9.1 Login / Authentication

Visual goals:

-   Modern split-screen desktop layout.
-   Single-column mobile layout.
-   Navy branding panel.
-   Clean white authentication card.
-   Inter headings.
-   48px input controls.
-   Rounded-xl buttons.
-   Clear validation and error presentation.

Preserve all current authentication functionality, including CSRF
fields, session behavior, password recovery, role selection if present
and redirects.

### 9.2 Student Dashboard

Visual goals:

-   Friendly student greeting.
-   Compact academic statistics.
-   Next assessment card.
-   Assessment list with status badges.
-   Consistent subject labels and progress indicators.
-   Good 375px layout.

Use actual dashboard data. Do not introduce hardcoded demo statistics.

### 9.3 Assessment list

Visual goals:

-   Clear assessment cards.
-   Consistent subject and duration metadata.
-   Status badges.
-   Clear visual distinction between available, upcoming and completed
    assessments.
-   Responsive list/grid layout.

Preserve existing filters, search, pagination and actions.

### 9.4 Assessment-taking screen

Visual goals:

-   Distraction-free exam surface.
-   Clear timer pill.
-   Question progress.
-   Large option cards.
-   Strong selected-answer state.
-   Clear question navigation.
-   Responsive question content.

Critical preservation requirements:

-   Do not alter timer calculations.
-   Do not alter answer state or persistence.
-   Do not alter autosave.
-   Do not alter offline behavior.
-   Do not alter flag-for-review behavior.
-   Do not alter section navigation.
-   Do not alter submission behavior.
-   Do not remove support for any question type.

Modernize the existing question renderers and option presentation, not
the examination engine.

### Acceptance criteria

-   Login behavior remains unchanged.
-   Student dashboard uses real data.
-   Assessment cards preserve all existing actions.
-   All supported question types still render.
-   Existing answer state and exam behavior remain unchanged.
-   Mobile exam screen is readable and usable.
-   No horizontal overflow at 375px.

### GitHub Copilot prompt --- Phase 4

``` text
Implement Phase 4: modernize the Student and Authentication visual interfaces.

Inspect the current components and styles before editing:
- AuthCoreApp
- StudentDashboard
- StudentQuizList
- StudentQuizTake
- Student results and assessment-related presentation components

Use the shared UI components and semantic tokens created in earlier phases.

Authentication:
Modernize the visual presentation but preserve all existing authentication behavior, form fields, CSRF handling, password recovery, errors, session behavior and redirects.

Student dashboard:
Use real values from existing API/state data. Do not introduce demo or hardcoded metrics.

Assessment list:
Modernize cards, badges, metadata, progress and responsive layout. Preserve filters, search, pagination and existing actions.

Assessment-taking:
Modernize the timer, question card, option cards, progress and navigation presentation.

ABSOLUTE EXAM PRESERVATION RULES:
Do not change exam timing, answer persistence, autosave, offline queues, question navigation logic, flagging, section handling, scoring or submission logic.
Do not remove or simplify any supported question type.
Do not replace the existing exam state management with local demo state.
The UI must render the real existing state and call the existing handlers.

Test at 375px, tablet and desktop widths. Run typecheck, tests and build. List all modified files and confirm which exam behaviors were left untouched.
```

------------------------------------------------------------------------

## 10. Phase 5 --- Teacher interface

### Target files

``` text
frontend/src/features/teacher/TeacherDashboard.tsx
frontend/src/features/teacher/QuizCreate.tsx
```

Also locate and inspect existing question editor, assessment editor,
grading and results components.

### Visual requirements

Teacher dashboard:

-   Professional teaching workspace.
-   Compact statistics.
-   Recent assessment list.
-   Clear assessment status badges.
-   Useful performance chart where real data exists.

Assessment creation:

-   Consistent form sections.
-   Modern inputs and selectors.
-   Clear selected preset states.
-   Responsive field grids.
-   Consistent primary and secondary actions.

Question editor:

-   Clean question cards.
-   Clear question-type labels.
-   Consistent option editing surfaces.
-   Modern add/remove controls.
-   Clear visual grouping.

Grading/results:

-   Consistent score presentation.
-   Readable student result tables.
-   Meaningful status badges.
-   Responsive chart containers.

### Acceptance criteria

-   Teacher dashboard uses real existing data.
-   Assessment creation works exactly as before.
-   All question types remain available.
-   Existing grading and results behavior is preserved.
-   No duplicated form state is introduced.

### GitHub Copilot prompt --- Phase 5

``` text
Implement Phase 5: modernize the Teacher interface.

Inspect TeacherDashboard, QuizCreate and all related question editor, assessment editor, grading and results presentation components.

Use the shared QuizApp UI components and design tokens.

Dashboard:
Create a clean teaching workspace with metric cards, recent assessment cards and restrained charts using real existing data.

Assessment creation:
Modernize form layout, labels, inputs, selectors, preset cards and action buttons. Preserve existing validation and submission handlers.

Question editor:
Modernize question containers, type indicators, option editors and action controls. Preserve every supported question type and existing editor behavior.

Grading/results:
Modernize tables, score summaries, badges and chart presentation without changing calculations or data contracts.

Do not change API calls, assessment creation logic, validation rules, question models, scoring, grading or teacher permissions.

Test all affected screens at 375px, tablet and desktop. Run typecheck, tests and build. Report changed files and preserved behavior.
```

------------------------------------------------------------------------

## 11. Phase 6 --- Administrator interface

### Target files

``` text
frontend/src/features/admin/AdminDashboard.tsx
frontend/src/features/admin/StudentList.tsx
frontend/src/features/admin/TeacherList.tsx
```

Locate equivalent class, subject, assignment, enrollment and
school-settings screens.

### Visual requirements

Dashboard:

-   School overview heading.
-   Consistent KPI cards.
-   Clear workflow/activity panels.
-   One or two useful charts where real data exists.

Student and teacher directories:

-   Modern table headers.
-   Consistent row spacing.
-   Search and filter presentation.
-   Status badges.
-   Responsive overflow.
-   Consistent action menus.

Other management screens:

-   Reuse shared forms, tables, dialogs and badges.
-   Avoid unique visual styles for each administrative module.

### Acceptance criteria

-   Existing directory actions remain intact.
-   All current columns and data remain available.
-   Filters and pagination remain functional.
-   Tables are readable on mobile.
-   No administrative data is replaced with demo data.

### GitHub Copilot prompt --- Phase 6

``` text
Implement Phase 6: modernize the Administrator interface.

Inspect AdminDashboard, StudentList, TeacherList and all other school administration presentation components.

Create a consistent professional school-administration appearance using:
- Shared StatCard
- Shared Card
- Shared Badge
- Shared DataTable
- Shared Input
- Shared Dialog
- Semantic color tokens

Modernize dashboard metric cards and activity panels.

Modernize student and teacher directories:
- Table headers
- Row spacing
- Search controls
- Filter controls
- Status badges
- Action menus
- Empty states
- Loading skeletons
- Mobile overflow behavior

Preserve all existing columns, filters, sorting, pagination, row actions, API data, form behavior and management operations.

Do not change backend, API contracts, business rules, permissions or data models.

Use real application data only. Do not insert demo rows or fake metrics.

Run typecheck, tests and build. Report all changed screens and any remaining legacy styling.
```

------------------------------------------------------------------------

## 12. Phase 7 --- Super Administrator interface

### Target files

``` text
frontend/src/features/superadmin/SuperadminDashboard.tsx
frontend/src/features/superadmin/SchoolList.tsx
```

Locate other global administration screens and apply the same visual
system.

### Visual requirements

-   Enterprise-style global overview.
-   Global statistics.
-   Clean school registry.
-   Searchable and responsive tables.
-   Consistent school status badges.
-   Consistent dialogs and action menus.
-   Professional visual hierarchy.

### Acceptance criteria

-   Existing school records and columns remain intact.
-   School actions remain functional.
-   Global metrics use actual data.
-   Role-specific navigation remains intact.
-   Tables remain usable on mobile.

### GitHub Copilot prompt --- Phase 7

``` text
Implement Phase 7: modernize the Super Administrator interface.

Inspect SuperadminDashboard, SchoolList and related global administration components.

Use the same QuizApp semantic tokens and shared components used by Student, Teacher and Administrator.

Modernize:
- Global KPI cards
- Dashboard panels
- School registry table
- Search and filters
- School status badges
- Action menus and dialogs
- Loading and empty states
- Responsive layouts

Preserve existing global data, school records, table columns, sorting, filters, pagination, actions and navigation.

Do not alter permissions, RBAC, school-management rules, backend or API contracts.

Do not add fake schools or hardcoded global statistics.

Run typecheck, tests and build. Report changed files and remaining visual inconsistencies.
```

------------------------------------------------------------------------

## 13. Phase 8 --- Dark mode, loading, empty states and motion

### Dark mode

-   Use semantic CSS variables.
-   Apply `.dark` at the document root.
-   Keep the selected theme consistent during navigation.
-   Avoid hardcoded white/black surfaces.
-   Verify tables, charts, dialogs, forms, sidebars and mobile
    navigation.
-   Do not introduce a theme toggle if the application already has an
    established settings pattern without checking it first.

### Skeletons

Create reusable skeletons for:

-   Dashboard metrics
-   Dashboard panels
-   Assessment cards
-   Data tables
-   Student profile summaries
-   Results panels

Skeletons should match the final component dimensions.

### Empty states

Use consistent presentation for:

-   No assessments
-   No students
-   No teachers
-   No schools
-   No search results
-   No assessment attempts
-   No results

Do not alter when an empty state is displayed. Only modernize its
presentation.

### Motion

Use Framer Motion only for useful, restrained transitions:

-   Card entrance where appropriate
-   Dialog transitions
-   Dropdown appearance
-   Small state transitions

Avoid excessive bouncing, large page transitions or distracting exam
animations.

Respect `prefers-reduced-motion`.

### Acceptance criteria

-   Light and dark themes are readable.
-   No dark-mode hardcoded white backgrounds remain in migrated
    components.
-   Loading states match the final layout.
-   Empty states use consistent shared components.
-   Animations are subtle and respect reduced motion.

### GitHub Copilot prompt --- Phase 8

``` text
Implement Phase 8: final visual polish for QuizApp.

Add or complete dark theme support using the existing semantic CSS variables and the .dark class.

Modernize loading states using shared skeleton components. Skeletons should match the actual layout dimensions of dashboards, cards and tables.

Standardize empty states using the shared EmptyState component. Preserve existing conditions that determine when empty states appear.

Add restrained Framer Motion transitions only where they improve visual feedback. Respect prefers-reduced-motion.

Inspect all migrated role screens for:
- Hardcoded light-only backgrounds
- Hardcoded text colors
- Inconsistent borders and radii
- Inconsistent shadows
- Old Georgia headings
- Old button and input styles
- Emoji or Font Awesome icons
- Mobile overflow
- Missing loading and empty presentation

Do not alter application behavior or introduce unnecessary animation.

Run all available checks and provide a final visual consistency report.
```

------------------------------------------------------------------------

## 14. Cross-role consistency audit

After all phases, compare the four roles.

  -------------------------------------------------------------------------------------
  Visual element Student           Teacher            Admin            Super Admin
  -------------- ----------------- ------------------ ---------------- ----------------
  Brand colors   Same              Same               Same             Same

  Typography     Same              Same               Same             Same

  Buttons        Shared            Shared             Shared           Shared

  Inputs         Shared            Shared             Shared           Shared

  Cards          Shared            Shared             Shared           Shared

  Badges         Shared            Shared             Shared           Shared

  Tables         Shared style      Shared style       Shared style     Shared style

  Sidebar        Role-specific     Role-specific      Role-specific    Role-specific
                 items             items              items            items

  Dashboard      Student-focused   Teaching-focused   School-focused   Global-focused
  content                                                              
  -------------------------------------------------------------------------------------

### Final Copilot prompt --- Cross-role audit

``` text
Perform a final UI-only consistency audit of the QuizApp React frontend.

Compare Student, Teacher, Administrator and Super Administrator interfaces.

Check:
1. Shared typography and heading hierarchy.
2. Shared semantic colors and light/dark themes.
3. Button variants and sizes.
4. Input and select styling.
5. Card radius, borders and shadows.
6. Badge variants.
7. Table headers, rows and responsive overflow.
8. Sidebar and topbar consistency.
9. Mobile navigation and safe areas.
10. Loading skeletons and empty states.
11. Icon consistency using lucide-react.
12. Remaining legacy CSS and hardcoded colors.

Do not review UX flows, backend, security, RBAC, business logic or API behavior.

Do not perform a broad rewrite. Make only targeted visual corrections. Preserve all existing behavior.

Return:
- Remaining inconsistencies with actual file paths.
- Exact corrections made.
- Files still using legacy styles.
- Typecheck, test and build results.
- Screens checked at 375px, tablet and desktop.
```

------------------------------------------------------------------------

## 15. Quality gates for every phase

Do not proceed to the next phase if the current phase introduces
unresolved build or type errors.

Run the scripts that actually exist in `frontend/package.json`. Typical
commands may include:

``` bash
npm run typecheck
npm test
npm run build
```

Do not assume all three scripts exist. Inspect the package manifest and
use the project's actual commands.

### Visual verification checklist

-   [ ] 375px mobile width
-   [ ] 390px mobile width
-   [ ] Tablet width
-   [ ] Desktop width
-   [ ] No horizontal overflow
-   [ ] No clipped dialogs
-   [ ] No unreadable text
-   [ ] Consistent page headings
-   [ ] Consistent card radius
-   [ ] Consistent buttons
-   [ ] Consistent input focus states
-   [ ] Consistent status badges
-   [ ] Tables remain readable
-   [ ] Existing icons use lucide-react
-   [ ] Light theme works
-   [ ] Dark theme works where implemented
-   [ ] Skeletons match loaded layouts
-   [ ] Empty states are consistent
-   [ ] Reduced-motion preference is respected

### Functional preservation checklist

-   [ ] Routes unchanged
-   [ ] Authentication unchanged
-   [ ] API contracts unchanged
-   [ ] Existing forms still submit
-   [ ] Existing validation remains
-   [ ] Existing table actions remain
-   [ ] Existing filters and pagination remain
-   [ ] Assessment creation remains functional
-   [ ] All question types remain available
-   [ ] Exam timer unchanged
-   [ ] Answer persistence unchanged
-   [ ] Autosave unchanged
-   [ ] Exam submission unchanged
-   [ ] Existing role navigation remains

------------------------------------------------------------------------

## 16. Git and implementation discipline

Use one focused commit per completed phase.

Suggested commit messages:

``` text
chore(ui): add tailwind and semantic design tokens
feat(ui): introduce shared modern UI components
feat(ui): modernize shared application shell
feat(student): modernize authentication and student dashboard
feat(student): modernize assessment presentation
feat(teacher): modernize teacher dashboard and editor UI
feat(admin): modernize school administration screens
feat(superadmin): modernize global administration screens
feat(ui): add dark mode skeletons and visual polish
```

Do not combine unrelated refactoring with visual changes.

For every phase, Copilot should report:

1.  Files inspected.
2.  Files changed.
3.  Components reused.
4.  Components created.
5.  Legacy styles retained.
6.  Any behavior that might have been affected.
7.  Typecheck result.
8.  Test result.
9.  Production build result.
10. Screens and viewport sizes visually checked.

------------------------------------------------------------------------

## 17. Top five components to modernize first

For the greatest visual improvement, use this order:

1.  **Application shell:** sidebar, topbar and mobile navigation.
2.  **Shared design system:** Button, Card, Input, Badge and DataTable.
3.  **Student Dashboard:** the main student landing screen.
4.  **Student Assessment UI:** question cards, options, timer and
    progress.
5.  **Authentication screen:** the first impression of the platform.

The shell and shared components should be completed before migrating all
role-specific screens. This prevents the same visual problem from being
solved four different ways.

------------------------------------------------------------------------

## 18. One-hour quick-win task

Start with the authentication screen after the baseline and styling
foundation have been verified.

Target:

``` text
frontend/src/auth-core/AuthCoreApp.tsx
frontend/src/auth-core/auth-core.css
```

Use the following Copilot prompt:

``` text
Make a focused, visual-only modernization of the existing QuizApp authentication screen.

Inspect AuthCoreApp.tsx and auth-core.css before editing.

Target visual direction:
- Modern education SaaS
- Navy and sky-blue identity
- Inter typography
- Clean authentication card
- 16px to 24px rounded surfaces
- Subtle borders and shadows
- Modern 48px form controls
- Clear focus and error states
- Responsive desktop split layout
- Clean mobile single-column layout

Preserve the existing authentication component, handlers, form names, CSRF fields, password recovery, session handling, role behavior, validation, redirects and API calls.

Do not replace the authentication screen with a demo component.
Do not remove any existing field or authentication feature.
Do not change backend or business logic.

Prefer targeted CSS overrides and small presentation-only JSX changes.
Verify the screen at 375px and desktop width.
Run the available typecheck and production build.

Return the exact files changed and confirm that authentication behavior was not intentionally modified.
```

### Completion definition

The quick win is complete when the login screen looks modern at mobile
and desktop sizes, all existing login functionality remains intact, and
the production build passes.

------------------------------------------------------------------------

## 19. Final instruction to GitHub Copilot

Use this as the standing instruction for the entire project:

``` text
You are the Senior React UI Engineer responsible for modernizing QuizApp.

This is an existing production-oriented application. Modernize its visual presentation incrementally; do not rebuild it.

Your scope is strictly UI engineering:
React presentation components, Tailwind CSS, shadcn/ui patterns, semantic design tokens, responsive styling, visual states, charts, skeletons, empty states and subtle animations.

Never change:
- Backend
- API contracts
- Authentication behavior
- RBAC or permissions
- Database
- Business logic
- Assessment calculations
- Exam timing
- Answer persistence
- Autosave
- Submission behavior
- Existing route definitions

Always inspect before editing.
Always reuse existing components where possible.
Always search component usages before changing public props.
Always use real application data.
Never insert demo data into production screens.
Never delete legacy CSS until all consumers are migrated.
Never perform a broad rewrite when a focused visual change is sufficient.

Use the QuizApp navy/sky-blue visual identity, Inter typography, semantic color tokens, rounded-xl/rounded-2xl surfaces, subtle shadows and lucide-react icons.

Design mobile-first at 375px, then tablet and desktop.

Implement one phase at a time. After each phase, run the available checks, report changed files and wait for review before proceeding to the next phase unless explicitly instructed to continue.

The definition of success is a visually consistent, modern, responsive QuizApp across Student, Teacher, Administrator and Super Administrator without breaking existing functionality.
```

------------------------------------------------------------------------

**End of implementation plan.**
