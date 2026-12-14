import { redirect } from 'next/navigation';

// Tests are managed inside each class (Class → Course → Test Maker).
export default function LegacyTeacherTestsRoute() {
  redirect('/dashboard/teacher');
}
