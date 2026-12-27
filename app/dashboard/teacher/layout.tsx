'use client';

import { usePathname } from 'next/navigation';
import { RoleGuard } from '@/components/RoleGuard';
import { CommunityChat } from '@/components/community-chat';

export default function TeacherDashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  return (
    <RoleGuard role="teacher">
      {children}
      {pathname !== '/dashboard/teacher/live-quiz' && <CommunityChat />}
    </RoleGuard>
  );
}
