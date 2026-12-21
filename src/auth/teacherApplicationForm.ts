export interface TeacherApplicationFormValues {
  subject: string
  qualifications: string
}

export function readTeacherApplicationForm(formData: Pick<FormData, 'get'>): TeacherApplicationFormValues {
  return {
    subject: String(formData.get('subject') ?? ''),
    qualifications: String(formData.get('qualifications') ?? ''),
  }
}
