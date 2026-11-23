# Storage design

The migration provisions two **private** buckets:

| Bucket | Maximum object size | Allowed families |
| --- | ---: | --- |
| `lesson-documents` | 100 MiB | PDF, JPEG, PNG, WebP, PowerPoint |
| `lesson-media` | 500 MiB | MP4/WebM video, MPEG/MP4/Ogg/WAV audio |

Object paths follow `course-id/course-version-id/lesson-id/file-name`. The `lesson_attachments` row is the metadata/authorization anchor. A trigger checks the path matches the lesson and that the bucket matches the content type. Storage RLS allows draft owners to upload/update; authorized learners and class members can read attached assets only when they can read the corresponding published version. The bucket is never public.

The current app does not upload files. Before enabling uploads, add client-side size/type feedback, an upload workflow that inserts validated metadata, orphan-object cleanup, malware/content scanning policy, signed URL expiry rules, and an explicit retention/deletion process. Do not put service-role credentials in Vite variables.
