# Backend phase 1 status

## Before this phase

- The working tree already contained substantial, uncommitted dashboard, Arabic voice, navigation, head-tracking, and interactive-learning work. These changes were preserved.
- The Interactive Learning MVP was present in `src/data/demoData.ts`, `src/NavigationPage.tsx`, `src/education/progressStore.ts`, and `src/App.tsx`: three demo courses, six units, twelve lessons, three assessments, local completion/result tracking, and navigation routes.
- Before backend changes, the existing automated suite passed 119 tests; build and lint passed. There was no Supabase client, SQL migration, hosted project link, or user authentication flow.

## This phase

Added a first-draft schema, local development seed, Supabase config, a catalog-provider boundary, database design contract tests, pgTAP schema contract tests, and architecture/security/storage/migration/setup docs. The user-facing app still reads local fixture data and progress from localStorage. No authentication UI, teacher/admin dashboards, Supabase client, production connection, upload, or remote migration was added.

The current test suite reports 125 passing tests (including six SQL-design/source contract tests). `npm.cmd run build` and `npm.cmd run lint` pass. These are not PostgreSQL execution results.

## Environment and limitations

At inspection time, `supabase`, `psql`, and `docker` executables were not available. The SQL migration and pgTAP file therefore have not been applied or executed. The SQL must be validated in local Supabase/PostgreSQL and security scenarios must be exercised with distinct JWT users before adopting the design for any hosted environment. The seed contains fictional course catalog fixtures only; it creates no Auth users.
