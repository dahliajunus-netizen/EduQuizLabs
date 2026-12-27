'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function AccountHelp() {
  return (
    <Suspense fallback={<p role="status">Loading account help…</p>}>
      <HelpForm />
    </Suspense>
  );
}

function HelpForm() {
  const confirm = useSearchParams().get('confirm') === '1';
  const [type, setType] = useState<'signup' | 'recovery'>(confirm ? 'signup' : 'recovery');
  const [step, setStep] = useState<'send' | 'verify' | 'done'>(confirm ? 'verify' : 'send');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const recovery = type === 'recovery';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setError('');
    if (form.get('password') !== form.get('repeat')) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const response = await fetch('/api/auth/account-help', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: step,
          type,
          email,
          code: form.get('code'),
          password: form.get('password'),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) return setError(result.error || 'Please try again.');
      setStep(step === 'send' ? 'verify' : 'done');
    } catch {
      setError('Connection failed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-lg space-y-5 px-5 py-12">
      <Link href="/" className="font-medium text-primary underline">
        Back to sign in
      </Link>
      <h1 className="text-3xl font-bold">Account help</h1>
      {process.env.NEXT_PUBLIC_EMAIL_CODES === 'true' ? (
        step === 'done' ? (
          <p role="status">{recovery ? 'Password changed.' : 'Email confirmed.'} You can now sign in.</p>
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-2xl border bg-card p-5">
            <label className="block text-sm font-medium">
              I want to
              <select
                className="mt-1 h-11 w-full rounded-lg border bg-background px-3"
                value={type}
                disabled={busy || step === 'verify'}
                onChange={(e) => setType(e.target.value === 'signup' ? 'signup' : 'recovery')}
              >
                <option value="recovery">Reset my password</option>
                <option value="signup">Confirm my email</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Account email
              <Input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                readOnly={busy || (step === 'verify' && !confirm)}
                maxLength={254}
              />
            </label>
            {step === 'verify' && (
              <>
                <p role="status" className="text-sm">
                  If the address is eligible, check your inbox and spam folder for a one-time code.
                </p>
                <label className="block text-sm font-medium">
                  Email code
                  <Input
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    minLength={6}
                    maxLength={10}
                    required
                  />
                </label>
                {recovery && (
                  <>
                    <label className="block text-sm font-medium">
                      New password (8–128 characters)
                      <Input
                        name="password"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </label>
                    <label className="block text-sm font-medium">
                      Confirm new password
                      <Input
                        name="repeat"
                        type="password"
                        autoComplete="new-password"
                        minLength={8}
                        maxLength={128}
                        required
                      />
                    </label>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setStep('send');
                  }}
                >
                  Request another code
                </Button>
              </>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button className="h-11 w-full" type="submit" disabled={busy}>
              {busy
                ? 'Please wait…'
                : step === 'send'
                  ? 'Send email code'
                  : recovery
                    ? 'Reset password'
                    : 'Confirm email'}
            </Button>
          </form>
        )
      ) : (
        <p>
          Check that you entered the email used to register. If you are still signed in on another device and
          know your current password, open Settings and choose Change password.
        </p>
      )}
      <p className="text-sm leading-6">
        Still locked out? Contact{' '}
        <a className="text-primary underline" href="mailto:eduquizlabs.id@gmail.com">
          eduquizlabs.id@gmail.com
        </a>{' '}
        for help. Never share passwords or email codes.
      </p>
    </main>
  );
}
