type Row = Record<string, unknown>;
type Grouped = Record<string, Row[]>;
type Read = (path: string) => Promise<{ rows: Row[]; total: number | null }>;
type Viewer = { role: 'teacher' } | { role: 'student'; studentId: string };

// Keep UUID filters well below the request URL limit. IDs come only from the
// preceding, authorized database read, never from a client-supplied list.
const BATCH_SIZE = 40;

const idsOf = (groups: Grouped) =>
  Object.values(groups)
    .flat()
    .filter((row) => row.id)
    .map((row) => String(row.id));

async function grouped(
  read: Read,
  table: string,
  foreignKey: string,
  ids: string[],
  query: string,
): Promise<Grouped> {
  const keys = [...new Set(ids)];
  const result: Grouped = Object.fromEntries(keys.map((id) => [id, []]));

  async function load(batch: string[]): Promise<void> {
    const filter =
      batch.length === 1
        ? 'eq.' + encodeURIComponent(batch[0])
        : 'in.(' +
          batch.map((id) => encodeURIComponent('"' + id.replace(/[\\"]/g, '\\$&') + '"')).join(',') +
          ')';
    const page = await read(`${table}?${foreignKey}=${filter}&${query}`).catch(() => null);
    // A PostgREST row cap or a failed batch must not silently drop later
    // courses. Split by parent ID, down to the original single-ID behavior.
    if (batch.length > 1 && (!page || page.total === null || page.total > page.rows.length)) {
      // Estimate a safe number of parent IDs from the actual row cap. Handle
      // skewed groups by subdividing again if a smaller read still overflows.
      const size = page?.total ? Math.max(1, Math.floor((batch.length * page.rows.length) / page.total)) : 1;
      const parts: string[][] = [];
      for (let i = 0; i < batch.length; i += size) parts.push(batch.slice(i, i + size));
      // Retry at most six subqueries concurrently, even on oversized classes.
      for (let i = 0; i < parts.length; i += 6) await Promise.all(parts.slice(i, i + 6).map(load));
      return;
    }
    const allowed = new Set(batch);
    for (const row of page?.rows ?? []) {
      const id = String(row[foreignKey]);
      if (allowed.has(id)) result[id].push(row);
    }
  }

  for (let i = 0; i < keys.length; i += BATCH_SIZE) await load(keys.slice(i, i + BATCH_SIZE));
  return result;
}

// The caller has already checked membership or ownership and loaded the class.
export async function classData(read: Read, courseIds: string[], viewer: Viewer) {
  const student = viewer.role === 'student';
  const [materials, assignments, tests] = await Promise.all([
    grouped(read, 'course_materials', 'course_id', courseIds, 'select=*'),
    grouped(read, 'course_assignments', 'course_id', courseIds, 'select=*&order=created_at.asc'),
    grouped(
      read,
      'tests',
      'course_id',
      courseIds,
      (student ? 'published=eq.true&' : '') + 'select=*&order=created_at.asc',
    ),
  ]);

  const testIds = idsOf(tests);
  const studentFilter = student ? `student_id=eq.${encodeURIComponent(viewer.studentId)}&` : '';
  // Student class summaries only need counts and point values, never keys or prompts.
  const questionFields = student ? 'id,test_id,question_order,question_type,points' : '*';
  const [submissions, questions, attempts, testSubmissions] = await Promise.all([
    grouped(read, 'assignment_submissions', 'assignment_id', idsOf(assignments), studentFilter + 'select=*'),
    grouped(read, 'test_questions', 'test_id', testIds, `select=${questionFields}&order=question_order.asc`),
    student ? undefined : grouped(read, 'test_attempts', 'test_id', testIds, 'select=*'),
    student ? undefined : grouped(read, 'test_submissions', 'test_id', testIds, 'select=*'),
  ]);

  if (student) {
    for (const [id, rows] of Object.entries(tests)) {
      tests[id] = rows.map(({ test_password, ...test }) => ({
        ...test,
        requires_password: Boolean(String(test_password || '').trim()),
      }));
    }
    return { materials, assignments, submissions, tests, questions };
  }
  return { materials, assignments, submissions, tests, questions, attempts, testSubmissions };
}
