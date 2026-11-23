# Database relationships

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : identity
  PROFILES ||--o{ USER_ROLES : granted
  PROFILES ||--o{ TEACHER_APPLICATIONS : requests
  PROFILES ||--o{ CLASSES : teaches
  CLASSES ||--o{ CLASS_ENROLLMENTS : includes
  CLASSES ||--o{ CLASS_INVITATIONS : invites
  CLASSES ||--o{ CLASS_COURSES : assigns
  COURSES ||--o{ COURSE_VERSIONS : versions
  COURSE_VERSIONS ||--o{ COURSE_MODULES : contains
  COURSE_MODULES ||--o{ LESSONS : contains
  LESSONS ||--o{ LESSON_CONTENTS : blocks
  LESSONS ||--o{ LESSON_ATTACHMENTS : assets
  COURSE_VERSIONS ||--o{ ASSESSMENTS : includes
  ASSESSMENTS ||--o{ ASSESSMENT_VERSIONS : versions
  ASSESSMENT_VERSIONS ||--o{ ASSESSMENT_QUESTIONS : asks
  ASSESSMENT_QUESTIONS ||--o{ ASSESSMENT_OPTIONS : offers
  ASSESSMENT_QUESTIONS ||--|| PRIVATE_ANSWER_KEYS : grades
  PROFILES ||--o{ ASSESSMENT_ATTEMPTS : takes
  ASSESSMENT_VERSIONS ||--o{ ASSESSMENT_ATTEMPTS : pins
  ASSESSMENT_ATTEMPTS ||--o{ ASSESSMENT_ANSWERS : records
  PROFILES ||--o{ LESSON_COMPLETIONS : completes
  COURSE_VERSIONS ||--o{ STUDENT_PROGRESS : summarizes
```

`class_courses` pins a class assignment to a particular `course_version_id`; it does not float to the latest version. `assessment_attempts.assessment_version_id` similarly preserves the exact assessment seen by a learner. Teacher access to learner profile/progress rows is scoped to active membership in a class they own. A learner can read their own records.
