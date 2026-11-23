# Database schema

Migration: `supabase/migrations/20261109000000_initial_learning_schema.sql`.

| Area | Tables | Purpose |
| --- | --- | --- |
| Identity | `profiles`, `user_roles`, `teacher_applications` | Auth-linked minimal profile, one active role, reviewed teacher eligibility |
| Classes | `classes`, `class_join_codes`, `class_enrollments`, `class_invitations`, `class_courses` | Groups, hashed join secrets, membership lifecycle, invitations and pinned course versions |
| Catalog | `courses`, `course_versions`, `content_reviews`, `course_modules`, `lessons`, `lesson_contents`, `lesson_attachments` | Public/class scope and immutable content snapshots |
| Assessment | `assessments`, `assessment_versions`, `assessment_questions`, `assessment_options`, `private.assessment_answer_keys` | Versioned tests; answer keys and explanations are kept out of exposed API schemas |
| Learner records | `assessment_attempts`, `assessment_answers`, `lesson_completions`, `student_progress`, `student_activity_logs` | Version-pinned, attributable academic records |
| Governance | `audit_logs` | Append-only records of privileged decisions and key workflows |

### Constraints and lifecycle

- Foreign keys use `ON DELETE RESTRICT` for academic history; archive columns and state changes preserve records.
- `source_key` fields provide stable demo-import identities. A deterministic seed rerun does not create duplicate fixture rows.
- One active role per profile and one open attempt per student/assessment version are enforced by unique indexes.
- A learner attempt pins one assessment version; answer rows must refer to a question and option in that same version.
- Publishing an assessment requires an answer key for every question, at least two options for multiple choice, and exactly two for true/false. Published versions cannot have question/option content edited.
- Completing a lesson is idempotent. Progress is unique per learner and course version; attempts/completions/events remain distinct historical facts.
- `profiles` intentionally has no disability, health, or diagnosis fields. `email_verified_at` is synchronized from Supabase Auth, not editable by a user.

All fixture course and assessment versions are seeded as `draft`. Demo teacher display labels in the existing UI do not create Auth users, real teacher ownership, or publishable records.
