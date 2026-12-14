'use client';

import { RoleGuard } from '@/components/RoleGuard';

// Parents get a read-only view of their linked children. The community chat
// is for students and teachers only, so it is not rendered here.
export default function ParentDashboardLayout({ children }: { children: React.ReactNode }) {
  return <RoleGuard role="parent">{children}</RoleGuard>;
}
