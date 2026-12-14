'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Inbox, Loader2, MessageSquare, Send, Star } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/language-provider';

type ClassOption = { code: string; class_name: string; teacher_name: string };
type Item = { id: string; sender_name: string; sender_role: string; recipient: string; class_code?: string | null; category: string; rating?: number | null; message: string; status: string; created_at: string };

const CATEGORY_LABELS: Record<string, { en: string; id: string }> = {
  suggestion: { en: 'Suggestion', id: 'Saran' },
  bug: { en: 'Problem / bug', id: 'Masalah / bug' },
  praise: { en: 'Praise', id: 'Pujian' },
  other: { en: 'Other', id: 'Lainnya' },
};

export default function FeedbackPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const id = language === 'id';
  const [tab, setTab] = useState<'send' | 'inbox' | 'sent'>('send');
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [canReadInbox, setCanReadInbox] = useState(false);
  const [recipient, setRecipient] = useState<'platform' | 'teacher'>('platform');
  const [classCode, setClassCode] = useState('');
  const [category, setCategory] = useState('suggestion');
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    try { if (!localStorage.getItem('current_user')) { router.replace('/'); return; } } catch {}
    (async () => {
      try {
        const r = await fetch('/api/feedback?box=options', { credentials: 'include', cache: 'no-store' });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(data?.error || 'Could not load feedback options.');
        setClasses(Array.isArray(data.classes) ? data.classes : []);
        setCanReadInbox(Boolean(data.canReadInbox));
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load feedback options.');
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  const loadItems = useCallback(async (box: 'inbox' | 'sent') => {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/feedback?box=${box}`, { credentials: 'include', cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not load feedback.');
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load feedback.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (tab !== 'send') void loadItems(tab); }, [tab, loadItems]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setNotice('');
    if (recipient === 'teacher' && !classCode) { setError(id ? 'Pilih kelas gurunya.' : "Choose the teacher's class."); return; }
    setBusy(true);
    try {
      const r = await fetch('/api/feedback', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient, classCode, category, rating: rating || null, message }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not send feedback.');
      setMessage(''); setRating(0);
      setNotice(id ? 'Terima kasih! Masukan Anda sudah terkirim.' : 'Thank you! Your feedback was sent.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send feedback.');
    } finally {
      setBusy(false);
    }
  }

  async function markRead(item: Item) {
    if (item.status === 'read') return;
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, status: 'read' } : x)));
    await fetch('/api/feedback', { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }) }).catch(() => {});
  }

  const label = (key: string) => (id ? CATEGORY_LABELS[key]?.id : CATEGORY_LABELS[key]?.en) || key;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight"><MessageSquare className="size-7 text-primary" />{id ? 'Masukan & Saran' : 'Feedback & suggestions'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {id ? 'Kirim masukan ke guru Anda atau ke tim pembuat EduQuizLabs.' : 'Send feedback to your teacher or to the EduQuizLabs team.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={tab === 'send' ? 'default' : 'outline'} onClick={() => setTab('send')}><Send className="size-4" />{id ? 'Kirim' : 'Send'}</Button>
          <Button type="button" variant={tab === 'sent' ? 'default' : 'outline'} onClick={() => setTab('sent')}>{id ? 'Terkirim' : 'Sent'}</Button>
          {canReadInbox && <Button type="button" variant={tab === 'inbox' ? 'default' : 'outline'} onClick={() => setTab('inbox')}><Inbox className="size-4" />{id ? 'Kotak masuk' : 'Inbox'}</Button>}
        </div>

        {error && <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</div>}
        {notice && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">{notice}</div>}

        {tab === 'send' ? (
          <form onSubmit={send} className="edu-enter space-y-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
            <fieldset>
              <legend className="mb-2 text-sm font-medium">{id ? 'Kirim ke' : 'Send to'}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${recipient === 'platform' ? 'border-primary bg-primary/5 font-semibold' : ''}`}>
                  <input type="radio" name="recipient" checked={recipient === 'platform'} onChange={() => setRecipient('platform')} />
                  {id ? 'Tim EduQuizLabs (pembuat)' : 'EduQuizLabs team (creators)'}
                </label>
                <label className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${classes.length ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'} ${recipient === 'teacher' ? 'border-primary bg-primary/5 font-semibold' : ''}`}>
                  <input type="radio" name="recipient" disabled={!classes.length} checked={recipient === 'teacher'} onChange={() => setRecipient('teacher')} />
                  {id ? 'Guru saya' : 'My teacher'}
                </label>
              </div>
              {!loading && !classes.length && <p className="mt-2 text-xs text-muted-foreground">{id ? 'Masukan ke guru tersedia untuk siswa dan orang tua yang terdaftar di kelas.' : 'Teacher feedback is available to students and parents of enrolled students.'}</p>}
            </fieldset>

            {recipient === 'teacher' && (
              <div>
                <label htmlFor="feedback-class" className="mb-2 block text-sm font-medium">{id ? 'Kelas' : 'Class'}</label>
                <select id="feedback-class" value={classCode} onChange={(e) => setClassCode(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">{id ? 'Pilih kelas' : 'Choose a class'}</option>
                  {classes.map((c) => <option key={c.code} value={c.code}>{c.class_name} — {c.teacher_name}</option>)}
                </select>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="feedback-category" className="mb-2 block text-sm font-medium">{id ? 'Jenis' : 'Type'}</label>
                <select id="feedback-category" value={category} onChange={(e) => setCategory(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  {Object.keys(CATEGORY_LABELS).map((key) => <option key={key} value={key}>{label(key)}</option>)}
                </select>
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">{id ? 'Penilaian (opsional)' : 'Rating (optional)'}</p>
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" onClick={() => setRating(rating === n ? 0 : n)} aria-label={`${n} star${n === 1 ? '' : 's'}`} className="rounded p-1 hover:bg-muted">
                      <Star className={`size-6 transition-[color,fill,transform] duration-200 ${n <= rating ? 'edu-pop fill-amber-400 text-amber-400' : 'text-muted-foreground'}`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="feedback-message" className="mb-2 block text-sm font-medium">{id ? 'Pesan' : 'Message'}</label>
              <textarea id="feedback-message" value={message} onChange={(e) => setMessage(e.target.value.slice(0, 2000))} rows={6} required minLength={3} className="w-full rounded-md border border-input bg-background p-3 text-sm" placeholder={id ? 'Tulis masukan atau saran Anda…' : 'Write your feedback or suggestion…'} />
              <p className="mt-1 text-right text-xs text-muted-foreground">{message.length}/2000</p>
            </div>

            <Button type="submit" disabled={busy || message.trim().length < 3} className="w-full sm:w-auto">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{id ? 'Kirim masukan' : 'Send feedback'}
            </Button>
          </form>
        ) : loading ? (
          <div className="space-y-3"><div className="edu-skeleton h-24 rounded-2xl" /><div className="edu-skeleton h-24 rounded-2xl" /></div>
        ) : items.length === 0 ? (
          <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">{id ? 'Belum ada masukan.' : 'No feedback yet.'}</p>
        ) : (
          <div className="edu-stagger space-y-3">
            {items.map((item) => (
              <article key={item.id} className={`rounded-2xl border bg-card p-4 shadow-sm ${tab === 'inbox' && item.status === 'new' ? 'border-primary/40' : ''}`} onMouseEnter={() => tab === 'inbox' && void markRead(item)}>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {tab === 'inbox' ? <><span className="font-semibold text-foreground">{item.sender_name || 'User'}</span> · {item.sender_role}</> : item.recipient === 'teacher' ? (id ? 'Ke guru' : 'To teacher') : (id ? 'Ke tim EduQuizLabs' : 'To EduQuizLabs team')}
                    {item.class_code ? ` · ${item.class_code}` : ''}
                  </span>
                  <span>{new Date(item.created_at).toLocaleString()}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">{label(item.category)}</span>
                  {item.rating ? <span className="text-xs text-amber-600">{'★'.repeat(item.rating)}</span> : null}
                  {tab === 'inbox' && item.status === 'new' && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">{id ? 'Baru' : 'New'}</span>}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{item.message}</p>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
