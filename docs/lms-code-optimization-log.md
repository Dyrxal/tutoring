# LMS code optimization log

Recorded 11 December 2026, Sydney time. The starting revision is `a0e2454`, the demo release that first deferred lesson and tutor data. This log was committed before the application edits.

## Findings and planned changes

| Area | Finding at the starting revision | Change and verification |
| --- | --- | --- |
| Tutor Analytics | `app/TutorAnalytics.tsx` scans the whole attempts list for every student and lesson, then rebuilds overview metrics when a profile opens. A closed lesson also renders the markup for every question in that lesson. | Index enrolled courses, progress and lesson attempts once per dataset. Calculate the overview only when visible and mount a lesson’s detailed question markup when expanded. Compare the results with the starting revision, including accuracy, attempt counts, unique answers, activity dates and the most-missed ranking. |
| Homework | `app/next-tasks.ts` rebuilds a student’s answered-question set for each assigned or available lesson. `app/NextTasks.tsx` repeats that work when building the assignment controls, and the student dashboard independently calculates the same assignment rows for its workspace and card. | Reuse the answered-question index and the student dashboard’s assignment list. Preserve core and optional scopes, scored attempts, manual completion, old lesson-scoped assignments and history ordering. |
| Lesson and roster reads | `app/Workspace.tsx` and `app/StudentsSection.tsx` wait for question IDs before starting attempt reads. Student details make one paginated query sequence per batch of 75 question IDs. The student dashboard also requests assignments twice on its first mount. | Filter attempts by lesson through the existing question relationship and start independent requests together. Limit roster progress reads to relevant lessons and keep the initial assignment fetch and return-to-dashboard refresh. The preview PostgREST endpoint accepted the relationship projection before implementation. |
| Content maintenance | `app/Workspace.tsx` has 957 lines and 132,198 source bytes. It contains course setup and nearly identical question import routines that execute in the shared student and tutor workspace. TypeScript identified 15 unused import-state refs, 14 unused signatures and four unreachable import handlers. | Put the Content screen and its import logic in their own lazy module. Share the append-only import path, preserve the chapter-specific handling of existing seeds and diagrams, and remove unreachable declarations. Verify that Content still opens and the import buttons keep their existing targets and question order. |
| Older Year 9 course guard | The existing maintenance action checks the tutor’s in-memory progress array before removing the older course. Since the previous performance release, the initial tutor view intentionally leaves that array empty. | Use a fresh read for enrolment, progress and attempts when the existing action is invoked. Preserve the confirmation and exercise the blocked cases with fixtures. No course deletion is part of this work. |

## Baselines recorded before edits

| Measurement | Starting result | Fixture |
| --- | ---: | --- |
| Tutor Analytics calculation | 3,475.67 ms median | 72 students, two 96-lesson courses, 46,080 attempt records. Includes building rows and overview metrics. Five timed runs after one warm-up in Node 24. |
| Homework calculation | 52.31 ms median | One student, 192 lessons, 3,040 attempt records and 64 assigned topics. Includes assigned and available topics. Seventeen timed runs after one warm-up. |
| Shared workspace JavaScript | 43,547 bytes gzip | Demo build of the shared `Workspace` chunk. |
| Workspace source | 132,198 bytes | `app/Workspace.tsx`, including Content maintenance. |

The calculation benchmarks use synthetic records and exclude network and browser rendering time. The deployment scope is the demo branch, using the existing database schema and question IDs.

### Content inventory follow-up

Recorded before the Content split. The current Content view fetches every full question row to decide which import buttons to show. Most buttons only need lesson counts, and the Chapter 1 pilot buttons only need saved prompts. The Content module will use catalogue counts and read prompts only for the pilot lessons. The actual import will still check the target lesson’s current rows before writing.
