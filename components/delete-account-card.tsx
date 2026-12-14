'use client';

import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

/** Settings card that permanently deletes the account after a password check. */
export function DeleteAccountCard() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/settings/delete-account', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, confirm }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data?.error || 'Could not delete the account.');
      try {
        for (const key of ['current_user', 'supabase_access_token', 'supabase_refresh_token', 'supabase_user_id', 'eduquizlabs_remembered_session']) {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        }
      } catch {}
      window.location.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the account.');
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 rounded-2xl border border-destructive/30 bg-card p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-destructive">Delete account</h2>
          <p className="text-xs text-muted-foreground">Permanently removes your account, class memberships, test results, submissions, chat messages and parent links. This cannot be undone.</p>
        </div>
        {!open && <Button type="button" variant="destructive" onClick={() => setOpen(true)}><Trash2 className="size-4" />Delete account</Button>}
      </div>
      {open && (
        <div className="edu-enter mt-4 space-y-3">
          <Input type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={e => setPassword(e.target.value)} />
          <Input autoComplete="off" placeholder='Type DELETE to confirm' value={confirm} onChange={e => setConfirm(e.target.value)} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" disabled={busy || !password || confirm !== 'DELETE'} onClick={() => void remove()}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}Delete my account permanently
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => { setOpen(false); setPassword(''); setConfirm(''); setError(''); }}>Cancel</Button>
          </div>
        </div>
      )}
    </section>
  );
}
