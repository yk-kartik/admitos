const genericCourseTitle = /^(?:all\s+)?(?:undergraduate|postgraduate|graduate|degree|course|program|programme|study)?\s*(?:courses?|degrees?|programmes?|programs?|catalog(?:ue)?|finder|list|search)$/i;

export function isGenericCourseCandidateTitle(title: string): boolean {
  return genericCourseTitle.test(title.trim());
}
