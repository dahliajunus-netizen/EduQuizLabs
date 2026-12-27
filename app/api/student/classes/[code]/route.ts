import { NextRequest, NextResponse } from 'next/server';
import { requireStudent } from '@/lib/server/auth';
import { classData } from '@/lib/server/class-data';
import { classRows, supabaseDb } from '@/lib/server/supabase';

const q = (value: string) => encodeURIComponent(value);

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const user = await requireStudent(request);
  if (!user) return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });

  const { code: rawCode } = await params;
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return NextResponse.json({ error: 'Class code is required.' }, { status: 400 });

  try {
    const membership = await supabaseDb(
      `student_classes?student_id=eq.${q(user.id)}&code=eq.${q(code)}&select=*&limit=1`,
    );
    if (!Array.isArray(membership) || !membership[0]) {
      return NextResponse.json({ error: 'You are not a member of this class.' }, { status: 403 });
    }

    // Membership is confirmed above. Neither of these two reads needs the other.
    const [classes, courses] = await Promise.all([
      supabaseDb(`teacher_classes?code=eq.${q(code)}&select=*&limit=1`),
      supabaseDb(`class_courses?class_code=eq.${q(code)}&select=*&order=created_at.asc,id.asc`),
    ]);
    const classRow = Array.isArray(classes) ? classes[0] : null;
    if (!classRow) return NextResponse.json({ error: 'Class not found.' }, { status: 404 });

    const courseIds = (Array.isArray(courses) ? courses : []).filter(c => c?.id).map(c => String(c.id));
    const data = await classData(classRows, courseIds, { role: 'student', studentId: user.id });

    return NextResponse.json({
      class: classRow,
      courses: Array.isArray(courses) ? courses : [],
      ...data,
    });
  } catch (error) {
    console.error('[Student Class API] GET failed:', error);
    return NextResponse.json({ error: 'Unable to load class data.' }, { status: 500 });
  }
}
