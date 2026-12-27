'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, Loader2, School, Trash2, UserRound, Users } from 'lucide-react';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/components/language-provider';
import { ScoreAnalytics, type ScoreItem } from '@/components/score-analytics';

type Child = {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  classes: { code: string; class_name?: string | null; school?: string | null }[];
  scores: ScoreItem[];
};

export default function ParentDashboardPage() {
  const { language } = useLanguage();
  const id = language === 'id';
  const [children, setChildren] = useState<Child[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    try {
      const u = JSON.parse(localStorage.getItem('current_user') || '{}');
      setName(String(u.fullName || u.full_name || '').trim());
    } catch {}
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError('');
    try {
      const r = await fetch('/api/parent/children', { credentials: 'include', cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not load your children.');
      const list: Child[] = Array.isArray(data.children) ? data.children : [];
      setChildren(list);
      setSelected((current) => (list.some((c) => c.id === current) ? current : list[0]?.id || ''));
    } catch (e) {
      setLoadFailed(true);
      setError(e instanceof Error ? e.message : 'Could not load your children.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function linkChild(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setMessage('');
    setBusy(true);
    try {
      const r = await fetch('/api/parent/children', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not link this child.');
      setCode('');
      setMessage(id ? 'Anak berhasil ditautkan.' : 'Child linked.');
      if (data?.child?.id) setSelected(data.child.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not link this child.');
    } finally {
      setBusy(false);
    }
  }

  async function unlink(child: Child) {
    if (!window.confirm(id ? `Lepas tautan ${child.full_name}?` : `Unlink ${child.full_name}? You can link again later with their code.`)) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/parent/children?studentId=${encodeURIComponent(child.id)}`, { method: 'DELETE', credentials: 'include' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not unlink this child.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlink this child.');
    } finally {
      setBusy(false);
    }
  }

  const child = children.find((c) => c.id === selected) || null;

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main className="edu-page space-y-6">
        <section className="edu-enter rounded-3xl border bg-card p-6 shadow-sm sm:p-9">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">{id ? 'Dasbor Orang Tua' : 'Parent dashboard'}</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">{name ? `${id ? 'Halo' : 'Hi'}, ${name}` : id ? 'Halo' : 'Welcome'}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {id
              ? 'Pantau kelas dan nilai anak Anda. Minta kode orang tua dari halaman Pengaturan di akun anak Anda.'
              : "Follow your child's classes and scores. Ask your child for the parent code on their Settings page."}
          </p>
          <form onSubmit={linkChild} className="mt-5 flex max-w-lg flex-wrap gap-2">
            <label className="w-full text-sm font-medium" htmlFor="parent-code">{id ? 'Kode orang tua (8 karakter)' : 'Parent code (8 characters)'}</label>
            <Input id="parent-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
              placeholder="XXXXXXXX"
              className="h-11 min-w-0 flex-1 font-mono tracking-widest"
              maxLength={8}
              autoComplete="off"
            />
            <Button type="submit" className="h-11" disabled={busy || code.length !== 8}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              {id ? 'Tautkan anak' : 'Link child'}
            </Button>
          </form>
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
          {message && <p className="mt-3 text-sm text-emerald-600 dark:text-emerald-400">{message}</p>}
        </section>

        {loading ? (
          <div className="space-y-4"><div className="edu-skeleton h-20 rounded-2xl" /><div className="edu-skeleton h-64 rounded-2xl" /></div>
        ) : loadFailed ? (
          <Button onClick={() => void load()}>{id ? 'Coba lagi' : 'Try again'}</Button>
        ) : children.length === 0 ? (
          <div className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            <Users className="mx-auto mb-3 size-8" />
            {id ? 'Belum ada anak yang ditautkan.' : 'No children linked yet.'}
          </div>
        ) : (
          <>
            {children.length > 1 && (
              <div className="flex flex-wrap gap-2" role="tablist">
                {children.map((c) => (
                  <Button key={c.id} type="button" role="tab" aria-selected={c.id === selected} variant={c.id === selected ? 'default' : 'outline'} onClick={() => setSelected(c.id)}>
                    {c.full_name}
                  </Button>
                ))}
              </div>
            )}
            {child && (
              <div key={child.id} className="edu-stagger space-y-5">
                <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5 shadow-sm">
                  <div className="flex items-center gap-3">
                    <div className="size-12 overflow-hidden rounded-full bg-primary/10 text-primary">
                      {child.avatar_url ? <img src={child.avatar_url} alt="" className="size-full object-cover" /> : <UserRound className="m-3 size-6" />}
                    </div>
                    <div>
                      <p className="text-lg font-bold">{child.full_name}</p>
                      <p className="text-xs text-muted-foreground">{child.classes.length} {id ? 'kelas' : child.classes.length === 1 ? 'class' : 'classes'}</p>
                    </div>
                  </div>
                  <Button type="button" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => void unlink(child)} disabled={busy}>
                    <Trash2 className="size-4" />{id ? 'Lepas tautan' : 'Unlink'}
                  </Button>
                </section>

                {child.scores.length > 0 && (
                  <aside className="rounded-2xl border bg-muted/30 p-5 text-sm">
                    <h2 className="mb-2 font-bold">{id ? 'Coba di rumah' : 'Try this at home'}</h2>
                    {id ? 'Minta anak menjelaskan satu soal yang sulit, lalu coba soal serupa dengan contoh berbeda.' : 'Ask your child to explain one tricky question. Change the example and let them try again, then ask what made them feel more confident.'}
                  </aside>
                )}
                <ScoreAnalytics
                  key={child.id}
                  language={language}
                  items={child.scores}
                  classes={child.classes.map((c) => ({ code: c.code, name: c.class_name || c.code }))}
                  title={id ? 'Analitik Nilai' : 'Score analytics'}
                  emptyText={id ? 'Belum ada nilai tes atau tugas.' : 'No graded tests or assignments yet.'}
                />

                <section className="rounded-2xl border bg-card p-5 shadow-sm">
                  <h2 className="mb-3 flex items-center gap-2 font-bold"><School className="size-5 text-primary" />{id ? 'Kelas' : 'Classes'}</h2>
                  {child.classes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{id ? 'Belum bergabung ke kelas.' : 'Not in any class yet.'}</p>
                  ) : (
                    <div className="edu-stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {child.classes.map((c) => {
                        const classScores = child.scores.filter((s) => s.classCode === c.code && s.kind !== 'assignment');
                        const avg = classScores.length ? classScores.reduce((sum, s) => sum + s.score, 0) / classScores.length : null;
                        return (
                          <div key={c.code} className="edu-lift rounded-xl border p-4">
                            <p className="font-semibold">{c.class_name || c.code}</p>
                            <p className="text-xs text-muted-foreground">{c.school || ''} · {c.code}</p>
                            <p className="mt-2 text-sm">{id ? 'Rata-rata tes' : 'Test average'}: <span className="font-bold tabular-nums">{avg === null ? '—' : avg.toFixed(1)}</span></p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
