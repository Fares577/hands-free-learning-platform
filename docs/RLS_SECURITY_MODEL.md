# RLS and security model

Every application table in `public` has RLS enabled. No anonymous table access is granted. The Supabase Data API exposes only `public` and `graphql_public`; the `private` schema is not in `supabase/config.toml`'s exposed schema list. Privileged functions use `SECURITY DEFINER` with an empty pinned `search_path` and schema-qualified object references.

## Roles and trust

- New Auth identities get only `student`; untrusted Auth metadata is ignored.
- Teacher access requires verified email, an approved application, and an active teacher role.
- Administrator RPCs require an active administrator role and JWT AAL2. The last administrator cannot be revoked.
- Users cannot update their own role, verification, enrollment review fields, assessment scores, or audit rows.
- Teacher and administrator operations go through checked RPCs that record relevant decisions.

## Row access

- Students see published public courses after verification, or published class material only while actively enrolled in the assigning class.
- Teachers manage only their own classes/courses and see student records for learners in their active class. Public catalog publishing requires a separate administrator review.
- A learner sees their own attempts, responses, completion rows, progress, and activity. A teacher's access is relationship-scoped; it is not global.
- `private.assessment_answer_keys` has no API grants. `get_assessment_review` returns answer feedback only after submission and only to the attempt owner (or an AAL2 administrator).
- Teacher course/content writes are limited to drafts. Published content is immutable and corrections use a new version.

## Operational checks before production

Run the migration and pgTAP tests in a disposable local Supabase/PostgreSQL environment. Review generated policies/grants and exercise owner/student/outsider cases with separate JWT identities. Confirm AAL2 claims from the selected Auth MFA policy. Configure Auth redirect URLs, SMTP, rate limits, backup/restore, data retention, and incident logging for the target project. Never treat the service-role key as a browser credential.

## Required role test matrix

| Scenario | Expected result |
| --- | --- |
| New/unverified user requests teacher role or creates class | Denied; public registration creates only student role |
| Verified student reads own attempt/progress | Allowed |
| Student reads another learner's result or edits a final score | Denied |
| Student reads a public draft or a class course without active enrollment | Denied |
| Approved teacher creates a class/course they own | Allowed |
| Approved teacher edits another teacher's class/course | Denied |
| Teacher reads progress for an active student in their class/course | Allowed |
| Teacher reads unrelated class progress or a private answer key | Denied |
| Administrator action without AAL2 claim | Denied |
| Student removes/rejoins class | Existing attempts/completions remain; new access follows active membership |
| Course/assessment version changes after learner starts | Attempt remains pinned to its original version |
| Archived class is used to authorize fresh content access | Denied; academic records remain retained |

This matrix is a review/test plan. The current pgTAP contract test checks schema existence, RLS enablement, and private bucket configuration; behavioral role cases still require local PostgreSQL/Supabase execution with JWT fixtures.
