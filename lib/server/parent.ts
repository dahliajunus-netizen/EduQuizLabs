import { randomInt } from 'crypto';
import { supabaseDb } from '@/lib/server/supabase';

// No 0/O or 1/I, so codes are easy to read aloud and type.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const q = (value: string) => encodeURIComponent(value);

export function newParentCode() {
  let code = '';
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

export function cleanParentCode(value: unknown) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

/** Returns the student's code, creating one on first use. */
export async function getOrCreateParentCode(studentId: string, regenerate = false): Promise<string> {
  if (!regenerate) {
    const rows = await supabaseDb(`parent_link_codes?student_id=eq.${q(studentId)}&select=code&limit=1`);
    const existing = Array.isArray(rows) ? rows[0]?.code : null;
    if (existing) return String(existing);
  }
  // Retry on the (unlikely) unique-code collision.
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newParentCode();
    try {
      const rows = await supabaseDb('parent_link_codes?on_conflict=student_id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ student_id: studentId, code, created_at: new Date().toISOString() }),
      });
      const saved = Array.isArray(rows) ? rows[0]?.code : null;
      if (saved) return String(saved);
    } catch (error) {
      if (!String(error instanceof Error ? error.message : error).includes('parent_link_codes_code_key')) throw error;
    }
  }
  throw new Error('Could not create a parent code. Please try again.');
}

export async function linkedStudentIds(parentId: string): Promise<string[]> {
  const rows = await supabaseDb(`parent_students?parent_id=eq.${q(parentId)}&select=student_id`);
  return (Array.isArray(rows) ? rows : []).map((r: any) => String(r.student_id)).filter(Boolean);
}

export async function parentIsLinked(parentId: string, studentId: string): Promise<boolean> {
  const rows = await supabaseDb(
    `parent_students?parent_id=eq.${q(parentId)}&student_id=eq.${q(studentId)}&select=student_id&limit=1`,
  );
  return Array.isArray(rows) && rows.length > 0;
}

const inList = (values: string[]) => values.map((x) => `"${x.replace(/"/g, '\\"')}"`).join(',');

/** Read-only overview of one student for a linked parent. */
export async function childOverview(studentId: string) {
  const [profiles, classesData, testSubsData] = await Promise.all([
    supabaseDb(`users?id=eq.${q(studentId)}&select=id,full_name,avatar_url&limit=1`),
    supabaseDb(`student_classes?student_id=eq.${q(studentId)}&select=code,class_name,school`),
    supabaseDb(`test_submissions?student_id=eq.${q(studentId)}&select=id,test_id,score,submitted_at&order=submitted_at.desc`),
  ]);
  const profile = Array.isArray(profiles) ? profiles[0] : null;
  const classes = Array.isArray(classesData) ? classesData : [];
  const testSubs = Array.isArray(testSubsData) ? testSubsData : [];

  // Latest submission per test.
  const latestByTest = new Map<string, any>();
  for (const s of testSubs) if (s.test_id && !latestByTest.has(String(s.test_id))) latestByTest.set(String(s.test_id), s);
  const testIds = [...latestByTest.keys()];
  const tests = testIds.length
    ? await supabaseDb(`tests?id=in.(${inList(testIds)})&select=id,title,class_code`)
    : [];
  const testById = new Map<string, any>((Array.isArray(tests) ? tests : []).map((t: any) => [String(t.id), t]));

  const assignmentSubs = await supabaseDb(
    `assignment_submissions?student_id=eq.${q(studentId)}&grade=not.is.null&select=id,assignment_id,grade,created_at&order=created_at.desc`,
  ).catch(() => []);
  const latestByAssignment = new Map<string, any>();
  for (const s of Array.isArray(assignmentSubs) ? assignmentSubs : []) {
    if (s.assignment_id && !latestByAssignment.has(String(s.assignment_id))) latestByAssignment.set(String(s.assignment_id), s);
  }
  const assignmentIds = [...latestByAssignment.keys()];
  const assignments = assignmentIds.length
    ? await supabaseDb(`course_assignments?id=in.(${inList(assignmentIds)})&select=id,name,course_id`)
    : [];
  const assignmentList = Array.isArray(assignments) ? assignments : [];
  const assignmentName = new Map<string, string>(assignmentList.map((a: any) => [String(a.id), String(a.name || 'Assignment')]));
  const courseIds = [...new Set(assignmentList.map((a: any) => String(a.course_id || '')).filter(Boolean))];
  const courses = courseIds.length ? await supabaseDb(`class_courses?id=in.(${inList(courseIds)})&select=id,class_code`) : [];
  const courseClass = new Map<string, string>((Array.isArray(courses) ? courses : []).map((c: any) => [String(c.id), String(c.class_code || '')]));
  const assignmentClass = new Map<string, string | null>(assignmentList.map((a: any) => [String(a.id), courseClass.get(String(a.course_id)) || null]));

  const scores = [
    ...[...latestByTest.values()]
      .filter((s) => s.score !== null && Number.isFinite(Number(s.score)))
      .map((s) => ({
        name: String(testById.get(String(s.test_id))?.title || 'Test'),
        classCode: testById.get(String(s.test_id))?.class_code || null,
        score: Number(s.score),
        date: s.submitted_at || null,
        kind: 'test' as const,
      })),
    ...[...latestByAssignment.values()]
      .filter((s) => Number.isFinite(Number(s.grade)))
      .map((s) => ({
        name: assignmentName.get(String(s.assignment_id)) || 'Assignment',
        classCode: assignmentClass.get(String(s.assignment_id)) || null,
        score: Number(s.grade),
        date: s.created_at || null,
        kind: 'assignment' as const,
      })),
  ];

  return {
    id: studentId,
    full_name: String(profile?.full_name || 'Student'),
    avatar_url: profile?.avatar_url || null,
    classes: classes.map((c: any) => ({ code: c.code, class_name: c.class_name, school: c.school })),
    scores,
  };
}
