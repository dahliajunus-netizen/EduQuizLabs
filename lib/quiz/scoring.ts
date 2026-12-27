export type QuizQuestion = {
  id?: string;
  question_type?: string | null;
  option_a?: string | null;
  correct_answer?: string | null;
};

function normalize(value: unknown) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function questionType(q: QuizQuestion) {
  return String(q.question_type || 'multiple_choice').toLowerCase().replace(/-/g, '_').replace(/\s+/g, '_');
}

function parseAcceptedAnswers(q: QuizQuestion) {
  const raw = String(q.option_a || q.correct_answer || '').trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.map(normalize).filter(Boolean);
  } catch {
    // Legacy format: only split on explicit answer delimiters, not commas.
  }
  return raw.split(/\s*\|\|\s*|\s*;\s*/).map(normalize).filter(Boolean);
}

/** Turns 'c, a' / ['C','A'] / 'CA' into the canonical sorted form 'A,C'. */
export function normalizeLetterSet(value: unknown) {
  const raw = Array.isArray(value) ? value.join(',') : String(value ?? '');
  const letters = raw.toUpperCase().match(/[A-D]/g) || [];
  return Array.from(new Set(letters)).sort().join(',');
}

export function isMultipleSelect(type: unknown) {
  const t = String(type || '').toLowerCase().replace(/-/g, '_').replace(/\s+/g, '_');
  return t === 'multiple_select' || t === 'multi_select' || t === 'complex_multiple_choice';
}

export function isCorrect(q: QuizQuestion, value: unknown) {
  if (!normalize(value)) return false;
  const type = questionType(q);

  // Complex multiple choice: every correct option and no wrong option.
  if (isMultipleSelect(type)) {
    const correct = normalizeLetterSet(q.correct_answer);
    return Boolean(correct) && normalizeLetterSet(value) === correct;
  }

  if (type === 'fill_blank' || type === 'fill_in_blank') {
    return parseAcceptedAnswers(q).includes(normalize(value));
  }

  if (type === 'matching' || type === 'match') {
    try {
      const submitted = JSON.parse(String(value || '{}'));
      const pairs = JSON.parse(String(q.option_a || '[]'));
      return Array.isArray(pairs) && pairs.length > 0 && pairs.every((pair: any) =>
        normalize(submitted?.[pair.left]) === normalize(pair.right)
      );
    } catch {
      return false;
    }
  }

  const submitted = normalize(value);
  const correct = normalize(q.correct_answer);

  if (type === 'true_false' || type === 'truefalse' || type === 'boolean') {
    const map = (x: string) =>
      x === 'a' || x === 'true' ? 'a' : x === 'b' || x === 'false' ? 'b' : x;
    return map(submitted) === map(correct);
  }

  return submitted === correct;
}

/** Every question has equal weight. A complete test is always worth 100 points. */
export function calculateScore(questions: QuizQuestion[], answers: Record<string, unknown>) {
  if (!questions.length) return 0;
  const correct = questions.reduce(
    (count, question) => count + (isCorrect(question, question.id ? answers[question.id] : undefined) ? 1 : 0),
    0,
  );
  return Math.round((correct / questions.length) * 10000) / 100;
}

/**
 * Allocate hundredths separately across earned and missed points. For example,
 * two correct answers out of three display 33.33 + 33.34, matching 66.67.
 * This is display rounding only. Every question keeps the same weight.
 */
export function questionBreakdown(questions: QuizQuestion[], answers: Record<string, unknown>) {
  const marks = questions.map((q) => isCorrect(q, q.id ? answers[q.id] : undefined));
  const correct = marks.filter(Boolean).length;
  const earned = questions.length ? Math.round((correct / questions.length) * 10000) : 0;
  let right = 0;
  let wrong = 0;
  return marks.map((ok) => {
    const total = ok ? earned : 10000 - earned;
    const count = ok ? correct : questions.length - correct;
    const index = ok ? ++right : ++wrong;
    const points = (Math.floor((index * total) / count) - Math.floor(((index - 1) * total) / count)) / 100;
    return { ok, points };
  });
}
