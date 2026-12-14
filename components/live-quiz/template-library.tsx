'use client';

import { useCallback, useEffect, useState } from 'react';
import { BookCopy, Check, Globe2, Loader2, Search, Share2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModeBadge } from '@/components/live-quiz/modes';
import type { GameMode } from '@/lib/quiz/live-modes';

type LibraryItem = {
  id: string; title: string; description?: string | null; subject?: string | null; grade_level?: string | null;
  game_mode: string; question_count: number; use_count: number; author: string; mine: boolean; published_at?: string | null;
};
type PreviewQuestion = { id: string; question: string; option_a: string; option_b: string; option_c: string; option_d: string; correct_answer: string; explanation?: string | null };
type Cls = { code: string; class_name: string };

async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...(init.headers || {}) }, credentials: 'include', cache: 'no-store' });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`);
  return data;
}

export const SUBJECT_SUGGESTIONS = ['Mathematics', 'Science', 'Physics', 'Biology', 'Chemistry', 'English', 'Bahasa Indonesia', 'History', 'Geography', 'Economics', 'Computer Science', 'Art', 'Religion', 'General Knowledge'];

/** Browse templates other teachers shared, preview them, and copy one into your own quizzes. */
export function TemplateLibrary({ classes, onClose, onCopied }: { classes: Cls[]; onClose: () => void; onCopied: (template: { id: string }) => void }) {
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ item: LibraryItem; questions: PreviewQuestion[] } | null>(null);
  const [classCode, setClassCode] = useState(classes[0]?.code || '');
  const [copying, setCopying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await call(`/api/teacher/live-quiz/library?q=${encodeURIComponent(search)}&subject=${encodeURIComponent(subject)}`);
      setItems(Array.isArray(data?.templates) ? data.templates : []);
      setSubjects(Array.isArray(data?.subjects) ? data.subjects : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the library.');
    } finally {
      setLoading(false);
    }
  }, [search, subject]);

  useEffect(() => { const t = window.setTimeout(() => void load(), 250); return () => window.clearTimeout(t); }, [load]);
  useEffect(() => { if (!classCode && classes[0]) setClassCode(classes[0].code); }, [classes, classCode]);

  async function open(item: LibraryItem) {
    setError('');
    try {
      const data = await call(`/api/teacher/live-quiz/library/${encodeURIComponent(item.id)}`);
      setPreview({ item, questions: Array.isArray(data?.questions) ? data.questions : [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the template.');
    }
  }

  async function copy() {
    if (!preview || !classCode) return;
    setCopying(true); setError('');
    try {
      const created = await call(`/api/teacher/live-quiz/library/${encodeURIComponent(preview.item.id)}`, { method: 'POST', body: JSON.stringify({ class_code: classCode }) });
      onCopied(created);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not copy the template.');
    } finally {
      setCopying(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mx-auto my-6 w-full max-w-4xl rounded-3xl border bg-card shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b p-5 sm:p-6">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-black"><Globe2 className="size-5 text-primary" />Template library</h2>
            <p className="mt-1 text-sm text-muted-foreground">Live quizzes shared by other teachers. Copy one into your class, edit it if you like, then launch it.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close library"><X className="size-4" /></Button>
        </div>

        {preview ? (
          <div className="edu-enter space-y-4 p-5 sm:p-6">
            <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => setPreview(null)}>← Back to the library</button>
            <div>
              <h3 className="text-2xl font-black">{preview.item.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">by {preview.item.author} · {preview.item.subject}{preview.item.grade_level ? ` · ${preview.item.grade_level}` : ''} · {preview.questions.length} questions</p>
              {preview.item.description && <p className="mt-2 text-sm">{preview.item.description}</p>}
            </div>
            <div className="flex flex-wrap items-end gap-2 rounded-2xl border bg-muted/30 p-4">
              <div className="min-w-48 flex-1">
                <label htmlFor="library-class" className="mb-1 block text-sm font-semibold">Copy into class</label>
                <select id="library-class" value={classCode} onChange={(e) => setClassCode(e.target.value)} className="h-10 w-full rounded-xl border bg-background px-3 text-sm">
                  {classes.map((c) => <option key={c.code} value={c.code}>{c.class_name} ({c.code})</option>)}
                </select>
              </div>
              <Button type="button" onClick={() => void copy()} disabled={copying || !classCode} className="h-10 rounded-xl">
                {copying ? <Loader2 className="size-4 animate-spin" /> : <BookCopy className="size-4" />}Use this template
              </Button>
            </div>
            {!classes.length && <p className="text-sm text-destructive">Create a class first, then you can copy templates into it.</p>}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <ol className="edu-stagger space-y-2">
              {preview.questions.map((q, i) => (
                <li key={q.id} className="rounded-2xl border p-4">
                  <p className="font-bold">{i + 1}. {q.question}</p>
                  <div className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                    {(['A', 'B', 'C', 'D'] as const).map((l) => (
                      <span key={l} className={q.correct_answer === l ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-muted-foreground'}>
                        {q.correct_answer === l && <Check className="mr-1 inline size-3.5" />}{l}. {q[`option_${l.toLowerCase()}` as 'option_a']}
                      </span>
                    ))}
                  </div>
                  {q.explanation && <p className="mt-2 text-xs text-muted-foreground">Why: {q.explanation}</p>}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-56 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, topic or subject" className="pl-9" aria-label="Search templates" />
              </div>
              <select value={subject} onChange={(e) => setSubject(e.target.value)} className="h-10 rounded-xl border bg-background px-3 text-sm" aria-label="Filter by subject">
                <option value="">All subjects</option>
                {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2"><div className="edu-skeleton h-32 rounded-2xl" /><div className="edu-skeleton h-32 rounded-2xl" /></div>
            ) : items.length === 0 ? (
              <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
                <Share2 className="mx-auto mb-3 size-7" />
                No shared templates match yet. Share one of yours from its editor to start the library.
              </div>
            ) : (
              <div className="edu-stagger grid gap-3 sm:grid-cols-2">
                {items.map((item) => (
                  <button key={item.id} type="button" onClick={() => void open(item)} className="edu-lift rounded-2xl border p-4 text-left hover:border-primary/30">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-black leading-snug">{item.title}</span>
                      <ModeBadge mode={item.game_mode} className="shrink-0" />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.subject}{item.grade_level ? ` · ${item.grade_level}` : ''} · {item.question_count} questions</p>
                    {item.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>}
                    <p className="mt-3 text-xs text-muted-foreground">by <span className="font-semibold text-foreground">{item.mine ? 'you' : item.author}</span> · used {item.use_count} {item.use_count === 1 ? 'time' : 'times'}</p>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

type TemplateSettings = {
  id: string; is_public?: boolean; description?: string | null; subject?: string | null; grade_level?: string | null;
  game_mode?: string | null; team_count?: number | null;
};

/** In the editor: subject, description, sharing, and saving the chosen game mode as the default. */
export function TemplateSettingsPanel({ template, questionCount, mode, teamCount, onSaved }: { template: TemplateSettings; questionCount: number; mode: GameMode; teamCount: number; onSaved: (t: TemplateSettings) => void }) {
  const [subject, setSubject] = useState(template.subject || '');
  const [grade, setGrade] = useState(template.grade_level || '');
  const [description, setDescription] = useState(template.description || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function save(isPublic?: boolean) {
    setBusy(true); setError(''); setMessage('');
    try {
      const body: Record<string, unknown> = { subject, grade_level: grade, description, game_mode: mode, team_count: teamCount };
      if (typeof isPublic === 'boolean') body.is_public = isPublic;
      const saved = await call(`/api/teacher/live-quiz/${encodeURIComponent(template.id)}`, { method: 'PATCH', body: JSON.stringify(body) });
      onSaved(saved);
      setMessage(isPublic === true ? 'Shared to the library. Other teachers can now find and copy it.' : isPublic === false ? 'Removed from the library.' : 'Saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-2xl border bg-muted/20 p-4">
      <p className="flex items-center gap-2 text-sm font-bold"><Share2 className="size-4 text-primary" />Share with other teachers</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="tpl-subject" className="mb-1 block text-sm font-semibold">Subject</label>
          <Input id="tpl-subject" list="tpl-subjects" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g. Science" maxLength={60} />
          <datalist id="tpl-subjects">{SUBJECT_SUGGESTIONS.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div>
          <label htmlFor="tpl-grade" className="mb-1 block text-sm font-semibold">Grade or level</label>
          <Input id="tpl-grade" value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="e.g. Grade 8 / SMP" maxLength={40} />
        </div>
      </div>
      <div>
        <label htmlFor="tpl-description" className="mb-1 block text-sm font-semibold">Description</label>
        <textarea id="tpl-description" value={description} onChange={(e) => setDescription(e.target.value.slice(0, 500))} rows={2} className="w-full rounded-md border border-input bg-background p-2 text-sm" placeholder="What does this quiz cover?" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => void save()} disabled={busy}>Save details and game mode</Button>
        {template.is_public ? (
          <Button type="button" variant="outline" onClick={() => void save(false)} disabled={busy}><X className="size-4" />Remove from library</Button>
        ) : (
          <Button type="button" onClick={() => void save(true)} disabled={busy || questionCount < 3}><Share2 className="size-4" />Share to library</Button>
        )}
        {template.is_public && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400"><Globe2 className="size-3.5" />Shared</span>}
        {busy && <Loader2 className="size-4 animate-spin" />}
      </div>
      {questionCount < 3 && !template.is_public && <p className="text-xs text-muted-foreground">Add at least 3 questions to share this template.</p>}
      {message && <p className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
