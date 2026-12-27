import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classData } from '../lib/server/class-data.ts';

const student = { role: 'student', studentId: 's1' };
const teacher = { role: 'teacher' };

function fixture(cap = Infinity) {
  const calls = [];
  const read = async (path) => {
    const [table, query] = path.split('?');
    const params = new URLSearchParams(query);
    calls.push({ table, params });
    const filter = params.values().next().value;
    const ids = filter.startsWith('eq.') ? [filter.slice(3)] : JSON.parse('[' + filter.slice(4, -1) + ']');
    const rows = ids.flatMap((id) => {
      switch (table) {
        case 'course_assignments':
          return [{ id: 'a-' + id, course_id: id }];
        case 'tests':
          return [{ id: 't-' + id, course_id: id, test_password: 'stored' }];
        case 'test_questions':
          return [1, 2, 3].map((n) => ({ id: id + n, test_id: id, question_order: n }));
        case 'assignment_submissions':
          return [{ assignment_id: id, student_id: 's1' }];
        default:
          return [];
      }
    });
    return { rows: rows.slice(0, cap), total: rows.length };
  };
  return { calls, read };
}

test('teacher class data uses one read per table and preserves empty groups', async () => {
  const { calls, read } = fixture();
  const data = await classData(read, ['c1', 'c2', 'c1'], teacher);
  assert.equal(calls.length, 7);
  assert.deepEqual(data.materials, { c1: [], c2: [] });
  assert.deepEqual(data.attempts, { 't-c1': [], 't-c2': [] });
  assert.equal(data.tests.c1[0].test_password, 'stored');
  assert.equal(data.submissions['a-c2'][0].assignment_id, 'a-c2');
});

test('student reads stay scoped to published tests and own submissions, without answer keys', async () => {
  const { calls, read } = fixture();
  const data = await classData(read, ['c1', 'c2'], student);
  const query = (table) => calls.find((call) => call.table === table).params;
  assert.equal(calls.length, 5);
  assert.equal(query('tests').get('published'), 'eq.true');
  assert.equal(query('assignment_submissions').get('student_id'), 'eq.s1');
  assert.equal(query('test_questions').get('select'), 'id,test_id,question_order,question_type,points');
  assert.equal(query('test_questions').get('order'), 'question_order.asc');
  assert.deepEqual(data.tests.c1, [{ id: 't-c1', course_id: 'c1', requires_password: true }]);
  assert.ok(!('attempts' in data || 'testSubmissions' in data));
});

test('when the database caps a batch, smaller reads return the same ordered rows without duplicates', async () => {
  const ids = Array.from({ length: 47 }, (_, i) => 'course-' + i);
  const full = await classData(fixture().read, ids, teacher);
  const capped = await classData(fixture(7).read, ids, teacher);
  assert.deepEqual(capped, full);
  assert.equal(Object.keys(full.questions).length, ids.length);
  assert.deepEqual(
    full.questions['t-course-46'].map((row) => row.question_order),
    [1, 2, 3],
  );
});

test('a failed optional read does not discard other courses', async () => {
  const { read } = fixture();
  const data = await classData(
    async (path) => {
      if (path.startsWith('test_questions?') && path.includes('t-c1')) throw new Error('unavailable');
      return read(path);
    },
    ['c1', 'c2'],
    student,
  );
  assert.deepEqual(data.questions['t-c1'], []);
  assert.equal(data.questions['t-c2'].length, 3);
});

test('an empty class needs no content reads', async () => {
  const { calls, read } = fixture();
  await classData(read, [], teacher);
  assert.equal(calls.length, 0);
});
