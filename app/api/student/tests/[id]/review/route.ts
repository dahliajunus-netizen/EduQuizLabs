import { NextRequest, NextResponse } from 'next/server';
import { requireStudent } from '@/lib/server/auth';
import { serverConfigOk, supabaseDb } from '@/lib/server/supabase';
import { isCorrect } from '@/lib/quiz/scoring';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!serverConfigOk()) return NextResponse.json({ error: 'Server configuration is missing.' }, { status: 500 });
    const current = await requireStudent(request);
    if (!current) return NextResponse.json({ error: 'Student authentication required.' }, { status: 401 });

    const { id } = await params;
    const tests = await supabaseDb(`tests?id=eq.${encodeURIComponent(id)}&published=eq.true&select=id,title,class_code,course_id,max_attempts,allow_review&limit=1`);
    const test = Array.isArray(tests) ? tests[0] : null;
    if (!test) return NextResponse.json({ error: 'Test not found or not published.' }, { status: 404 });
    if (test.allow_review === false) return NextResponse.json({ error: 'Review is not permitted for this test.' }, { status: 403 });

    let classCode = String(test.class_code || '').trim().toUpperCase();
    if (!classCode && test.course_id) {
      const courses = await supabaseDb(`class_courses?id=eq.${encodeURIComponent(String(test.course_id))}&select=class_code&limit=1`);
      classCode = String(Array.isArray(courses) ? courses[0]?.class_code || '' : '').trim().toUpperCase();
    }
    const classes = classCode
      ? await supabaseDb(`student_classes?student_id=eq.${encodeURIComponent(current.id)}&code=eq.${encodeURIComponent(classCode)}&select=code&limit=1`)
      : [];
    if (!classes?.length) return NextResponse.json({ error: 'You are not enrolled in this class.' }, { status: 403 });

    const submissions = await supabaseDb(`test_submissions?test_id=eq.${encodeURIComponent(id)}&student_id=eq.${encodeURIComponent(current.id)}&select=id,test_id,student_id,answers,score&order=submitted_at.desc.nullslast,id.desc`);
    if (!submissions?.length) return NextResponse.json({ error: 'No completed attempt was found.' }, { status: 404 });

    const questions = await supabaseDb(`test_questions?test_id=eq.${encodeURIComponent(id)}&select=id,question_order,question,question_type,option_a,option_b,option_c,option_d,correct_answer&order=question_order.asc,id.asc`);
    const submission = submissions[0];
    const answers = submission.answers && typeof submission.answers === 'object' ? submission.answers : {};

    const safeQuestions = (Array.isArray(questions) ? questions : []).map((q: any) => ({
      id: q.id,
      question_order: q.question_order,
      question: q.question,
      question_type: q.question_type,
      // Fill-in keys and matching pairs are stored in option_a, not display choices.
      option_a: /^(fill|match)/i.test(q.question_type || '') ? null : q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      is_correct: isCorrect(q, answers?.[q.id]),
    }));

    return NextResponse.json({
      test: { id: test.id, title: test.title, max_attempts: test.max_attempts, allow_review: test.allow_review },
      submission,
      attempts_used: submissions.length,
      questions: safeQuestions,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Failed to load review.' }, { status: 500 });
  }
}
