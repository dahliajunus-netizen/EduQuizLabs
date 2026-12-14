import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/server/auth';
import { serverConfigOk, supabaseDb } from '@/lib/server/supabase';

const q = (value: string) => encodeURIComponent(value);

async function rows(path: string) {
  try {
    const data = await supabaseDb(path);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/**
 * GET: every piece of personal data linked to the signed-in account, as a JSON
 * download (UU PDP Pasal 13, right to obtain one's data). Passwords are never included.
 */
export async function GET(request: NextRequest) {
  if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
  const user = await requireAuthenticatedUser(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  const id = q(user.id);
  const [profile, classesJoined, classesTaught, testAttempts, testSubmissions, assignmentSubmissions, chatMessages, feedback, parentLinksAsParent, parentLinksAsStudent, parentCode] = await Promise.all([
    rows(`users?id=eq.${id}&select=*`),
    rows(`student_classes?student_id=eq.${id}&select=*`),
    rows(`teacher_classes?teacher_id=eq.${id}&select=*`),
    rows(`test_attempts?student_id=eq.${id}&select=*`),
    rows(`test_submissions?student_id=eq.${id}&select=*`),
    rows(`assignment_submissions?student_id=eq.${id}&select=*`),
    rows(`community_messages?user_id=eq.${id}&select=id,message,role,country,created_at`),
    rows(`feedback?user_id=eq.${id}&select=id,recipient,class_code,category,rating,message,status,created_at`),
    rows(`parent_students?parent_id=eq.${id}&select=student_id,created_at`),
    rows(`parent_students?student_id=eq.${id}&select=parent_id,created_at`),
    rows(`parent_link_codes?student_id=eq.${id}&select=code,created_at`),
  ]);

  const body = {
    exported_at: new Date().toISOString(),
    about: 'Your personal data stored by EduQuizLabs. To delete it, use Settings → Delete account.',
    account: (({ password: _password, ...rest }) => ({ ...rest, email: rest.email || user.email || null }))(profile[0] || {}),
    classes_joined: classesJoined,
    classes_taught: classesTaught,
    test_attempts: testAttempts,
    test_submissions: testSubmissions,
    assignment_submissions: assignmentSubmissions,
    community_chat_messages: chatMessages,
    feedback_sent: feedback,
    parent_links: { as_parent: parentLinksAsParent, as_student: parentLinksAsStudent, parent_code: parentCode[0] || null },
  };

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(body, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="eduquizlabs-data-${date}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
