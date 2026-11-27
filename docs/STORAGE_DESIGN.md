# Storage design

The migration provisions two **private** buckets:

| Bucket | Maximum object size | Allowed families |
| --- | ---: | --- |
| `lesson-documents` | 100 MiB | PDF, JPEG, PNG, WebP, PowerPoint |
| `lesson-media` | 500 MiB | MP4/WebM video, MPEG/MP4/Ogg/WAV audio |

Object paths follow `course-id/course-version-id/lesson-id/file-name`. The `lesson_attachments` row is the metadata/authorization anchor. A trigger checks the path matches the lesson and that the bucket matches the content type. Storage RLS allows draft owners to upload/update; authorized learners and class members can read attached assets only when they can read the corresponding published version. The bucket is never public.

The teacher workspace uploads attachments for draft lessons through `uploadDraftLessonAttachment`. The provider checks the lesson/version relationship, accepted MIME families, extension, and bucket size limit before upload, then inserts the `lesson_attachments` authorization metadata. The browser uses the authenticated Supabase client; it does not use a service-role credential.

After a confirmed metadata rejection, the provider attempts to remove the just-uploaded object. If cleanup fails, or the metadata result is an uncertain transport failure, the UI reports a partial upload. An uncertain network response is not automatically deleted because the metadata insert may have committed despite the lost response; reconcile such objects before enabling broader use.

The bucket remains private and Storage RLS is the authorization boundary. Client-side MIME and size checks improve feedback but do not inspect file contents. Malware/content scanning, signed URL expiry review, orphan reconciliation, and an explicit retention/deletion process remain operational work. Do not put service-role credentials in Vite variables.
