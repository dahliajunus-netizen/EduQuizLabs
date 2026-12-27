'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, RefreshCw, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Parent = { id: string; full_name?: string | null };

/** Settings card where a student shares a code so a parent can link to them. */
export function ParentLinkCard() {
  const [code, setCode] = useState('');
  const [parents, setParents] = useState<Parent[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    try {
      const r = await fetch('/api/student/parent-code', { credentials: 'include', cache: 'no-store' });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not load your parent code.');
      setCode(String(data.code || ''));
      setParents(Array.isArray(data.parents) ? data.parents : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your parent code.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function post(body: Record<string, unknown>) {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/student/parent-code', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not update parent access.');
      if (data.code) setCode(String(data.code));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update parent access.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-2xl border bg-card p-5 shadow-sm sm:p-7">
      <div className="mb-5 flex items-center gap-3">
        <Users className="size-5 text-primary" />
        <div>
          <h2 className="font-bold">Parent access</h2>
          <p className="text-xs text-muted-foreground">Share this 8-character code privately with your parent. They can view your classes and scores. Select Remove to end access, then New code to prevent the old code from being used again.</p>
        </div>
      </div>
      {loading ? (
        <Loader2 className="size-5 animate-spin text-primary" />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-xl border bg-muted/30 px-4 py-2 font-mono text-xl font-black tracking-[0.3em]">{code || '—'}</code>
            <Button type="button" variant="outline" size="sm" disabled={!code} onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch {} }}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? 'Copied' : 'Copy'}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { if (window.confirm('Make a new code? The old code stops working. Parents already linked stay linked.')) void post({ action: 'regenerate' }); }}>
              <RefreshCw className="size-4" />New code
            </Button>
          </div>
          {parents.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Linked parents</p>
              {parents.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                  <span>{p.full_name || 'Parent'}</span>
                  <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => { if (window.confirm(`Remove ${p.full_name || 'this parent'}'s access?`)) void post({ action: 'unlink', parentId: p.id }); }}>
                    <X className="size-4" />Remove
                  </Button>
                </div>
              ))}
            </div>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </section>
  );
}
