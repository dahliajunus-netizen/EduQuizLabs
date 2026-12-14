import { NextRequest } from 'next/server';
import { authenticatedUser, supabaseDb } from '@/lib/server/supabase';

export type AuthenticatedUser = {
  id: string;
  email?: string;
};

export async function requireAuthenticatedUser(request: NextRequest): Promise<AuthenticatedUser | null> {
  const user = await authenticatedUser(request);
  if (!user?.id) return null;
  return { id: String(user.id), email: user.email ? String(user.email) : undefined };
}

export async function requireTeacher(request: NextRequest): Promise<AuthenticatedUser | null> {
  const user = await requireAuthenticatedUser(request);
  if (!user) return null;

  return (await userRole(user.id)) === 'teacher' ? user : null;
}

export async function requireStudent(request: NextRequest): Promise<AuthenticatedUser | null> {
  const user = await requireAuthenticatedUser(request);
  if (!user) return null;

  return (await userRole(user.id)) === 'student' ? user : null;
}

export async function requireParent(request: NextRequest): Promise<AuthenticatedUser | null> {
  const user = await requireAuthenticatedUser(request);
  if (!user) return null;
  return (await userRole(user.id)) === 'parent' ? user : null;
}

// Roles are fixed at signup (a trigger blocks changes), so a short cache is safe.
const ROLE_CACHE_MS = 60_000;
const roleCache = new Map<string, { role: string; expires: number }>();

/** The role stored in public.users, lower-cased ('' if missing). */
export async function userRole(userId: string): Promise<string> {
  const cached = roleCache.get(userId);
  if (cached && cached.expires > Date.now()) return cached.role;
  const rows = await supabaseDb(
    `users?id=eq.${encodeURIComponent(userId)}&select=id,role&limit=1`,
  );
  const profile = Array.isArray(rows) ? rows[0] : null;
  const role = String(profile?.role || '').trim().toLowerCase();
  if (role) {
    if (roleCache.size >= 1000) roleCache.delete(roleCache.keys().next().value as string);
    roleCache.set(userId, { role, expires: Date.now() + ROLE_CACHE_MS });
  }
  return role;
}

export async function requireTeacherClassOwnership(userId: string, classCode: string): Promise<boolean> {
  const rows = await supabaseDb(
    `teacher_classes?code=eq.${encodeURIComponent(classCode)}&teacher_id=eq.${encodeURIComponent(userId)}&select=id&limit=1`,
  );
  return Array.isArray(rows) && Boolean(rows[0]);
}
